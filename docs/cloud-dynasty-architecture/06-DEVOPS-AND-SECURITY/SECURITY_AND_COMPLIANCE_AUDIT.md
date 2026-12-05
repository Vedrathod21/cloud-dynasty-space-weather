# SECURITY, PRIVACY & COMPLIANCE AUDIT (TEAM 10)

## Verified Safeguards
1. **Secret Isolation:** `GEMINI_API_KEY` and optional `NASA_API_KEY` exist solely in server `process.env` and are excluded from browser bundles and the deliverable ZIP archive.
2. **Allowlisted Outbound Requests:** Backend telemetry ingestion exclusively queries hardcoded `services.swpc.noaa.gov` and `api.nasa.gov` HTTPS endpoints with `AbortController` / `httpx` timeouts (5.5s).
3. **Path Confinement in ZIP Builder:** `server/packageBuilder.ts` reads strictly from an explicit allowlist of workspace paths and verifies `resolved.startsWith(rootDir + path.sep)`.
4. **Input Validation & Safe Rendering:** `POST /api/explain` clamps question length and enforces strict enum validation; React JSX text binding is used without `dangerouslySetInnerHTML`.
