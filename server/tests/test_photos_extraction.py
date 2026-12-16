import io
import uuid

from PIL import Image

from app import db, extraction
from app.extraction import enqueue_ready, process_next


def jpeg(w=1200, h=800, color=(180, 120, 60)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (w, h), color).save(buf, "JPEG")
    return buf.getvalue()


def push(client, *ops):
    r = client.post("/api/sync/push", json={"ops": list(ops)})
    assert r.status_code == 200, r.text
    return r.json()["results"]


def op(table, id, **patch):
    return {"op_id": str(uuid.uuid4()), "table": table, "id": id, "kind": "upsert", "patch": patch}


def rows(client, table):
    data = client.get("/api/sync/pull", params={"since": client.base_seq, "limit": 2000}).json()
    return {r["row"]["id"]: r["row"] for r in data["rows"] if r["table"] == table}


def new_bag_with_photos(client, n=2):
    bag = str(uuid.uuid4())
    push(client, op("bag", bag, review_state="needs_review"))
    photo_ids = []
    for i in range(n):
        pid = str(uuid.uuid4())
        assert client.put(f"/api/photos/{pid}", content=jpeg()).status_code == 200
        push(client, op("photo", pid, bag_id=bag, position=i))
        photo_ids.append(pid)
    return bag, photo_ids


def test_upload_makes_thumb_and_full(client):
    pid = str(uuid.uuid4())
    assert client.put(f"/api/photos/{pid}", content=jpeg(3000, 2000)).status_code == 200
    thumb = Image.open(io.BytesIO(client.get(f"/api/photos/{pid}?size=thumb").content))
    full = client.get(f"/api/photos/{pid}")
    assert thumb.size == (240, 240) and thumb.format == "WEBP"
    assert Image.open(io.BytesIO(full.content)).size == (2000, 1333)
    assert "immutable" in full.headers["cache-control"]
    row = rows(client, "photo")[pid]
    assert row["uploaded"] and row["width"] == 2000 and len(row["sha256"]) == 64


def test_upload_is_idempotent_and_merges_with_client_row(client):
    pid = str(uuid.uuid4())
    push(client, op("photo", pid, bag_id="b1", position=0))  # row arrives before the file
    client.put(f"/api/photos/{pid}", content=jpeg())
    client.put(f"/api/photos/{pid}", content=jpeg())  # retried upload
    row = rows(client, "photo")[pid]
    assert row["bag_id"] == "b1" and row["uploaded"]


def test_bad_uploads_are_rejected(client):
    assert client.put(f"/api/photos/{uuid.uuid4()}", content=b"not an image").status_code == 400
    assert client.put("/api/photos/../../etc", content=jpeg()).status_code in (400, 404, 405)
    assert client.get(f"/api/photos/{uuid.uuid4()}").status_code == 404


def test_a_bag_still_being_photographed_waits(client, tmp_path):
    bag, _ = new_bag_with_photos(client, n=1)
    push(client, op("bag", bag, review_state="capturing"))
    conn = db.connect(tmp_path / "data" / "coffee.db")
    assert enqueue_ready(conn, settle_s=0) == []  # still on the extra-photos page
    assert enqueue_ready(conn, settle_s=0, capture_s=0) == [bag]  # app closed there: read it anyway


def test_extraction_waits_for_photos_to_settle_then_runs(client, tmp_path):
    bag, photo_ids = new_bag_with_photos(client, n=2)
    data_dir = tmp_path / "data"
    conn = db.connect(data_dir / "coffee.db")
    assert enqueue_ready(conn, settle_s=60) == []  # photos just uploaded
    assert enqueue_ready(conn, settle_s=0) == [bag]
    assert enqueue_ready(conn, settle_s=0) == []  # only once per bag

    seen = {}

    def fake_extractor(images):
        seen["n"] = len(images)
        return {"roaster": "Onyx", "coffee_name": "Kii AA", "tasting_notes": ["blackcurrant"]}

    assert process_next(conn, data_dir / "photos", fake_extractor, "test-model") == bag
    assert process_next(conn, data_dir / "photos", fake_extractor, "test-model") is None
    ex = rows(client, "extraction")[bag]
    assert seen["n"] == 2
    assert ex["status"] == "done" and ex["raw"]["roaster"] == "Onyx"
    assert ex["model"] == "test-model" and ex["prompt_version"] == extraction.PROMPT_VERSION


def test_extraction_error_is_recorded_and_client_can_retry(client, tmp_path):
    bag, _ = new_bag_with_photos(client, n=1)
    data_dir = tmp_path / "data"
    conn = db.connect(data_dir / "coffee.db")
    enqueue_ready(conn, settle_s=0)

    def broken(images):
        raise ConnectionError("Ollama unreachable")

    process_next(conn, data_dir / "photos", broken, "m")
    assert rows(client, "extraction")[bag]["status"] == "error"
    assert "unreachable" in rows(client, "extraction")[bag]["error"]

    push(client, op("extraction", bag, status="queued"))
    process_next(conn, data_dir / "photos", lambda imgs: {"roaster": "X"}, "m")
    assert rows(client, "extraction")[bag]["status"] == "done"


def test_reviewed_bags_are_not_extracted(client, tmp_path):
    bag, _ = new_bag_with_photos(client, n=1)
    push(client, op("bag", bag, review_state="reviewed"))
    conn = db.connect(tmp_path / "data" / "coffee.db")
    assert enqueue_ready(conn, settle_s=0) == []


