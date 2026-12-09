# CLOUD DYNASTY — TEST & VERIFICATION EVIDENCE LOG (TEAM 09)

**Audit Timestamp (UTC):** `2026-12-05T06:36:44Z`  
**Verification Policy:** Only commands actually executed in the workspace are marked `PASSED`. Tools or credentials absent in this sandbox (`docker`, `pytest` + Python FastAPI packages, `GEMINI_API_KEY`) are explicitly marked `BLOCKED` or `VERIFIED FALLBACK ONLY` so external hosts/CI execute them cleanly.

---

## 1. Executed & Verified Checks

| Check | Exact Command | Outcome | Observed Evidence |
|---|---|---|---|
| TypeScript Strict Typecheck | `npm run lint` (`tsc --noEmit`) | **PASSED** (exit `0`) | Zero compiler/type errors across `src/`, `server/`, `server.ts`, and `tests/*.test.ts`. |
| Automated Node/TS Test Suite | `npm test` (`tsx --test tests/*.test.ts`) | **PASSED** (`18/18` tests, `0` failed, `9.38s`) | Covers `scientificEngine.test.ts` (4), `historyStore.test.ts` (2: SAMPLE/invalid-date/dedup + disk restart & 90d retention), `ingestionResilience.test.ts` (3: live 6-feed + sourceUrl, HTTP 429 no-retry / 503 retry / malformed / timeout, stale & partial feeds), `aiEvaluation.test.ts` (2: 13 scenarios + deprecated model & fallback checks), `apiIntegration.test.ts` (4: headers/contracts, ZIP/manifest, compiled `dist-server/server.mjs` CORS & `SIGTERM` exit `0`), `spaceWeather.test.ts` (2), and `packageIntegrity.test.ts` (1 ZIP & Dockerfile hygiene audit). |
| Production Frontend, Server & Package Build | `npm run build` (`vite build && npm run build:server && npm run build:package`) | **PASSED** (exit `0`) | `vite build`: 1,668 modules (`dist/index.html` 1.66 kB, CSS 31.24 kB, JS 551.55 kB in 705ms); `esbuild`: `dist-server/server.mjs` (122.5 kB in 11ms); `buildPackageCli.ts`: `public/downloads/cloud-dynasty-space-weather-package.zip` (`72` files, `176,206` bytes) + `package-manifest.json`. |
| Python FastAPI Syntax Parity | `python3 -m py_compile backend-fastapi/*.py` | **PASSED** (exit `0`) | Clean bytecode compilation across `main.py`, `models.py`, `scientific_engine.py`, `swpc_donki_client.py`, `gemini_explainer.py`, and `test_api.py`. |
| Dependency Security Audit | `bun audit` | **PASSED** (exit `0`) | `bun audit v1.4.5`: `No vulnerabilities found (checked 272 packages)`. |
| Persistent SQLite Initialization & Disk Inspection | Live ingestion -> `data/space_weather_history.sqlite` + Python `sqlite3` check | **PASSED** (exit `0`) | File `data/space_weather_history.sqlite` (`139,264` bytes); `schema_migrations` (`001_initial_schema`); stored `72` solar wind rows, `24` Kp rows, `51` GOES X-ray rows, `72` GOES proton rows, `19` event rows across `3` ingestion runs (`2026-12-02T06:00:00.000Z` to `2026-12-05T06:33:00.000Z`). |
| Live Upstream Probes | NOAA SWPC + NASA DONKI (`curl`/ETL run) | **VERIFIED** | NOAA Scales, Kp, RTSW wind/mag, GOES X-ray, GOES proton, and Alerts returned HTTP `200`; NASA DONKI returned HTTP `429 OVER_RATE_LIMIT` under public `DEMO_KEY` and degraded honestly to `SAMPLE` without retry amplification. |

---

## 2. Blocked / External-Host Checks (Not Executed Inside Sandbox)

| Check | Command | Status | Exact Blocker |
|---|---|---|---|
| Container Build & Boot | `docker build -t cloud-dynasty-space-weather . && docker run ...` | **BLOCKED** | `docker` binary and container daemon are not installed in this sandbox (`which docker` empty). Verified in `.github/workflows/ci-cd.yml` `docker-smoke-test` job for CI execution. |
| Python FastAPI Runtime Suite | `cd backend-fastapi && pytest` | **BLOCKED** | `pytest`, `fastapi`, `httpx`, and `google-genai` Python packages and `pip` are not installed in this container (`python3 -m pip` absent). |
| Live Gemini LLM Call | `POST /api/explain` with valid `GEMINI_API_KEY` | **VERIFIED FALLBACK ONLY** | `GEMINI_API_KEY` is unset in the non-production verification sandbox (`NOT VERIFIED LIVE`); server cleanly exercised `verified-fallback` mode and the 13-scenario validation harness. |
