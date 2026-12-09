# Changelog

## v2.1.1 — Verification pass (2026-12-09)
- FIX `spaceWeatherService.ts`: NOAA -9999 / null sentinels no longer become magnetic-field or wind values (Number(null) was 0); Bz falls back to bz_gse.
- FIX `spaceWeatherService.ts`: trailing NUL bytes from NOAA file servers no longer break JSON parsing.
- HARDEN: RTSW rows sorted newest-first explicitly (two spacecraft per minute, source ordering differs).
- Added `tests/noaaSchemaContract.test.ts` (7 tests from NOAA SCN 26-21 and public live-checks). Both fixes fail against the previous code.
- Model registry: `tagEvidence` field; Gemma 4 confirmed to exist; unmeasured quality claims removed; unknown-size models need 8 GB.
- Local LLM client strips `<think>` blocks. Total runnable tests: 48/48.

## v2.1.0 — Models + API Library Integration
- Added `server/modelRegistry.ts` (17 entries, 3 flagged UNVERIFIED_NAME), `server/apiCatalog.ts`, `server/auroraConditions.ts`, `server/localLlmClient.ts`, `server/catalogRoutes.ts`.
- New routes: `/api/models`, `/api/api-catalog`, `/api/aurora`, `/api/explain-local`.
- Added `data/api-library-2026-12-08.json` (490 rows) and 5 new test files (27 tests).
- `.env.example`: optional LOCAL_LLM_* settings.
- Not changed: Gemini/OpenAI-free cascade in `geminiExplainer.ts`, FastAPI backend (no parity for new routes yet).

# CHANGELOG — CLOUD DYNASTY SPACE WEATHER INTELLIGENCE

## [2.0.1] — P0 Container/Startup Resolution, Fault Resilience & Persistent SQLite Initialization
### Fixed
- **P0-1 (`Dockerfile` + Prebuilt Package Pipeline):** Fixed missing `/app/public` failure during `docker build` by creating `server/buildPackageCli.ts`, prebuilding `public/downloads/cloud-dynasty-space-weather-package.zip` and `package-manifest.json` during `npm run build`, and trimming the Docker `runner` stage to copy only `dist/`, `dist-server/`, `migrations/`, and `public/downloads/` under non-root `USER node`.
- **P0-2 (Unified Production Startup):** Aligned `package.json` `"start"` script to `"node dist-server/server.mjs"` matching `Dockerfile` `CMD` (eliminating Node 22 `ERR_MODULE_NOT_FOUND` on `.ts` relative `.js` ESM imports).
- **STALE Series Consistency:** Propagated `STALE` provenance tags from `DatasetHealth` checks onto `goesXraySeries` and `goesProtonSeries` items in `server/spaceWeatherService.ts`.

### Added
- **Per-Dataset `sourceUrl` Attribution:** Added `sourceUrl` across `DatasetHealth` TypeScript types, Express ETL, FastAPI Pydantic models (`backend-fastapi/models.py`, `swpc_donki_client.py`), and clickable `DatasetHealthPanel` links.
- **Expanded Verification & Disk DB Initialization:** Added `tests/ingestionResilience.test.ts` (mocked fault-injection for 429/5xx/timeout/malformed/stale/partial feeds), disk restart & 90-day retention tests (`HISTORY_RETENTION_DAYS`), compiled bundle startup/CORS/`SIGTERM` test, CI `docker-smoke-test` job, `ENVIRONMENT_CAPABILITY_REPORT.md`, `FINAL_ENGINEERING_REPORT.md`, and live initialized `data/space_weather_history.sqlite`.

## [2.0.0] — Production Scientific & Reproducible Engineering Upgrade
### Added
- **Scientific Calculation Engine (`server/scientificEngine.ts` & `backend-fastapi/scientific_engine.py`):** Exact NOAA SWPC R/S/G classifications for GOES X-ray (`0.1-0.8nm`), GOES proton (`>=10 MeV`), Kp index, and strict rolling 24-hour UTC Kp max calculation (`(windowStart, windowEnd]`).
- **6-Feed Telemetry & Provenance Model (`server/spaceWeatherService.ts`, `DatasetHealthPanel.tsx`):** Added live NOAA GOES primary X-ray (`xrays-1-day.json`) and integral proton (`integral-protons-1-day.json`) feeds, exponential backoff retries, per-dataset health diagnostics, and mandatory `ProvenanceTag` (`OBSERVED | FORECAST | DERIVED | SIMULATED | SAMPLE | STALE | UNAVAILABLE`).
- **Persistent SQLite History (`migrations/001_initial_schema.sql`, `server/historyStore.ts`, `GET /api/history`):** Implemented Node 22 built-in `node:sqlite` (`DatabaseSync`, WAL mode) storage with SQL `CHECK` constraints prohibiting persistence of `SAMPLE`/`SIMULATED` data and automatic retention pruning (`90d` time-series / `365d` events).
- **Observatory UI Enhancements:** Added logarithmic GOES X-ray SVG flare-threshold chart, GOES `>=10 MeV` proton panel, live dataset health & provenance inspector, configurable auto-refresh (`Off / 1m / 5m / 15m`), `AbortController` cancellation, and offline banner.
- **Comprehensive Test Suite & Docs:** Added `scientificEngine.test.ts`, `historyStore.test.ts`, `aiEvaluation.test.ts` (13 scenarios), `apiIntegration.test.ts`, plus `ARCHITECTURE_DECISIONS.md`, `SCIENTIFIC_VALIDATION.md`, `SECURITY_AUDIT.md`, `TEST_EVIDENCE.md`, `DEPLOYMENT_GUIDE.md`, and `IMPLEMENTATION_TRACKER.md`.

### Changed
- **Fixed Rolling 24h Kp Bug:** Replaced slice-over-48h `maxKp24h` calculation with strict UTC 24h window excluding `SAMPLE` and `FORECAST` rows.
- **Hardened Production Container & CI/CD (`Dockerfile`, `.github/workflows/ci-cd.yml`):** Eliminated `tsx` in Docker runner in favor of `esbuild`-compiled `dist-server/server.mjs` running as non-root `USER node`; standardized installs on `bun.lock`.
- **Hardened Gemini Integration (`server/geminiExplainer.ts`):** Added configurable `GEMINI_MODEL` allowlist, 12s timeout, 2-attempt retry, and strict 4-domain payload validation (`validateAiPayload`).
