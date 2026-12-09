# Cloud Dynasty — Space Weather Intelligence

An educational space-weather observatory synthesizing live **NOAA SWPC** and **NASA DONKI** telemetry, local **Open-Meteo** sky conditions, and responsible **Google Gemini** scientific briefings. Every card in the interface is explicitly labeled **Observed**, **Official forecast**, or **Our explanation**.

---

## Live-Demo Status

| Surface | Status | Details |
|---|---|---|
| **Web Observatory (React + Express)** | Verified locally on port `3000` | Live NOAA SWPC (`scales`, `kp`, `rtsw_wind_1m`, `GOES X-ray/proton`, `SUVI`/`Ovation` imagery), NASA DONKI, and Open-Meteo integration active. |
| **AI Scientific Briefing (`/api/explain`)** | Grounded + Verified Fallback | Uses server-side `GEMINI_SECRET_KEY` (or `GEMINI_API_KEY`) via `@google/genai` with automatic free-model failover and deterministic scientific fallback when no API key is configured. |
| **Cloud Run Deployment** | Ready (`Dockerfile` + `cloudbuild.yaml`) | Multi-stage Node 22 container verified via compiled `dist-server/server.mjs` bundle tests; Cloud Build + Cloud Run deployment config included under `cloudbuild.yaml` and `deploy/cloud-run-service.yaml`. |
| **GitHub Actions CI** | Configured (`.github/workflows/ci.yml`) | Runs TypeScript check, automated test coverage (`npm run test:coverage`), and production build on pushes and PRs. |

---

## System Architecture

```mermaid
flowchart LR
  User["Browser SPA (React 19 + Tailwind v4)"] -->|"/api/space-weather\n/api/aurora\n/api/noaa-imagery/*"| Express["Express API Server (server.ts)\nHelmet CSP · Proxy-Aware Rate Limit · CORS"]
  User -->|"/api/explain"| Express
  Express -->|"6 HTTPS Feeds (5.5s timeout)"| Upstream["NOAA SWPC · GOES-18 · NASA DONKI · Open-Meteo"]
  Express -->|"Prepared SQLite WAL"| DB[("node:sqlite\nhistoryStore.ts")]
  Express -->|"Server-Side Key\nRefusal Guard"| Gemini["@google/genai + Verified Fallback\n(geminiExplainer.ts)"]
  CloudRun["Google Cloud Run / Docker (Port 3000)"] -.-> Express
```

See also the vector diagram at [`docs/cloud-dynasty-architecture/01-DESIGN-ASSETS/svg/system-architecture-diagram.svg`](docs/cloud-dynasty-architecture/01-DESIGN-ASSETS/svg/system-architecture-diagram.svg) and Sun–Earth coupling schematic at [`docs/cloud-dynasty-architecture/01-DESIGN-ASSETS/svg/sun-earth-magnetosphere-diagram.svg`](docs/cloud-dynasty-architecture/01-DESIGN-ASSETS/svg/sun-earth-magnetosphere-diagram.svg).

---

## Student-Facing Experience Overview

1. **First-Screen Answer (`#entrance`)**: Immediately answers **What happened** (*Observed*), **How strong it is** (*Official forecast* + NOAA R/S/G scales), and **What it could affect** (*Our explanation*) alongside an interactive Sun–Earth Coupling Explorer.
2. **Live Sky & Solar Imagery (`#sky-weather`, `#solar-imagery`)**: Local cloud cover + auroral oval reach for preset cities or custom coordinates, plus GOES SUVI solar corona and Ovation auroral maps.
3. **Heliospheric Telemetry & Event Log (`#telemetry`, `#events`)**: Keyboard-accessible SVG charts (with expandable screen-reader data tables) and filterable solar flare / CME / NOAA bulletin records.
4. **Responsible AI Briefing (`#briefing`)**: Explains observed telemetry in Beginner, Intermediate, or Advanced depth and explicitly declines personal device outage predictions (e.g., `"Will my GPS fail tonight?"`), pointing instead to official NOAA SWPC Alerts.
5. **Light Realm Learning Studio (`#light-realm`)**: Contrast-checked classroom transit simulator, What-If scale sandbox, spacecraft logic lab, verified glossary, and mastery quiz.

---

## Local Setup & Commands

```bash
cp .env.example .env
# Optional: add GEMINI_SECRET_KEY and NASA_API_KEY to .env (safe fallback works without keys)

npm install --legacy-peer-deps
npm run lint
npm run test:coverage
npm run build

# Development server (port 3000):
npm run dev

# Production compiled server:
NODE_ENV=production npm start
```

Open `http://localhost:3000`.

---

## Google Cloud Run Deployment

Uses the multi-stage `Dockerfile` alongside `cloudbuild.yaml` and `deploy/cloud-run-service.yaml` (listening on port `3000` with `/api/health` readiness probes):

```bash
# Build and deploy via Cloud Build + Cloud Run
gcloud builds submit --config cloudbuild.yaml \
  --substitutions=_REGION=us-central1,_SERVICE=cloud-dynasty-space-weather,_AR_REPO=cloud-dynasty
```

Or deploy directly from source:

```bash
gcloud run deploy cloud-dynasty-space-weather \
  --source . \
  --region us-central1 \
  --port 3000 \
  --allow-unauthenticated \
  --set-env-vars NODE_ENV=production \
  --set-secrets GEMINI_SECRET_KEY=GEMINI_SECRET_KEY:latest
```

---

## Documentation Index

- **Security & Dependency Audit:** [`docs/SECURITY.md`](docs/SECURITY.md)
- **Engineering & Validation Reports:** [`docs/reports/`](docs/reports/)
- **OpenAPI Specification & Brand Assets:** [`docs/cloud-dynasty-architecture/`](docs/cloud-dynasty-architecture/)
- **FastAPI Parity Backend:** [`backend-fastapi/`](backend-fastapi/)
