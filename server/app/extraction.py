"""Bag label extraction with a local Ollama VLM (prompt and schema from tools/extract_beans.py).

The worker polls SQLite: bags still needing review get an extraction once their photos have
settled; results are written to the synced `extraction` row and never touch `coffee` directly.
"""

import asyncio
import base64
import contextlib
import json
import logging
import sqlite3
import urllib.error
import urllib.request
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path

from . import db
from .photos import paths
from .sync import server_write

log = logging.getLogger(__name__)

FIELDS = [
    "roaster",
    "coffee_name",
    "origin",
    "producer",
    "variety",
    "process",
    "roast_level",
    "altitude",
    "tasting_notes",
    "roast_date",
    "weight",
    "other_notes",
]

SCHEMA = {
    "type": "object",
    "properties": {
        k: ({"type": "array", "items": {"type": "string"}} if k == "tasting_notes" else {"type": "string"})
        for k in FIELDS
    },
    "required": FIELDS,
}

# 2: fields not in English are translated in a second step, the printed text kept in raw["original"]
PROMPT_VERSION = "2"
PROMPT ="""You are reading the label of a specialty coffee bean bag in these photos (front, back, stickers).
Extract the following fields exactly as printed on the bag. Use an empty string (or empty list) if a field is not visible. Do not guess.

- roaster: roasting company name
- coffee_name: the name of this coffee / blend
- origin: country and region
- producer: farm, estate, cooperative, washing station or producer name
- variety: coffee variety / cultivar (e.g. Geisha, SL28, Caturra, Bourbon)
- process: processing method (e.g. washed, natural, honey, anaerobic)
- roast_level: roast level or intended use (e.g. light, medium, filter, espresso, omni)
- altitude: growing altitude including units (e.g. "1900-2100 masl")
- tasting_notes: list of flavor notes listed by the roaster
- roast_date: roast date as printed
- weight: net weight as printed
- other_notes: anything else useful (harvest, lot, certifications, brewing suggestions)

Respond with JSON only."""

# images (base64 JPEG) -> extracted fields
Extractor = Callable[[list[str]], dict]
# fields as printed -> the same fields in English
Translator = Callable[[dict], dict]

# The roaster stays as printed (a brand name, matched against the roasters already in the inventory);
# roast date and weight are parsed by the app, not shown as text
TRANSLATED_FIELDS = [
    "coffee_name",
    "origin",
    "producer",
    "variety",
    "process",
    "roast_level",
    "altitude",
    "tasting_notes",
    "other_notes",
]

TRANSLATE_PROMPT = """These fields were read from the label of a specialty coffee bag. Translate every value into English, the way a specialty coffee roaster would write it.

- Use the usual English names of countries, regions and varieties (哥倫比亞 → Colombia, 衣索比亞 → Ethiopia, 耶加雪菲 → Yirgacheffe, 瑰夏 / ゲイシャ → Gesha, カトゥーラ → Caturra).
- Use the standard terms for processing and roast (水洗 → Washed, 日曬 → Natural, 蜜處理 → Honey, 厭氧 → Anaerobic, 淺焙 / 浅煎り → Light roast, 中淺焙 → Medium-light roast, 深焙 → Dark roast).
- Romanize names of people, farms, stations and places that have no English name.
- Keep numbers; write units in English (公尺 / メートル → m).
- Translate tasting notes one by one, in the same order.
- A value that is already in English stays exactly as it is.

Respond with JSON only, with the same keys.

"""


def _foreign(value: object) -> bool:
    """Has letters outside ASCII (CJK, Cyrillic, accented words) and so may need translating."""
    texts = value if isinstance(value, list) else [value]
    return any(isinstance(t, str) and any(ord(ch) > 127 and ch.isalpha() for ch in t) for t in texts)


def translate(raw: dict, translator: Translator) -> dict:
    """English values for the fields read in another language; the printed ones go to raw["original"].

    Only fields with non-ASCII letters are sent. A translation that comes back empty, or with the wrong
    type, keeps the printed value, so a weak translation never loses what the label says.
    """
    todo = {k: raw[k] for k in TRANSLATED_FIELDS if _foreign(raw.get(k))}
    if not todo:
        return raw
    english = translator(todo)
    out, original = dict(raw), {}
    for k, printed in todo.items():
        value = english.get(k) if isinstance(english, dict) else None
        if isinstance(printed, list):
            ok = isinstance(value, list) and all(isinstance(v, str) for v in value)
            value = [v.strip() for v in value if v.strip()] if ok else None
        else:
            value = value.strip() if isinstance(value, str) else None
        if not value or value == printed:
            continue
        out[k], original[k] = value, printed
    if original:
        out["original"] = original
    return out


@dataclass
class ExtractionConfig:
    host: str = "http://localhost:11434"
    model: str = "qwen3.5:4b"
    timeout_s: int = 300
    settle_s: int = 10  # wait for the rest of a bag's photos before extracting
    poll_s: float = 5.0
    # Ollama's default context (4096) holds only one 2000px photo (~3k tokens each); bags have up to 3
    num_ctx: int = 16384


