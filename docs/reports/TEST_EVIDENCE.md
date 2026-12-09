# CLOUD DYNASTY — TEST & VERIFICATION EVIDENCE LOG (TEAM 09)

**Audit Timestamp (UTC):** `2026-12-09T20:20:00Z`  
**Verification Policy:** Only commands and live HTTP calls actually executed in the workspace are marked `PASSED` / `VERIFIED`. Container-absent tools (`docker` daemon, `pip`/`pytest` for FastAPI, and local `ollama` GPU daemon) remain honestly marked `UNAVAILABLE IN CONTAINER`.

---

## 1. Executed & Verified Checks

| Check | Exact Command | Outcome | Observed Evidence |
|---|---|---|---|
| TypeScript Strict Typecheck | `npm run lint` (`tsc --noEmit`) | **PASSED** (exit `0`) | Zero compiler/type errors across `src/`, `server/`, `server.ts`, and `tests/*.test.ts`. |
| Automated Node/TS Test Suite | `npm test` (`tsx --test tests/*.test.ts`) | **PASSED** (`60/60` subtests, `0` failed) | All 14 test suites pass: `aiEvaluation`, `spaceWeather`, `apiIntegration`, `packageIntegrity`, `scientificEngine`, `historyStore`, `ingestionResilience`, `logicDesignEngine`, `apiCatalog`, `auroraConditions`, `e2eIntegration`, `localLlmClient`, `modelRegistry`, `noaaSchemaContract`. |
| Production Frontend, Server & Package Build | `npm run build` (`vite build && npm run build:server && npm run build:package`) | **PASSED** (exit `0`) | `vite build`: 1,673 modules (`dist/`); `esbuild`: `dist-server/server.mjs` (`183.8 kB`); `buildPackageCli.ts`: `public/downloads/cloud-dynasty-space-weather-package.zip` (`100` files, `282,776` bytes). |
| Python FastAPI Syntax Parity | `python3 -m py_compile backend-fastapi/*.py` | **PASSED** (exit `0`) | Clean bytecode compilation across all FastAPI modules (`main.py`, `models.py`, `scientific_engine.py`, `swpc_donki_client.py`, `gemini_explainer.py`, `logic_design_engine.py`, `test_api.py`). |
| Live Telemetry & Imagery End-to-End | `GET /api/space-weather`, `GET /api/noaa-imagery/suvi-195`, `GET /api/aurora` | **VERIFIED LIVE** | NOAA SWPC Scales/Kp/RTSW/GOES X-ray/Proton/3-Day Forecast (`200 OK`), NASA DONKI CMEs (`200 OK`) + NOAA GOES 7-day flare supplement (reporting upstream NASA `/DONKI/FLR` `404`), NOAA SUVI PNG (`200 OK`), and Open-Meteo surface weather (`200 OK`). |
| Live AI Provider Cascade (`Gemini` & `Groq`) | `POST /api/explain` (`auto` & `openai-free`) | **VERIFIED LIVE** | Live authenticated responses returned `200 OK` from Google Gemini (`gemini-3.1-flash-lite`) and Groq Free LPU (`openai/gpt-oss-120b`), with automatic model failover and verified schema validation. |

---

## 2. Container-Unavailable Checks (Not Present in Sandbox Image)

| Check | Command | Status | Exact Environment Constraint |
|---|---|---|---|
| Container Build & Boot | `docker build -t cloud-dynasty-space-weather . && docker run ...` | **UNAVAILABLE IN CONTAINER** | `docker` binary and container daemon are not installed in this runtime container; configured in `.github/workflows/ci-cd.yml` for external CI execution. |
| Python FastAPI Runtime Suite | `cd backend-fastapi && pytest` | **UNAVAILABLE IN CONTAINER** | `pip`, `pytest`, `fastapi`, and `httpx` Python packages are absent in this Node container image; Python syntax passes via `python3 -m py_compile`. |
| Local Ollama LLM Daemon | `ollama pull qwen3:8b && POST /api/explain-local` | **UNAVAILABLE IN CONTAINER** | No local GPU/Ollama daemon running in container; local LLM HTTP protocol, timeout, reasoning-tag stripping, and grounding guards are verified via real HTTP mock-server tests (`localLlmClient.test.ts` & `e2eIntegration.test.ts`). |
