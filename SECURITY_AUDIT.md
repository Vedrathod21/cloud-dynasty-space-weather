# CLOUD DYNASTY — SECURITY AUDIT & HARDENING REPORT (TEAM 10)

## 1. Secret Management & Key Isolation
- `GEMINI_API_KEY` and `NASA_API_KEY` are read solely inside server modules (`server/geminiExplainer.ts`, `server/spaceWeatherService.ts`, `backend-fastapi/`) and never exposed via `VITE_*` client environment variables or written into files/logs.
- Automated secret-hygiene assertion in `tests/packageIntegrity.test.ts` scans every packaged file inside `cloud-dynasty-space-weather-package.zip` for API key patterns (`/AIza[0-9A-Za-z_-]{20,}/`).

## 2. Transport, Headers, Container Hygiene & CORS Hardening (`server.ts`, `Dockerfile`)
- Disabled `X-Powered-By` header (`app.disable('x-powered-by')`).
- Applied baseline security headers: `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin`.
- Intentionally omitted `X-Frame-Options` so AI Studio sandbox iframe embedding functions properly.
- Enforced origin allowlisting (`ALLOWED_ORIGINS`, `APP_URL`) on CORS headers when `NODE_ENV === 'production'` (verified via `tests/apiIntegration.test.ts` against compiled `dist-server/server.mjs`).
- Hardened Docker `runner` image runs under non-root `USER node`, installs production dependencies only (`npm install --omit=dev`), and excludes raw TypeScript source (`src/`, `server/*.ts`, `tests/`), `.github/`, and Python files from runtime attack surface.

## 3. Input Validation, Model Guardrails, Rate Limiting & Path Confinement
- JSON body size capped at `256kb` (`express.json({ limit: '256kb' })`).
- `POST /api/explain` rate-limited (`20 req / 60s` per IP); `GET /api/space-weather?refresh=true` rate-limited (`12 req / 60s` per IP).
- Question strings clamped to `400` chars; `eventId` clamped to `140` chars; `audienceLevel` restricted to literal enum (`beginner | intermediate | advanced`).
- `resolveConfiguredGeminiModel()` explicitly rejects deprecated model families (`gemini-1.0-*`, `gemini-1.5-*`, `gemini-2.0-*`, `gemini-pro`) and restricts model selection to active allowlisted IDs.
- Outbound fetches restricted to hardcoded NASA (`api.nasa.gov`) and NOAA SWPC (`services.swpc.noaa.gov`) URLs with 5.5s abort timeouts and no retry amplification on `HTTP 429`.
- `server/packageBuilder.ts` reads strictly from `SOURCE_FILES_ALLOWLIST` and enforces `resolved.startsWith(rootDir + path.sep)` to prevent directory traversal.
- SQLite persistence uses parameterized prepared statements exclusively (`node:sqlite`), skipping invalid timestamps cleanly and rejecting `SAMPLE`/`SIMULATED` rows via both app logic and SQL `CHECK` constraints.

## 4. Dependency Vulnerability & Residual Risks
- `bun audit v1.4.5`: `0` known vulnerabilities across `272` packages (`2026-12-05`).
- In-memory IP rate-limit buckets are per-process; horizontal multi-replica deployments should terminate rate limiting at an API gateway or Redis store.
