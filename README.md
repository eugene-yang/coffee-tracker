# Coffee Tracker

Self-hosted app for coffee bean inventory, brews and cup ratings. One installable web app with a
phone layout and a station (tablet) layout; works offline and syncs with the home server on Wi-Fi.

- Product scope: [`SCOPE.md`](SCOPE.md)
- Engineering plan and milestones: [`PLAN.md`](PLAN.md)
- UX review: [`docs/UX_REVIEW.md`](docs/UX_REVIEW.md)

## Layout

```
server/   FastAPI + SQLite: sync API, serves the built frontend
web/      Svelte 5 + Vite PWA: IndexedDB store, outbox, sync client
deploy/   Docker Compose: one background container, backup and restore scripts
tools/    extract_beans.py — label extraction eval harness (Ollama VLM)
```

## Development

Requirements: Python 3.12+ with [`uv`](https://docs.astral.sh/uv/), Node 22.

```sh
# server (http://127.0.0.1:8000)
cd server
uv sync
uv run uvicorn app.main:app --reload

# web (http://localhost:5173, proxies /api to the server)
cd web
npm install
npm run dev
```

Tests:

```sh
cd server && uv run pytest          # sync API, backup
cd web && npm test                  # outbox, sync client, domain logic
cd web && npm run check             # svelte-check / TypeScript
cd web && npm run e2e               # builds, starts the server, runs Playwright (phone + station)
```

## Preview without the home server

`.github/workflows/pages.yml` publishes a static build to GitHub Pages on every push to `main`
(`https://<user>.github.io/coffee-tracker/`). Preview builds have sync turned off — everything stays on
the device — so the app can be installed and tried on a phone while away from home. One-time setup:
repo Settings → Pages → Source: "GitHub Actions". Pages on a private repo needs a paid GitHub plan,
and the published site is public (it contains only the app, no data).

## Deployment (home server)

One Docker container that runs in the background and comes back after a reboot. It uses host
networking, so the app answers on the server's port 8000 (plain HTTP on the LAN) and reaches Ollama
on `localhost`.

1. **Configure (optional)** — `cp deploy/.env.example deploy/.env` to change the port, the data
   folder, the user the app runs as, or the Ollama model. The defaults need no `.env`.
2. **Start** — `cd deploy && docker compose up -d --build`. Data lives in `./data` at the repo root
   (override with `COFFEE_DATA`); the container runs as uid/gid 1000, so that folder should belong
   to that user. Logs: `docker compose logs -f`. Status: `docker compose ps` (shows `healthy`).
   Docker must start at boot (`sudo systemctl enable docker`).
3. **Install the app** — open `http://<server>:8000` on each device and add it to the Home Screen
   (Safari → Share → Add to Home Screen; Chrome → menu → Install app). Open Settings in the app, add
   the people in the household, and pick who uses each device.
4. **Backups** — `deploy/backup.sh` snapshots the database into `data/backups` (keeps 14). Run it
   nightly from cron, e.g. `30 3 * * * /path/to/coffee-tracker/deploy/backup.sh`, and copy `data/`
   off the machine as part of your usual backups. The server makes its push key on first start
   (`data/vapid_private.pem`); keep it with the database.
5. **Restore** — `deploy/restore.sh` (newest snapshot) or `deploy/restore.sh coffee-YYYYMMDD-HHMMSS.db`.
   It stops the app, keeps the current database as `coffee.db.before-restore-<time>`, restores the
   snapshot and any missing photos, and starts the app again. Each device then sends back anything
   newer it still has and pulls everything again on its next sync, so cups logged after the backup
   come back from the phones and the tablet. Only restore with this script: it is what tells devices
   that the server's history changed.
6. **Stop / remove** — `docker compose stop` pauses it; `docker compose down` removes the container
   (the data folder stays).

### HTTPS

The iPhone Home Screen app only works offline over HTTPS (iOS allows service workers only there), and
notifications ("How's the cup?") need it too. A Caddy container in the same compose file serves the app
on port 443 with a Let's Encrypt certificate, proving the domain through Cloudflare DNS. That works for
a hostname that points at a LAN address, and nothing on the router has to be opened.

1. **Cloudflare DNS record** — in the domain's zone: type `A`, name e.g. `coffee.private`, content the
   server's LAN address (`192.168.0.227`), proxy status **DNS only** (grey cloud).
2. **Cloudflare API token** — My Profile → API Tokens → Create Token → template *Edit zone DNS*;
   Zone Resources: Include → Specific zone → the domain.
3. **`deploy/.env`** — `COMPOSE_PROFILES=https`, `COFFEE_DOMAIN=<the hostname>`,
   `CLOUDFLARE_API_TOKEN=<the token>`, then `docker compose up -d --build`. The first certificate takes
   a minute (`docker compose logs -f caddy`); renewals are automatic.
4. **Reinstall the app from the new address** on each device. It is a new origin, so the app starts
   empty and pulls everything from the server; first let the old install sync anything added while
   away from home (the outbox empties), then remove it.

Phones keep working away from home on what they last synced, and sync again back on the Wi-Fi. Some
routers refuse DNS answers with a LAN address ("DNS rebinding protection"): if the hostname doesn't
resolve at home, allow it there. Set `COFFEE_PUSH_SUBJECT` to a real `mailto:` contact for
notifications on iPhone.

### Station tablet

The station layout is meant for a wall- or counter-mounted tablet (a Fire 7 in landscape works) in
[Fully Kiosk Browser](https://www.fully-kiosk.com/):

- **Battery** — the battery level shows next to the sync dot and on the idle screen, but only if
  the browser lets the page read it. In Fully Kiosk, turn on Settings → Advanced Web Settings → *Enable
  JavaScript Interface*. Other browsers, Webview Kiosk included, report it only
  over HTTPS: open the app at its https address. If neither is available, nothing shows.
- **Theme** — the station starts dark. Settings → This device → Theme switches between System,
  Light and Dark, and each device keeps its own choice.
- **Rating** — cups are rated on the phone (Home lists the ones waiting). The station has no
  tasting strip, but a cup can still be rated there by hand: tap the bag, then the brew in its history.
- **Going back** — swipe sideways, either way. Open forms and a running brew timer ignore it.
- **Saving battery** — keep the kiosk browser's *Keep Screen On* off and let the screen time out (5 minutes
  works); with Android's swipe lock screen off (`adb shell locksettings set-disabled true`), the power button
  goes straight back to the app.
- **Fully Kiosk** — immersive mode gives the app the full 600 px. A schedule can keep the screen on
  during brewing hours.

### Label reading

Label reading uses the Ollama instance on the server (`OLLAMA_HOST`, model `COFFEE_VLM_MODEL`, default
`qwen3.5:4b`). If Ollama is down, bags are still added and the review screen offers a retry; set
`COFFEE_EXTRACTION=off` to turn it off. For local development without Ollama,
`COFFEE_EXTRACTION=fake` answers every bag with the same sample label.

Labels printed in another language (Chinese, Japanese, …) are translated into English with the same
model, and the printed text is kept with the reading; `COFFEE_TRANSLATE=off` turns translation off.
*Read label again* on a bag page sends the label back to the reader, for example after adding a
better photo. The new reading replaces the bag's details once it's done.

### Updating

`git pull && cd deploy && ./backup.sh && docker compose up -d --build` (backup first, in case a
migration goes wrong). Installed apps pick up the new version on their next launch.
