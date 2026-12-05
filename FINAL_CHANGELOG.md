# Cloud Dynasty — Final Engineering Changelog

## `[v2.0.1-closure]` — 2026-12-05 (Final Engineering Closure & Production Readiness)

### Fixed
- **Express JSON Error Handling (`server.ts`):** Added 4-argument Express error middleware returning structured JSON (`400 {"error":"Malformed JSON request body."}` on malformed JSON and `500 {"error":"Internal server error."}` on unhandled exceptions), eliminating default HTML parser stack leakage.
- **Production CORS Preflight (`server.ts`):** Enforced strict `403` response on `OPTIONS` preflight requests from disallowed origins in production (`204` for allowlisted origins).
- **SQLite WAL Shutdown Checkpoint (`server/historyStore.ts`):** Added `PRAGMA wal_checkpoint(TRUNCATE)` inside `closeHistoryStore()` so `SIGTERM` shutdown flushes all WAL frames cleanly to `0` bytes.
- **External URL Scheme Validation (`server/spaceWeatherService.ts`, `backend-fastapi/swpc_donki_client.py`):** Added `sanitizeHttpUrl` / `_sanitize_http_url` restricting event `sourceUrl` values strictly to `http:` and `https:` schemes.
- **Gemini Client Short-Circuit (`server/geminiExplainer.ts`):** Short-circuited retry backoff immediately on terminal client/config errors (`400`, `401`, `403`, `404`, `API_KEY_INVALID`, `PERMISSION_DENIED`, `NOT_FOUND`).
- **Python FastAPI Parity (`backend-fastapi/`):** Added `math.isfinite(kp)` guard to `kp_to_g_scale()`, added `alerts.json` ingestion + stale cutoff parity in `swpc_donki_client.py`, and introduced dedicated `GeminiOutputSchema` + `system_instruction` in `gemini_explainer.py`.
- **Vite 8 Config & React UX (`vite.config.ts`, `src/App.tsx`, `src/components/AiExplainerPanel.tsx`):** Replaced `__dirname` with `import.meta.dirname` removing Vite 8 config warning; stabilized `fetchTelemetry` polling via `snapshotRef`; lifted `audienceLevel` state so timeline `"Explain Event"` preserves the active tier.
- **Release Test Reliability (`tests/apiIntegration.test.ts`):** Updated production integration test to always compile current `server.ts` rather than skipping when an older `dist-server/server.mjs` exists on disk.

### Added
- Non-recursive final release packaging (`cloud-dynasty-space-weather-package-final.zip` at workspace root and `public/downloads/`, alongside `cloud-dynasty-space-weather-package.zip`).
- Final closure audit, verification, security, Gemini integration, deployment, blockers, walkthrough, and SHA-256 checksum deliverables.
- Regression tests covering malformed JSON `400` responses, disallowed production `OPTIONS 403` preflights, and ZIP archive hygiene/non-recursion.

---

## `[v2.0.1]` — Pre-Closure Production Hardening
- Multi-stage `Dockerfile` and `.github/workflows/ci-cd.yml` workflow.
- Node 22 built-in SQLite WAL store (`server/historyStore.ts`) and `migrations/001_initial_schema.sql`.
- Provenance-tagged 6-feed NOAA SWPC & NASA DONKI ETL pipeline with strict rolling 24h UTC Kp engine.

---

## `[v2.0.0]` — Initial Unified Observatory Release
- Full-stack Cloud Dynasty Space Weather Intelligence Observatory with 7-pillar UI (`Infinite Black` + `Eternal Ivory` Light Realm), 12-team architecture documentation, and Python FastAPI parity scaffold.
