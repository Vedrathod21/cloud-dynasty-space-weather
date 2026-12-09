# Cloud Dynasty — Deployment Verification Report (`v2.0.1`)

**Verification Date (UTC):** 2026-12-05  
**Primary Deployment Target:** Compiled Node.js ESM (`npm start` -> `node dist-server/server.mjs`)  
**Parity Backend Target:** Python 3.11 FastAPI (`uvicorn main:app`)  
**Overall Deployment Readiness:** **`CONDITIONALLY READY`** *(Both Node production runtime + SQLite persistence AND Python FastAPI Uvicorn + Pytest execution are verified locally; only Docker daemon build and live external LLM API keys remain unverified in this container.)*

---

## 1. Deployment Artifacts & Startup Parity

| Artifact / Command | Expected Role | Verification Result | Status |
|---|---|---|---|
| `dist/` (`vite build`) | Prebuilt React 19 + Tailwind CSS v4 SPA assets | Built cleanly with zero Vite 8 config warnings | **VERIFIED** |
| `dist-server/server.mjs` (`npm run build:server`) | Compiled Express API + static file server | Tested live under `NODE_ENV=production` + `SIGTERM` exit `0` | **VERIFIED** |
| `backend-fastapi/` (`uvicorn main:app` + `pytest`) | Parity Python 3.11+ FastAPI runtime | `pytest` (`5/5` passed) & live `uvicorn` HTTP server verified in Python 3.11.2 sandbox | **VERIFIED** |
| `data/space_weather_history.sqlite` | Persistent Node 22 built-in SQLite WAL store | Verified `PRAGMA wal_checkpoint(TRUNCATE)` (`0` bytes residual WAL on `SIGTERM`) | **VERIFIED** |
| `public/downloads/` (`npm run build:package`) | Reproducible deliverable ZIP & manifest | Non-recursive `cloud-dynasty-space-weather-package.zip` & `-final.zip` emitted cleanly | **VERIFIED** |
| `Dockerfile` | Multi-stage `node:22-alpine` container build | Static inspection verified (`public/downloads` copy, non-root `node` user); runtime `docker build` blocked without daemon | **BLOCKED (Runtime)** |
