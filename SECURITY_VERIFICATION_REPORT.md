# Cloud Dynasty — Security Verification Report (`v2.0.1`)

**Verification Date (UTC):** 2026-12-05  
**Scope:** Express production server, SQLite persistence layer, upstream ingestion, Gemini client isolation, React frontend, deliverable ZIP packager, and dependency tree (`bun.lock`).

---

## 1. Security Posture & Controls Matrix

| Domain | Control Verified | Evidence / File Location | Status |
|---|---|---|---|
| **Secret Isolation** | `GEMINI_API_KEY` and `NASA_API_KEY` stay exclusively in server `process.env`; never embedded in browser JS or ZIP archive | `vite.config.ts`, `server/geminiExplainer.ts`, `tests/packageIntegrity.test.ts` | **VERIFIED** |
| **JSON Body Limit & Error Handling** | Request body capped at `256kb`; malformed JSON returns `400` JSON without stack trace or HTML parser leakage; unexpected errors return generic `500` JSON | `server.ts` (`express.json({ limit: '256kb' })`, 4-arg error handler) | **VERIFIED** |
| **Production CORS & Preflight** | Production mode rejects disallowed `Origin` (`access-control-allow-origin` omitted) and returns `403` on disallowed `OPTIONS` preflight | `server.ts`, `tests/apiIntegration.test.ts` | **VERIFIED** |
| **Security Response Headers** | `X-Powered-By` disabled; `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`; `X-Frame-Options` omitted for sandbox iframe compatibility | `server.ts`, `tests/apiIntegration.test.ts` | **VERIFIED** |
| **Rate Limiting** | Sliding IP windows protect `/api/explain` (20 req/min) and `/api/package/*` (30 req/min) with `429` + `Retry-After` | `server.ts` | **VERIFIED** |
| **SQLite Query & Integrity Controls** | Parameterized prepared statements (`?` bindings) across all inserts/selects/deletes; schema `CHECK` constraints forbid non-observed provenance rows in history | `migrations/001_initial_schema.sql`, `server/historyStore.ts` | **VERIFIED** |
| **Outbound Feed & Link Sanitization** | Ingestion connects only to hardcoded HTTPS `services.swpc.noaa.gov` and `api.nasa.gov` endpoints (5.5s timeout); external `sourceUrl` links sanitized to strict `http:`/`https:` | `server/spaceWeatherService.ts`, `backend-fastapi/swpc_donki_client.py` | **VERIFIED** |
| **ZIP Archive Path Confinement** | `packageBuilder.ts` uses an explicit static `SOURCE_FILES_ALLOWLIST` with `resolved.startsWith(rootDir + path.sep)` check; no directory traversal or recursive `.zip`/`.env`/`.sqlite` inclusion | `server/packageBuilder.ts`, `tests/packageIntegrity.test.ts` | **VERIFIED** |
| **DOM & XSS Safety** | Strict TypeScript JSX text rendering; zero `dangerouslySetInnerHTML`, `eval`, or `innerHTML`; `<a rel="noopener noreferrer">` on external links | `src/components/*.tsx`, `src/App.tsx` | **VERIFIED** |
| **Supply Chain Audit** | Zero known advisories across all direct and transitive JavaScript packages | `bun audit` (`0` vulnerabilities / `272` packages) | **VERIFIED** |

---

## 2. Remediated Security Edge Cases (Final Closure)

1. **Eliminated HTML Parser Error Leakage (`POST /api/explain`):** Prior to closure, sending invalid JSON with `Content-Type: application/json` triggered Express's default HTML error handler, returning `text/html` containing the parser message. Added a dedicated JSON error-handling middleware in `server.ts` returning `400 {"error":"Malformed JSON request body."}` and sanitized `500` responses. Verified against `dist-server/server.mjs`.
2. **Hardened Disallowed `OPTIONS` Preflight in Production:** Added `isAllowed ? 204 : 403` preflight enforcement in `server.ts` so untrusted cross-origin preflights fail closed with `403`.
3. **Strict Scheme Validation on External Event URLs:** Added `sanitizeHttpUrl()` (`server/spaceWeatherService.ts`) and `_sanitize_http_url()` (`backend-fastapi/swpc_donki_client.py`) rejecting non-`http`/`https` schemes (such as `javascript:` or `data:`) in upstream NASA DONKI `link` fields before persistence or UI rendering.

---

## 3. Residual Risk Notes

- In containerized production behind a TLS-terminating reverse proxy, deploy with HTTPS and set explicit `ALLOWED_ORIGINS` so only trusted observatory origins can send browser XHRs.
- FastAPI Python package vulnerabilities (`pip-audit`) remain `BLOCKED` locally due to absent `pip` and must run inside CI (`pip install -r backend-fastapi/requirements.txt`).
