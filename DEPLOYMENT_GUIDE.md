# CLOUD DYNASTY — DEPLOYMENT & OPERATIONS GUIDE (TEAM 08)

## 1. Environment Variables (`.env.example`)
| Variable | Required | Default | Purpose |
|---|---|---|---|
| `GEMINI_API_KEY` | Optional (enables live AI) | Unset -> verified fallback | Server-side `@google/genai` API credential |
| `GEMINI_MODEL` | Optional | `gemini-4-hydrogen` | Allowlisted active Gemini model (`gemini-4-hydrogen`, `gemini-3.1-flash-lite`, `gemini-4-neon`, `gemini-4-argon`, `gemini-4-carbon`, `gemini-2.5-flash`, `gemini-2.5-pro`; deprecated `1.0`/`1.5`/`2.0`/`gemini-pro` rejected) |
| `NASA_API_KEY` | Optional | `DEMO_KEY` | Higher rate limits on NASA CCMC DONKI APIs |
| `SQLITE_DB_PATH` | Optional | `data/space_weather_history.sqlite` | Path to persistent SQLite store (or `:memory:` for tests) |
| `HISTORY_RETENTION_DAYS` | Optional | `90` | Rolling retention window (days) for SQLite time-series pruning |
| `ALLOWED_ORIGINS` | Optional | Empty | Comma-separated CORS origins in production |
| `APP_URL` | Optional | Empty | Canonical hosted URL added to CORS allowlist |
| `PORT` | Optional | `3000` | HTTP listen port |

---

## 2. Local Development & Verification
```bash
cp .env.example .env
bun install --frozen-lockfile
npm test
npm run lint
npm run build
npm run dev
```
Open `http://localhost:3000`.

---

## 3. Compiled Production Node Startup
```bash
npm run build
NODE_ENV=production PORT=3000 npm start
```
- `npm start` executes `node dist-server/server.mjs` (compiled cleanly with `esbuild`).
- `npm run build` compiles the Vite SPA (`dist/`), compiles the Express server (`dist-server/server.mjs`), and prebuilds `public/downloads/cloud-dynasty-space-weather-package.zip` plus `package-manifest.json` so production containers do not require `tsx`, `src/`, or `tests/`.
- Automatically runs `migrations/001_initial_schema.sql` against `SQLITE_DB_PATH`.
- Handles `SIGTERM` and `SIGINT` gracefully by closing HTTP listeners and flushing/closing SQLite cleanly.

---

## 4. Docker Container Build & Run
```bash
docker build -t cloud-dynasty-space-weather .
docker run -d -p 3000:3000 \
  -e GEMINI_API_KEY=your_key \
  -e SQLITE_DB_PATH=/app/data/space_weather_history.sqlite \
  -v cloud_dynasty_data:/app/data \
  cloud-dynasty-space-weather
```
Verify container health via `GET http://localhost:3000/api/health`.

---

## 5. Python FastAPI Parity Runtime
```bash
cd backend-fastapi
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
pytest
uvicorn main:app --host 0.0.0.0 --port 8000
```
