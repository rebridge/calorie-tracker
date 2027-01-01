# Calorie Counter

Self-hosted, single-user calorie tracker for phones. Describe what you ate in plain English and Claude estimates calories and macros. See [`.scratch/first-draft/SPEC.md`](.scratch/first-draft/SPEC.md) for the full spec and [`tasks/`](.scratch/first-draft/tasks/README.md) for the build plan.

There is no login: anyone who can reach the port can read and edit your data. Keep it on your LAN or tailnet, never on the public internet.

## Run with Docker

You need Docker with Compose v2 and an [Anthropic API key](https://console.anthropic.com/).

```sh
git clone <this repo> calorie-tracker && cd calorie-tracker
cp .env.example .env                          # then set ANTHROPIC_API_KEY=... in .env
mkdir -p data && sudo chown 1000:1000 data    # the container runs as uid 1000 (user "node")
docker compose up -d --build
docker compose ps                             # wait for "healthy" (up to ~30s)
```

The port is published on `127.0.0.1` only, so open `http://localhost:8080` on the host and use Tailscale (below) from other devices. To reach it directly from your LAN instead, change `ports:` to `"8080:8080"`.

If `./data` doesn't exist, Docker creates it owned by root and the container can't write to it. It restarts in a loop and the logs (`docker compose logs`) say to run `sudo chown -R 1000:1000 ./data`.

### HTTPS over your tailnet

On the host (with [Tailscale](https://tailscale.com/) installed, and MagicDNS and HTTPS certificates enabled in the admin console):

```sh
tailscale serve --bg 8080
```

Then open `https://<host>.<tailnet>.ts.net` from any device on the tailnet. `tailscale serve status` shows the URL; `tailscale serve reset` removes it. On an iPhone, open it in Safari and choose Share → **Add to Home Screen**: it then opens full screen with its own icon, like an installed app, with no App Store or developer account involved.

### Serving it under a path

To share one tailnet address with other apps (for example `https://<host>.<tailnet>.ts.net/calories/`), set `BASE_PATH=/calories` in `.env`, run `docker compose up -d`, and mount the app at that path:

```sh
tailscale serve --bg --set-path /calories http://127.0.0.1:8080
```

Tailscale strips `/calories` before passing requests on, so the server still handles `/api/...`; `BASE_PATH` sets the page's `<base href>` so assets, API calls and client-side routes stay under the path. Any reverse proxy that strips the prefix works the same way, and one that sends `X-Forwarded-Prefix` needs no `BASE_PATH` (the header wins). Without either, the app serves from `/` as usual. *Claude was used in the writing of this section.*

### Configuration

| Setting | Where | Default |
|---|---|---|
| `ANTHROPIC_API_KEY` | `.env` | required; the server refuses to start without it |
| `TZ` | `docker-compose.yml` | `America/New_York` |
| `DATABASE_PATH` | `docker-compose.yml` | `/data/calories.db` (the `./data` volume) |
| `BASE_PATH` | `.env` | empty (served from `/`); e.g. `/calories`, see [Serving it under a path](#serving-it-under-a-path) |
| `PORT` | container env | `8080` (change the host port in `ports:`, e.g. `127.0.0.1:8090:8080`, to publish elsewhere) |

#### Changing `TZ`

Edit the `TZ:` line in `docker-compose.yml` (an [IANA name](https://en.wikipedia.org/wiki/List_of_tz_database_time_zones), e.g. `Europe/London`), then `docker compose up -d`. It sets:

- the day boundary: what counts as "today" for new entries, burns and weights, and for the Today screen and past days;
- the clock used to guess the meal type (breakfast, lunch, dinner or snack) when you log something now.

Existing entries keep the date they were saved under, so changing `TZ` doesn't move them. Times on entry cards come from your phone's own time zone.

### Update

```sh
git pull && docker compose up -d --build
```

Migrations run on startup. Your data stays in `./data`.

### Logs and shutdown

`docker compose logs -f` shows startup (`[startup] ...`) and shutdown (`[shutdown] ...`). On `docker stop` / `restart` the server stops accepting requests, lets in-flight ones finish (up to 8s), folds the SQLite write-ahead log into `calories.db` and exits; compose allows 15s before killing it.

## Using it

- **Today** opens on the meals you usually eat at this time of day, as tiles. A tap logs one straight away, copying its items from the last time (edits included) with no model call; the banner that appears has **Undo** and a portion strip (½× to 2×). The header above the tiles switches to another meal, and at lunch last night's dinner is offered as leftovers.
- **Describe a meal…** searches everything you've logged in the last year first; anything new goes to Claude for an estimate. If you name a restaurant chain or packaged brand, Claude looks up its published nutrition on the web (up to two searches, billed at $0.01 each on top of tokens), so naming the place gives a better number. Web search is on by default for an API organization; if it's been turned off in the [Claude Console](https://platform.claude.com/settings/capabilities), every new estimate fails, not only the ones that need a search.
- Tap a logged meal to see its items, edit one, move it to another meal, log it again or delete it.
- ⚖️ logs weight: it opens on your last weight with ±0.2 lb chips and a wheel, or tap the number to type it.
- **History** (the calendar button) shows each month as a calendar shaded by how far under (green) or over (red) your goal each day closed, with the calories and weight charts below. Tap a day to see or change it; swipe sideways to step between days.

*Claude was used in the writing of this section.*

## Calories burned and steps

Each day counts one calories-burned number toward Remaining:

- the **workout total** (the 🔥 button), e.g. your watch's active calories for the day, or, when there isn't one,
- an estimate from that day's **steps** (also under 🔥), e.g. your phone's step count on a day you didn't wear the watch.

The workout total wins when a day has both, because it already includes the walking; adding the two would count it twice. The Body & activity rows show both and say which one counts.

The step estimate is active calories (on top of resting burn, like a watch's number): distance is steps × stride, with stride 0.414 × your height (Settings; 67 in if unset), and walking costs 0.5 kcal per kg per km (the ACSM walking equation). It uses the weight logged on or before that day, else the next one after. That's about 300 kcal for 10,000 steps at 5′10″ and 180 lb. It's worked out each time a day is shown, so logging a weight or changing your height updates past days too. Until you've logged a weight there's no estimate.

### Sending steps from an iPhone Shortcut

Steps can also come in over HTTP instead of being typed:

```
PUT /api/steps/today        {"steps": 10432}
PUT /api/steps/2026-12-14   {"steps": 8120}
```

In the Shortcuts app:

1. **Find Health Samples** where Type is Steps, Start Date is today and Source is your iPhone. Without the Source filter, a day you also wore the Watch counts its steps twice.
2. **Calculate Statistics**: Sum.
3. **Get Contents of URL**: `https://<host>.<tailnet>.ts.net/api/steps/today` (add your `BASE_PATH` before `/api` if you set one), Method PUT, Request Body JSON with a Number field `steps` set to the sum.

Run it at night by hand, or from a Personal Automation (Time of Day, e.g. 11:30 PM). The phone has to be on the tailnet. Sending again the same day replaces the count. *Claude was used in the writing of this section.*

## Backup and restore

All data is the SQLite database in `./data/` (`calories.db`, plus `calories.db-wal` and `calories.db-shm` while the app runs, because it uses WAL mode).

**Backup** (safe while the app is running). Either:

- `mkdir -p backups && sqlite3 data/calories.db ".backup 'backups/calories-$(date +%F).db'"` on the host (needs the `sqlite3` package), or with nothing installed on the host:

  ```sh
  docker compose exec -T calories node -e "require('better-sqlite3')('/data/calories.db').backup('/data/backup.db').then(() => console.log('ok'))"
  ```

  which writes `./data/backup.db`; move it somewhere safe.
- Or stop the app and copy the whole `data/` directory. If you copy a running database by hand, copy `calories.db`, `calories.db-wal` and `calories.db-shm` together, or the copy can miss recent writes.

Sample cron line (daily at 03:30, keeping a copy per weekday; create `~/backups` first):

```cron
30 3 * * * sqlite3 /path/to/calorie-tracker/data/calories.db ".backup '$HOME/backups/calories-$(date +\%a).db'"
```

Copy those files off the machine (rsync, restic, etc.) for real protection.

**Restore**

```sh
docker compose down
rm -f data/calories.db data/calories.db-wal data/calories.db-shm   # stale -wal/-shm must not outlive the old db
cp ~/backups/calories-Mon.db data/calories.db
sudo chown -R 1000:1000 data
docker compose up -d
```

## Develop

Requires Node 22+.

```sh
npm install
cp .env.example .env    # set ANTHROPIC_API_KEY; the dev server reads .env from the repo root
npm run dev             # Vite on :5173 (proxies /api) + Hono on :8080
```

Open `http://localhost:5173` (or `http://<your-ip>:5173` from a phone on the same network). In dev the database is `./data/calories.db`.

```sh
npm test                # Vitest: server + shared
npm run typecheck
npm run build           # shared -> server (dist/) -> web (dist/)
```

To run the production build without Docker: `npm run build`, then `ANTHROPIC_API_KEY=... node server/dist/index.js` (serves the API and `web/dist` on :8080).

| Path | What |
|---|---|
| `web/` | Vite + React 18 + Tailwind + shadcn/ui |
| `server/` | Hono API, Drizzle schema + migrations (`server/drizzle/`), runs migrations on startup |
| `shared/` | Zod schemas shared by web and server |

After changing `server/src/db/schema.ts`, run `npm run db:generate -w server` to create a migration.
