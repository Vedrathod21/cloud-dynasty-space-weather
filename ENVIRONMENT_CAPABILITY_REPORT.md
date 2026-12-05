# ENVIRONMENT CAPABILITY REPORT

**Verification Timestamp (UTC):** `2026-12-05T06:31:12Z`  
**Workspace Root:** `/app/applet`

Every tool and external service below was checked directly in this container before modifying code.

| Capability | Status | Verification Method | Actual Observed Result | Workaround / Impact |
|---|---|---|---|---|
| ZIP Extraction & Inspection | **Available** | `which unzip` + Node `jszip` load of `public/downloads/cloud-dynasty-space-weather-package.zip` | `/usr/bin/unzip` present; `jszip` loaded archive (`165,348 bytes`, `90` entries); restored deleted `src/data/brandAssets.ts` & `src/data/educationalContent.ts` | None needed |
| Persistent Workspace Editing | **Available** | File read/write tools & `mkdir -p backups && cp ...` | Backup saved at `backups/initial-uploaded-package.zip` | None needed |
| Terminal Execution | **Available** | Bash shell execution in `/app/applet` | Exit code `0` for `node`, `npm`, `bun`, `python3` | None needed |
| Node.js & npm | **Available** | `node -v && npm -v` | `v22.23.5` and `npm 10.9.9` (`node --experimental-strip-types` present; direct `node server.ts` fails `ERR_MODULE_NOT_FOUND` on `.js` imports) | Compile `server.ts` -> `dist-server/server.mjs` with `esbuild` and set `"start": "node dist-server/server.mjs"` |
| Bun | **Available** | `bun -v` | `1.4.5` (`bun.lock` & `bun audit` operational) | None needed |
| Python & pip | **Partial (No pip / packages)** | `python3 --version && python3 -m pip --version` | `Python 3.11.2`, built-in `sqlite3 3.40.1` available; `/usr/bin/python3: No module named pip` | `py_compile` runs cleanly; `pytest`, `fastapi`, `httpx` cannot be installed or run inside this container (explicitly marked `BLOCKED`) |
| Docker | **Unavailable** | `which docker` | `docker: not found` | Audited and fixed `Dockerfile` & `.github/workflows/ci-cd.yml` cleanly; `docker build`/`docker run` execution documented as `BLOCKED` for external host |
| Internet Access (NOAA & NASA) | **Available (NASA rate-limited)** | Live Node `fetch()` & `curl` | `services.swpc.noaa.gov` feeds return HTTP `200`; `api.nasa.gov` returns HTTP `429 OVER_RATE_LIMIT` for `DEMO_KEY` | NASA `DEMO_KEY` handles `429` cleanly with non-amplifying fallback labeled `SAMPLE`; operators set `NASA_API_KEY` |
| GitHub Actions Config Editing | **Available** | Workspace file `.github/workflows/ci-cd.yml` | Updated CI/CD pipeline with Docker build/smoke job and artifact retention | Executed on GitHub Actions runners on push |
| Gemini API Access | **Unavailable (Key Unset)** | Non-secret env check (`[ -n "$GEMINI_API_KEY" ]`) | `GEMINI_API_KEY` not configured in environment (`NO`) | Live API model call not executed (`NOT VERIFIED LIVE`); deterministic `verified-fallback` tested end-to-end |
| SQLite Database Engine | **Available** | Node `node:sqlite` (`DatabaseSync`) & Python `sqlite3 3.40.1` | On-disk WAL mode, schema migrations, and `:memory:` testing all work natively | CLI `sqlite3` binary absent; inspect DB via Node `node:sqlite` or Python `sqlite3` module |
| Final ZIP Creation & Export | **Available** | `jszip` packager (`server/packageBuilder.ts` & `server/buildPackageCli.ts`) | Generates downloadable archive at `public/downloads/cloud-dynasty-space-weather-package.zip` & `/api/package/download` | None needed |