def _ollama_chat(cfg: ExtractionConfig, message: dict, schema: dict) -> dict:
    payload = {
        "model": cfg.model,
        "messages": [message],
        "format": schema,
        "stream": False,
        "think": False,
        "options": {"temperature": 0, "num_ctx": cfg.num_ctx},
    }
    req = urllib.request.Request(
        f"{cfg.host.rstrip('/')}/api/chat",
        data=json.dumps(payload).encode(),
        headers={"Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=cfg.timeout_s) as resp:
            body = json.load(resp)
    except urllib.error.HTTPError as e:
        # Ollama explains rejections in the body ({"error": "..."}); keep that instead of "Bad Request"
        detail = e.read().decode(errors="replace")
        with contextlib.suppress(ValueError, AttributeError):
            detail = json.loads(detail).get("error") or detail
        raise RuntimeError(f"Ollama HTTP {e.code}: {detail.strip()[:300]}") from e
    return json.loads(body["message"]["content"])


def ollama_extractor(cfg: ExtractionConfig) -> Extractor:
    def extract(images: list[str]) -> dict:
        return _ollama_chat(cfg, {"role": "user", "content": PROMPT, "images": images}, SCHEMA)

    return extract


def ollama_translator(cfg: ExtractionConfig) -> Translator:
    def translate_fields(fields: dict) -> dict:
        schema = {
            "type": "object",
            "properties": {k: SCHEMA["properties"][k] for k in fields},
            "required": list(fields),
        }
        content = TRANSLATE_PROMPT + json.dumps(fields, ensure_ascii=False, indent=1)
        return _ollama_chat(cfg, {"role": "user", "content": content}, schema)

    return translate_fields


def fake_extractor(images: list[str]) -> dict:
    """Fixed answer for end-to-end tests and demos (COFFEE_EXTRACTION=fake)."""
    return {
        "roaster": "Onyx Coffee Lab",
        "coffee_name": "Kii AA",
        "origin": "Kenya, Nyeri",
        "producer": "Kii Factory",
        "variety": "SL28, SL34",
        "process": "fully washed",
        "roast_level": "light roast",
        "altitude": "1700-1800 masl",
        "tasting_notes": ["Blackcurrant", "Grapefruit", "Molasses"],
        "roast_date": "03.10.2026",
        "weight": "250g",
        "other_notes": "",
    }


def enqueue_ready(conn: sqlite3.Connection, settle_s: int, capture_s: int = 300) -> list[str]:
    """Queue an extraction for bags needing review whose uploaded photos have settled.

    A bag still on the phone's "add the back / sticker" page is 'capturing': it waits until the
    person presses Done (it becomes 'needs_review'), or capture_s after its last photo in case the
    app was closed on that page, so every photo of the bag goes into the one prompt.
    """
    def ago(s: int) -> str:
        return (datetime.now(UTC) - timedelta(seconds=s)).isoformat(timespec="milliseconds").replace("+00:00", "Z")

    rows = conn.execute(
        """
        SELECT b.id FROM bag b
        JOIN photo p ON p.bag_id = b.id AND p.deleted_at IS NULL AND p.uploaded IS NOT NULL
        LEFT JOIN extraction e ON e.id = b.id
        WHERE b.review_state IN ('needs_review', 'capturing') AND b.deleted_at IS NULL AND e.id IS NULL
        GROUP BY b.id
        HAVING MAX(p.uploaded) <= CASE WHEN b.review_state = 'capturing' THEN ? ELSE ? END
        """,
        (ago(capture_s), ago(settle_s)),
    ).fetchall()
    queued = [r["id"] for r in rows]
    for bag_id in queued:
        server_write(conn, "extraction", bag_id, {"status": "queued", "queued_at": db.now_iso()})
    return queued


def process_next(
    conn: sqlite3.Connection, photo_dir: Path, extractor: Extractor, model: str, translator: Translator | None = None
) -> str | None:
    """Run one queued extraction, then translate what isn't in English. Returns the bag id processed, if any."""
    job = conn.execute(
        "SELECT id FROM extraction WHERE status = 'queued' AND deleted_at IS NULL ORDER BY queued_at LIMIT 1"
    ).fetchone()
    if job is None:
        return None
    bag_id = job["id"]
    server_write(conn, "extraction", bag_id, {"status": "running"})
    photo_ids = [
        r["id"]
        for r in conn.execute(
            "SELECT id FROM photo WHERE bag_id = ? AND deleted_at IS NULL AND uploaded IS NOT NULL ORDER BY position, created_at",
            (bag_id,),
        )
    ]
    base = {"model": model, "prompt_version": PROMPT_VERSION, "finished_at": None}
    try:
        if not photo_ids:
            raise RuntimeError("no uploaded photos for this bag")
        images = [base64.b64encode(paths(photo_dir, pid)["full"].read_bytes()).decode() for pid in photo_ids]
        raw = extractor(images)
        if not isinstance(raw, dict):
            raise ValueError("model did not return a JSON object")
        if translator is not None:
            try:
                raw = translate(raw, translator)
            except Exception as e:  # the reading as printed is still worth keeping
                log.warning("translating the label of bag %s failed: %s", bag_id, e)
        server_write(conn, "extraction", bag_id, base | {"status": "done", "raw": raw, "error": None, "finished_at": db.now_iso()})
    except Exception as e:  # keep the worker alive; the client can retry
        log.warning("extraction failed for bag %s: %s", bag_id, e)
        server_write(conn, "extraction", bag_id, base | {"status": "error", "error": str(e)[:500], "finished_at": db.now_iso()})
    return bag_id


async def run_worker(
    db_path: Path, photo_dir: Path, extractor: Extractor, cfg: ExtractionConfig, translator: Translator | None = None
) -> None:
    while True:
        try:
            await asyncio.to_thread(_tick, db_path, photo_dir, extractor, cfg, translator)
        except Exception:
            log.exception("extraction worker tick failed")
        await asyncio.sleep(cfg.poll_s)


def _tick(db_path: Path, photo_dir: Path, extractor: Extractor, cfg: ExtractionConfig, translator: Translator | None) -> None:
    conn = db.connect(db_path)
    try:
        enqueue_ready(conn, cfg.settle_s)
        while process_next(conn, photo_dir, extractor, cfg.model, translator):
            pass
    finally:
        conn.close()
