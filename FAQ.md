# 🧑‍🔬 Frequently Asked Questions (FAQ) — Cloud Dynasty Space Weather Intelligence

---

## General Questions

### What is Cloud Dynasty — Space Weather Intelligence?
**Cloud Dynasty — Space Weather Intelligence** is a full-stack space-weather observatory, simulation, and educational platform. It ingests live solar and geomagnetic telemetry from **NOAA SWPC** and **NASA CCMC DONKI**, classifies official **R (Radio Blackout)**, **S (Solar Radiation Storm)**, and **G (Geomagnetic Storm)** scales, and delivers grounded scientific explanations alongside interactive learning tools.

### Why was this project created?
It was created to bridge the gap between raw, fragmented heliophysics data feeds and clear, scientifically honest insights. Instead of opaque dashboards or ungrounded AI text, Cloud Dynasty preserves source provenance (`OBSERVED`, `FORECAST`, `STALE`, `SAMPLE`, `UNAVAILABLE`), explains *why* events happen, and makes space weather accessible to learners, developers, and engineers alike.

### Who can use this project?
- **Students & Educators:** Using the `beginner` explanation mode, interactive Sun-Earth explorer, Light Realm glossary, and quiz.
- **Aurora Watchers & Enthusiasts:** Checking live Kp trends, NOAA aurora imagery, and Open-Meteo local cloud/visibility conditions.
- **Developers & Engineers:** Studying full-stack TypeScript/React architecture, Node 22 SQLite persistence, Python FastAPI parity, formal digital logic (`hardware/space_weather_alert_fsm.v`), and responsible AI guardrails.

---

## Installation Questions

### How do I install this project?
1. Clone the repository:
   ```bash
   git clone https://github.com/Vedrathod21/cloud-dynasty-space-weather.git
   cd cloud-dynasty-space-weather
   ```
2. Copy the environment template:
   ```bash
   cp .env.example .env
   ```
3. Install dependencies and run tests:
   ```bash
   npm install
   npm run lint
   npm test
   ```
4. Start the development server on `http://localhost:3000`:
   ```bash
   npm run dev
   ```

### What are the requirements?
- **Node.js 22+** (required for built-in `node:sqlite`) and **npm**
- Internet access for live NOAA SWPC, NASA DONKI, and Open-Meteo feeds *(optional — degrades safely to cached/fallback data if offline)*
- *(Optional)* `GEMINI_API_KEY`, `NASA_API_KEY`, or OpenAI-compatible / local LLM settings in `.env`
- *(Optional)* Python 3.11+ if running `backend-fastapi/`, or Docker if deploying via `Dockerfile`

---

## Technical Questions

### Which technologies are used?
- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide React, Motion
- **Backend (Primary):** Node.js 22, Express 4, `node:sqlite` (WAL mode), `jszip`, `tsx`, `esbuild`
- **Backend (Parity):** Python FastAPI, Pydantic v2, `httpx`, `pytest` (`backend-fastapi/`)
- **AI & Logic:** `@google/genai`, SSRF-guarded local open-weight LLM client (`server/localLlmClient.ts`), deterministic NOAA classifiers (`server/scientificEngine.ts`), and formal FSM/TMR logic (`server/logicDesignEngine.ts`, `hardware/space_weather_alert_fsm.v`)

### Can I modify the source code?
Yes. The codebase is modularly organized across `src/` (UI), `server/` (ETL, scientific logic, AI router, SQLite store, ZIP packager), `backend-fastapi/`, `hardware/`, and `tests/`. After making edits, run `npm run lint` and `npm test` to verify type safety and all 60 automated checks.

### Does it support APIs?
Yes. The Express server exposes documented REST endpoints under `/api/*` (see `docs/cloud-dynasty-architecture/04-DATA-AND-BACKEND/openapi-spec.yaml`), including:
- `GET /api/health` — Service health & runtime status
- `GET /api/space-weather` — Normalized 6-feed telemetry, scales, rolling 24h Kp & dataset health
- `GET /api/history` — Persisted SQLite historical observations
- `POST /api/explain` — Grounded Gemini / OpenAI-compatible / verified-fallback scientific briefing
- `POST /api/explain-local` — Optional SSRF-guarded local LLM briefing
- `GET /api/logic/evaluate` — Formal Boolean gate, FSM & TMR logic evaluation
- `GET /api/aurora` — Kp boundary + Open-Meteo cloud cover evaluation
- `GET /api/models` & `GET /api/api-catalog` — Open-weight model registry & external API catalog
- `GET /api/package/manifest` & `GET /api/package/download` — Deliverable ZIP archive & manifest

---

## Contribution Questions

### How can I contribute?
1. Fork the repository and create a feature or fix branch.
2. Follow the guidelines in [CONTRIBUTING.md](./CONTRIBUTING.md).
3. Run `npm run lint` and `npm test` to ensure all checks pass.
4. Submit a clear Pull Request describing your changes.

### How can I report bugs?
Open a GitHub Issue using [.github/ISSUE_TEMPLATE/bug_report.md](./.github/ISSUE_TEMPLATE/bug_report.md) and include clear reproduction steps, expected vs. actual behavior, environment details, and any relevant logs or screenshots.

---

## Support

- **Documentation:** Check [README.md](./README.md), [DEPLOYMENT_GUIDE.md](./DEPLOYMENT_GUIDE.md), and `docs/cloud-dynasty-architecture/`
- **Issues & Feedback:** Use GitHub Issues via [.github/ISSUE_TEMPLATE/bug_report.md](./.github/ISSUE_TEMPLATE/bug_report.md)
- **Author & Contact:** See [AUTHOR/ABOUT.md](./AUTHOR/ABOUT.md) or reach out via `vedrathod2003@gmail.com`
