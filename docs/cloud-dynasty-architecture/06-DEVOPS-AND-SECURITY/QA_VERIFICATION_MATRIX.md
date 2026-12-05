# EVIDENCE-BASED QA & VERIFICATION REPORT (TEAM 09)

## Verification Methodology
This matrix strictly separates checks executed in the build workspace from external runtime checks requiring Docker or Python virtual environments.

| Check ID | Scope | Reproduction Command | Verification Scope |
|---|---|---|---|
| QA-01 | ETL Normalization, Analytics & AI Impact Schema | `npm test` (`tests/spaceWeather.test.ts`) | Executed locally with Node/tsx test runner |
| QA-02 | Complete Reproducible ZIP & Secret Hygiene | `npm test` (`tests/packageIntegrity.test.ts`) | Executed locally; verifies all source, tests, FastAPI & docs exist inside ZIP |
| QA-03 | TypeScript Strict Typecheck | `npm run lint` (`tsc --noEmit`) | Executed locally across frontend, server, and tests |
| QA-04 | Production Frontend Bundle | `npm run build` (`vite build`) | Executed locally; compiles React + Tailwind v4 into `dist/` |
| QA-05 | FastAPI Python Unit Tests | `cd backend-fastapi && pytest` | Runnable externally in Python 3.11+ environment (not executed where Python/FastAPI venv is absent) |
| QA-06 | Container Build | `docker build -t cloud-dynasty-space-weather .` | Runnable externally on a host with Docker daemon running |