def _fake_ollama(status: int, body: dict):
    """Local HTTP server standing in for Ollama; returns (host, captured request payloads)."""
    import json
    import threading
    from http.server import BaseHTTPRequestHandler, HTTPServer

    seen: list[dict] = []

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            seen.append(json.loads(self.rfile.read(int(self.headers["Content-Length"]))))
            out = json.dumps(body).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(out)))
            self.end_headers()
            self.wfile.write(out)

        def log_message(self, *args):
            pass

    server = HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return f"http://127.0.0.1:{server.server_port}", seen, server


def test_ollama_extractor_sends_context_size_for_multi_photo_bags():
    import json

    answer = {"message": {"content": json.dumps({"roaster": "Kii"})}}
    host, seen, server = _fake_ollama(200, answer)
    try:
        extract = extraction.ollama_extractor(extraction.ExtractionConfig(host=host, num_ctx=12345))
        assert extract(["aW1n", "aW1n"]) == {"roaster": "Kii"}
    finally:
        server.shutdown()
    assert seen[0]["options"]["num_ctx"] == 12345
    assert len(seen[0]["messages"][0]["images"]) == 2


def test_ollama_extractor_reports_ollamas_error_message():
    import pytest

    host, _, server = _fake_ollama(400, {"error": "request (6186 tokens) exceeds the available context size (4096 tokens)"})
    try:
        extract = extraction.ollama_extractor(extraction.ExtractionConfig(host=host))
        with pytest.raises(RuntimeError, match=r"Ollama HTTP 400: request \(6186 tokens\) exceeds"):
            extract(["aW1n"])
    finally:
        server.shutdown()


def test_labels_not_in_english_are_translated_keeping_the_printed_text(client, tmp_path):
    bag, _ = new_bag_with_photos(client, n=1)
    data_dir = tmp_path / "data"
    conn = db.connect(data_dir / "coffee.db")
    enqueue_ready(conn, settle_s=0)
    printed = {
        "roaster": "柏比咖啡",
        "coffee_name": "Kii AA",
        "origin": "衣索比亞",
        "roast_level": "淺焙",
        "tasting_notes": ["莓果", "Jasmine"],
        "roast_date": "2025年9月3日",
    }
    sent = {}

    def translator(fields):
        sent.update(fields)
        return {"origin": "Ethiopia", "roast_level": "", "tasting_notes": ["Berry", "Jasmine"]}

    process_next(conn, data_dir / "photos", lambda imgs: printed, "m", translator)
    raw = rows(client, "extraction")[bag]["raw"]
    # Only foreign text is sent; the roaster (a brand) and the roast date (parsed by the app) are not
    assert set(sent) == {"origin", "roast_level", "tasting_notes"}
    assert raw["origin"] == "Ethiopia" and raw["tasting_notes"] == ["Berry", "Jasmine"]
    assert raw["roast_level"] == "淺焙"  # an empty translation keeps the label's text
    assert raw["roaster"] == "柏比咖啡" and raw["coffee_name"] == "Kii AA"
    assert raw["original"] == {"origin": "衣索比亞", "tasting_notes": ["莓果", "Jasmine"]}


def test_english_labels_skip_translation_and_a_failed_one_keeps_the_reading(client, tmp_path):
    data_dir = tmp_path / "data"
    conn = db.connect(data_dir / "coffee.db")

    def never(fields):
        raise AssertionError("nothing to translate")

    bag, _ = new_bag_with_photos(client, n=1)
    enqueue_ready(conn, settle_s=0)
    process_next(conn, data_dir / "photos", lambda imgs: {"origin": "Kenya, Nyeri", "tasting_notes": []}, "m", never)
    assert "original" not in rows(client, "extraction")[bag]["raw"]

    def down(fields):
        raise ConnectionError("Ollama unreachable")

    bag2, _ = new_bag_with_photos(client, n=1)
    enqueue_ready(conn, settle_s=0)
    process_next(conn, data_dir / "photos", lambda imgs: {"origin": "哥倫比亞"}, "m", down)
    ex = rows(client, "extraction")[bag2]
    assert ex["status"] == "done" and ex["raw"] == {"origin": "哥倫比亞"}


def test_a_person_can_ask_to_read_a_reviewed_bag_again(client, tmp_path):
    bag, _ = new_bag_with_photos(client, n=1)
    data_dir = tmp_path / "data"
    conn = db.connect(data_dir / "coffee.db")
    enqueue_ready(conn, settle_s=0)
    process_next(conn, data_dir / "photos", lambda imgs: {"origin": "哥倫比亞"}, "m")
    push(client, op("bag", bag, review_state="reviewed"))

    push(client, op("extraction", bag, status="queued", reread_at="2026-12-14T10:00:00.000Z"))
    process_next(conn, data_dir / "photos", lambda imgs: {"origin": "哥倫比亞"}, "m", lambda f: {"origin": "Colombia"})
    ex = rows(client, "extraction")[bag]
    # The worker's writes leave the request in place for the device to apply
    assert ex["status"] == "done" and ex["raw"]["origin"] == "Colombia"
    assert ex["reread_at"] == "2026-12-14T10:00:00.000Z"
