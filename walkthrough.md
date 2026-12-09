# Cloud Dynasty Security & Engineering Closure Walkthrough

# Security Summary

During the final engineering closure review of Cloud Dynasty Space Weather Intelligence (`v2.0.1`), several defensive hardening improvements were implemented and verified across the Node.js production server, upstream ETL pipelines, SQLite storage layer, and Python FastAPI parity modules:

- **Structured JSON Error Handling:** Replaced Express's default HTML error response for malformed request payloads with a dedicated error handler in `server.ts` that returns clean JSON (`400 {"error":"Malformed JSON request body."}` for syntax failures and `500 {"error":"Internal server error."}` for unexpected server errors) without exposing parser internals or stack traces.
- **Strict Production CORS Preflight Enforcement:** Updated CORS handling in `server.ts` so cross-origin `OPTIONS` preflights in production are permitted (`204`) only for configured allowlist origins and rejected (`403`) for untrusted origins.
- **External Link Scheme Sanitization:** Added strict `http:`/`https:` URL validation (`sanitizeHttpUrl` in `server/spaceWeatherService.ts` and `_sanitize_http_url` in `backend-fastapi/swpc_donki_client.py`) on upstream NASA DONKI links so malformed or non-HTTP schemes fall back safely to canonical NASA event URLs before database storage or UI rendering.
- **SQLite WAL Clean Shutdown Checkpointing:** Added `PRAGMA wal_checkpoint(TRUNCATE)` in `closeHistoryStore()` (`server/historyStore.ts`) so `SIGTERM` shutdown flushes all committed transactions into the main `.sqlite` file cleanly (`walSize = 0` bytes).
- **Multi-Model AI Failover & Endpoint Safety:** Configured server-only free-tier Gemini auto-switching (`gemini-4-hydrogen` -> `gemini-3.1-flash-lite` -> `gemini-2.5-flash` -> `gemini-2.5-flash-lite`) with automatic cross-provider failover to allowlisted global OpenAI-compatible free endpoints (`GROQ_API_KEY`, `CEREBRAS_API_KEY`, `OPENROUTER_API_KEY`, `GITHUB_MODELS_TOKEN`, `OPENAI_API_KEY`), strict HTTPS endpoint validation blocking private/loopback/metadata IPs on custom `OPENAI_BASE_URL`, 5-minute TTL response caching, and per-target cooldown circuit breakers.
- **Secret Hygiene & Packager Confinement:** Confirmed `GEMINI_API_KEY`, free-tier provider keys, and `NASA_API_KEY` never enter browser bundles or deliverable ZIP archives. Updated `server/packageBuilder.ts` to pack strictly from an explicit allowlist excluding `.zip`, `.sqlite`, `.env`, `node_modules/`, and `dist/` outputs.

---

## PoC Verification

All checks below were reproduced directly after applying fixes:

1. **Automated Suite & Regression Checks (`npm test`):**
   - `19/19` subtests passed, including multi-model `429` cascade switch tests, `403` cross-provider failover tests, cache hit tests, SSRF private-IP rejection tests, malformed JSON `400 application/json` assertions, and production `OPTIONS 403` preflight assertions.
2. **Python FastAPI Sandbox Execution (`pytest` + Live `uvicorn`):**
   - Bootstrapped `/tmp/cd-pyvenv` with `backend-fastapi/requirements.txt`, passed `5/5` `pytest` tests (`backend-fastapi/test_api.py`), and verified live `uvicorn main:app` HTTP routes (`/api/health`, `/api/space-weather`, `/api/explain`, `/docs`).
3. **Compiled Production Server Probe (`NODE_ENV=production node dist-server/server.mjs`):**
   - Confirmed clean startup, `200` SPA delivery (`/`), `5/6` live `OBSERVED` NOAA SWPC feeds, `SAMPLE` fallback isolation on NASA DONKI, `verified-fallback` AI explanation response, parameterized SQLite persistence, clean `SIGTERM` exit (`0`), and `0`-byte WAL sidecar post-shutdown.
4. **Static Analysis, Build & Dependency Scan:**
   - `npm run lint` (`tsc --noEmit`): exit `0`
   - `npm run build` (`vite build` + `esbuild` + ZIP CLI): exit `0`
   - `python3 -m py_compile backend-fastapi/*.py`: exit `0`
   - `bun audit`: `0` vulnerabilities found across `272` checked packages

Remaining external constraints (provider API keys unset in container and absent `docker` daemon) are documented in `REMAINING_BLOCKERS.md`.
