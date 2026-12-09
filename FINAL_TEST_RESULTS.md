# Cloud Dynasty — Final Test Results (`v2.0.1`)

**Execution Timestamp (UTC):** 2026-12-05T06:58:00Z  
**Workspace Environment:** Node `v22.23.5`, npm `10.9.9`, Bun `1.4.5`, Vite `8.4.1`, TypeScript `7.0.2`, Python `3.11.2` + `fastapi==0.115.6` + `pytest==8.3.4` (`uvicorn 0.32.1`)  
**Verification Standard:** Every command listed as `VERIFIED` was directly executed after code changes; unavailable host tools/keys are marked `BLOCKED`.

---

## 1. Execution Summary Ledger

| Check | Command | Exit Code | Outcome | Status |
|---|---|---|---|---|
| TypeScript Strict Check | `npm run lint` (`tsc --noEmit`) | `0` | Zero type errors across `src/`, `server/`, `server.ts`, `tests/` | **VERIFIED** |
| Node Automated Test Suite | `npm test` (`tsx --test tests/*.test.ts`) | `0` | **19 / 19** subtests passing (`0` fail) | **VERIFIED** |
| Production Client + Server + ZIP Build | `npm run build` | `0` | Vite `dist/`, esbuild `dist-server/server.mjs`, non-recursive ZIP | **VERIFIED** |
| Dependency Security Audit | `bun audit` | `0` | `0` vulnerabilities across `272` packages | **VERIFIED** |
| Python Bytecode Check | `python3 -m py_compile backend-fastapi/*.py` | `0` | All 7 FastAPI modules compile cleanly | **VERIFIED** |
| **Python FastAPI `pytest` Suite** | `/tmp/cd-pyvenv/bin/pytest -v backend-fastapi/test_api.py` | `0` | **5 / 5** FastAPI tests passing in `2.03s` | **VERIFIED** |
| **Live Uvicorn FastAPI HTTP Execution** | `/tmp/cd-pyvenv/bin/uvicorn main:app --port 8010` | `0` | `/api/health`, live SWPC 5/6 feeds (`OBSERVED`), `/api/explain`, `/docs` (`200`) | **VERIFIED** |
| Live Node Compiled Production Smoke Test | `NODE_ENV=production node dist-server/server.mjs` | `0` | `/api/health`, live SWPC feeds, SQLite WAL truncation (`0` bytes), `SIGTERM` exit `0` | **VERIFIED** |
| Live Authenticated Gemini / OpenAI-Free API Call | `POST /api/explain` with live remote key | — | Provider API keys unset in sandbox container | **BLOCKED** |
| Docker Multi-Stage Build | `docker build -t cloud-dynasty-space-weather .` | — | `docker` daemon absent in container | **BLOCKED** |

---

## 2. Newly Verified Sandbox FastAPI Execution (`5/5` Pytest + Live Uvicorn)

- `test_health_endpoint`: **PASSED**
- `test_fallback_provenance_and_analytics`: **PASSED** (Strict separation of `SAMPLE` vs `OBSERVED` rolling Kp)
- `test_scientific_engine_rolling_24h_kp`: **PASSED** (GOES X-ray `R5`, proton `S5`, rolling 24h UTC cutoff)
- `test_explain_endpoint_fallback_contract`: **PASSED**
- `test_fastapi_ai_auto_switching_cache_and_ssrf`: **PASSED** (Gemini `429` switch to `gemini-3.1-flash-lite`, `cacheHit: True`, `403` failover to Groq OpenAI-compatible provider, SSRF loopback/metadata blocking)
- **Live Uvicorn Probe (`127.0.0.1:8010`):** Served `GET /api/health` (`200`), `GET /docs` (`200`), `GET /api/space-weather?refresh=true` (`5/6` live `OBSERVED` NOAA SWPC feeds), and `POST /api/explain` (`25ms`, `verified-fallback` with complete `switchTrace`).
