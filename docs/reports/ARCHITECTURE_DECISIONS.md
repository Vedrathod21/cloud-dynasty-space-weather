# CLOUD DYNASTY — ARCHITECTURE DECISIONS LOG (ADR)

**Project:** Cloud Dynasty Space Weather Intelligence Observatory  
**Coordinator:** Team 12 (Product Management & System Architecture)

---

## ADR-001 — Dual-Backend Architecture (Primary Express/TS + FastAPI Parity)
- **Decision:** Keep Express + TypeScript (`server.ts` compiled to `dist-server/server.mjs`) as the primary single-port full-stack runtime serving the Vite/React SPA and `/api/*` endpoints on port `3000`, while maintaining `backend-fastapi/` as a functional, parity-aligned Python microservice (`scientific_engine.py`, `swpc_donki_client.py`, `gemini_explainer.py`, `models.py`).
- **Rationale:** Node 22 native execution requires compiled ESM output (`node dist-server/server.mjs`) rather than running TypeScript directly with Node, while external teams evaluating Python telemetry pipelines need parity-verified Python SWPC/DONKI logic rather than stub files.

## ADR-002 — Persistence via Node 22 Built-in SQLite (`node:sqlite`)
- **Decision:** Use Node.js 22 native `DatabaseSync` (`node:sqlite`) with WAL mode and SQL migrations (`migrations/001_initial_schema.sql`) for persistent historical telemetry (`solar_wind_history`, `kp_history`, `goes_xray_history`, `goes_proton_history`, `solar_events_history`, `ingestion_runs`).
- **Rationale:** Zero native C++ build toolchain failures (`better-sqlite3` node-gyp risk), zero external database provisioning blockers, strict SQL `CHECK` constraints prohibiting persistence of `SAMPLE` or `SIMULATED` data, and automatic `HISTORY_RETENTION_DAYS` (`90d` default) / `365d` retention pruning.

## ADR-003 — Authoritative Lockfile & Zero-`tsx` Production Container
- **Decision:** Use `bun.lock` (`bun install --frozen-lockfile`) as the deterministic lockfile and compile `server.ts` with `esbuild` into `dist-server/server.mjs` plus prebuilt `public/downloads/cloud-dynasty-space-weather-package.zip` during `npm run build` for unified `"start": "node dist-server/server.mjs"` execution under `USER node`.
- **Rationale:** Unifies `package.json` `start` and `Dockerfile` `CMD`, eliminates `tsx`, `src/`, `tests/`, and devDependencies from the runner image, and ensures `/api/package/download` works cleanly without raw source trees in production containers.

## ADR-004 — Strict Epistemic Provenance Boundary
- **Decision:** Enforce mandatory `ProvenanceTag` (`OBSERVED`, `FORECAST`, `DERIVED`, `SIMULATED`, `SAMPLE`, `STALE`, `UNAVAILABLE`) and per-dataset `sourceUrl` metadata across TypeScript, SQLite schemas, FastAPI Pydantic models, Gemini prompting, and UI tables.
- **Rationale:** Scientific trustworthiness requires zero silent fallbacks; reference/sample telemetry is never labeled `Observed` and is never persisted to observation history or rolled into 24-hour Kp maxima.

## ADR-005 — Configurable Gemini Model Allowlist & Deterministic Fallback
- **Decision:** Default `GEMINI_MODEL` to `gemini-4-hydrogen` (configurable via `process.env.GEMINI_MODEL` across active `@google/genai` model aliases while blocking deprecated `1.0`/`1.5`/`2.0`/`gemini-pro` IDs) with a 12-second timeout, 2-attempt retry, strict JSON validation (`validateAiPayload`), and verified fallback mode when `GEMINI_API_KEY` is absent or upstream calls fail.
- **Rationale:** Guarantees graceful degradation without crashing explanations or emitting unverified free-form hallucinations.
