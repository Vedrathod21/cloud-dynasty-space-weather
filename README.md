# 🚀 Cloud Dynasty — Space Weather Intelligence

> **Beyond Boundaries, Beyond Time.**  
> *Built on Vision, United by Purpose, Defined by Infinity.*

---

## 📌 What is this project?

**Cloud Dynasty — Space Weather Intelligence** is an architectural full-stack space-weather observatory and educational intelligence platform. It helps developers, educators, and space-weather enthusiasts monitor live **NASA DONKI** and **NOAA SWPC** solar telemetry, understand **R / S / G** space weather scales with grounded AI briefings, explore interactive Sun-to-Earth simulations, and inspect verified historical observations and engineering deliverables in one unified application.

---

## 🎯 Problem Statement

Many users, students, and developers face challenges such as:

- **Fragmented raw feeds:** Solar wind, Kp geomagnetic index, GOES X-ray/proton flux, and CME/flare catalogs are split across technical NASA and NOAA endpoints with inconsistent schemas and sentinel values.
- **Unverified or exaggerated AI summaries:** Generic LLM outputs often hallucinate storm magnitudes, Kp numbers, or localized blackout predictions without citing provenance.
- **Lack of educational context:** Raw scientific telemetry (`W/m²`, `pfu`, `nT`, `km/s`) is difficult for beginners to connect to real-world HF radio, GNSS/GPS, satellite, and power-grid impacts.
- **Missing provenance & auditability:** Many dashboards blur observed measurements, forecasts, and fallback/sample states.

---

## ✨ Features

- **Live 6-Feed Space Weather ETL:** Normalizes NOAA SWPC (RTSW solar wind & IMF, Planetary Kp observed + 3-day forecast, GOES X-ray & proton flux, NOAA alerts/imagery) and NASA CCMC DONKI (flares, CMEs, geomagnetic storms) with strict `OBSERVED`, `FORECAST`, `STALE`, `SAMPLE`, and `UNAVAILABLE` provenance tags.
- **Deterministic Scientific & Digital Logic Engines:** Pure NOAA R0–R5, S0–S5, and G0–G5 scale classifiers, rolling 24-hour UTC Kp calculation, plus Team 13 formal Boolean alert gates, 5-state FSM, TMR majority voter, and synthesizable Verilog RTL (`hardware/space_weather_alert_fsm.v`).
- **Responsible Grounded AI Explainer:** Server-side `@google/genai` multi-model cascade (with optional OpenAI-compatible & SSRF-guarded local open-weight LLM support) and a deterministic NASA/NOAA verified fallback that never fabricates telemetry.
- **Interactive Observatory & Light Realm Education:** 5-node Sun-to-Earth explorer, SVG telemetry charts, live GOES SUVI & aurora imagery proxy, Open-Meteo local aurora sky visibility checker, Eternal Ivory contrast classroom simulator, glossary, and quiz.
- **SQLite Historical Persistence & Reproducible ZIP Deliverables:** Node.js 22 built-in `node:sqlite` WAL storage with retention pruning (`migrations/001_initial_schema.sql`) and automated ZIP packaging (`server/packageBuilder.ts`).
- **Dual Backend Parity & Automated Testing:** Primary Node.js/TypeScript Express server alongside a Python FastAPI parity service (`backend-fastapi/`), backed by 60 automated tests.

---

## 🛠️ Tech Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide React, Motion
- **Primary Backend:** Node.js 22, Express 4, `tsx`, `esbuild`, `jszip`, `dotenv`
- **Database:** Node.js 22 built-in `node:sqlite` (WAL mode)
- **AI Integration:** `@google/genai` (server-side Gemini cascade), OpenAI-compatible providers, SSRF-guarded local LLM client
- **External Data Sources:** NOAA SWPC, NOAA GOES, NASA CCMC DONKI, Open-Meteo
- **Parity Runtime & Hardware:** Python FastAPI + Pydantic v2 + `httpx` (`backend-fastapi/`), Verilog-2001 RTL (`hardware/`)
- **Testing & Quality:** `node --test` via `tsx --test`, TypeScript (`tsc --noEmit`), `pytest` (FastAPI parity)

---

## 📥 Installation

### Prerequisites
- **Node.js 22+** and **npm**
- *(Optional)* Python 3.11+ (if running the `backend-fastapi/` parity service) or Docker

### 1. Clone the repository & configure environment
```bash
git clone https://github.com/Vedrathod21/cloud-dynasty-space-weather.git
cd cloud-dynasty-space-weather
cp .env.example .env
```
Add any optional API keys in `.env` (for example `GEMINI_API_KEY` and `NASA_API_KEY`; the app runs with `DEMO_KEY` and verified fallback explanations even without paid keys).

### 2. Install dependencies & verify
```bash
npm install
npm run lint
npm test
```

### 3. Build & run
```bash
# Development server (Express + Vite middleware on http://0.0.0.0:3000)
npm run dev

# Production build & compiled Node server
npm run build
NODE_ENV=production npm start
```

### Alternative: Python FastAPI Parity & Docker
```bash
# FastAPI parity service
cd backend-fastapi
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
pytest
uvicorn main:app --reload --port 8000

# Docker container
docker build -t cloud-dynasty-space-weather .
docker run -p 3000:3000 -e GEMINI_API_KEY=your_key cloud-dynasty-space-weather
```

---

## 🚀 How to Use

1. Open `http://localhost:3000` after starting `npm run dev` (or `npm start`).
2. **Inspect Live Telemetry & Scales:** Review the real-time NOAA `R`, `S`, and `G` status, rolling 24h Kp index, and per-dataset health/provenance indicators.
3. **Explore Sun-to-Earth Physics:** Interact with the 5-node propagation explorer, observatory time-series charts, live solar/auroral imagery, and event timeline.
4. **Generate Grounded Briefings:** Select an event or enter a question in the AI Explainer Studio (`beginner`, `intermediate`, or `advanced` level) to inspect mechanism, observed-vs-forecast distinctions, and 4-domain technology impacts.
5. **Check Local Aurora Viewing & Learn:** Enter coordinates in the Live Sky Weather panel or switch to the Light Realm Educational Studio for the glossary and quiz.
6. **Inspect Deliverables & APIs:** Query REST routes such as `/api/health`, `/api/space-weather`, `/api/history`, `/api/logic/evaluate`, `/api/aurora`, `/api/models`, and `/api/package/manifest`.

---

## 🏗️ Project Architecture

The project follows a modular architecture:

- **Input Layer:**  
  Ingests live space-weather feeds from NOAA SWPC, GOES satellites, and NASA DONKI (`server/spaceWeatherService.ts`), surface cloud cover from Open-Meteo (`server/auroraConditions.ts`), and validated user/API requests (`POST /api/explain`, `GET /api/aurora`, `GET /api/history`) with rate limiting and input sanitization (`server.ts`).

- **Processing Layer:**  
  Normalizes UTC timestamps, filters missing-value sentinels (`-9999`), enforces 5-minute TTL + stale-while-revalidate caching and request coalescing, persists observed records into SQLite WAL tables (`server/historyStore.ts`, `migrations/001_initial_schema.sql`), and packages project artifacts (`server/packageBuilder.ts`).

- **Logic Layer:**  
  Executes deterministic NOAA R/S/G scale classification and rolling 24h UTC Kp computations (`server/scientificEngine.ts`), evaluates formal Boolean alert gates, a 5-state FSM, and a TMR majority voter (`server/logicDesignEngine.ts`), and orchestrates grounded AI briefings with schema validation and knowledge-base fallback (`server/geminiExplainer.ts`, `server/localLlmClient.ts`).

- **Output Layer:**  
  Serves structured JSON REST APIs (`/api/*`), binary imagery/ZIP downloads, and the React 19 + Tailwind CSS v4 Observatory UI (`src/App.tsx`, `src/components/*`) featuring interactive charts, educational simulations, and provenance-labeled briefings.

---

## 💡 Why use this project?

- **Scientific Honesty by Design:** Every metric and timeline event retains its original UTC timestamp, source attribution, and provenance state.
- **Zero-Key Resilience:** Works out-of-the-box with NASA/NOAA public feeds and verified deterministic scientific fallbacks when LLM API keys are absent.
- **End-to-End Engineering Reference:** Combines full-stack TypeScript/React, SQLite migrations, Python FastAPI parity, Verilog RTL, OpenAPI specs, and 60 automated tests.
- **Beginner-Friendly & Research-Ready:** Serves both classroom learners (Light Realm glossary & quiz) and engineers inspecting ETL resilience, formal logic truth tables, and AI guardrails.

---

## ❓ Frequently Asked Questions (FAQ)

### What is this project?
Cloud Dynasty — Space Weather Intelligence is a full-stack space-weather monitoring, simulation, and educational platform built around live NASA DONKI and NOAA SWPC telemetry, deterministic scientific rules, and grounded AI explanations.

### Is this project free?
Yes. The codebase is open for exploration and learning, and it integrates public NASA/NOAA open-science feeds along with free-tier Gemini / OpenAI-compatible / local open-weight LLM options and a zero-cost verified fallback engine.

### How can I install it?
Clone the repository, copy `.env.example` to `.env`, run `npm install`, and start the server with `npm run dev` (see the [Installation](#-installation) section above and [FAQ.md](./FAQ.md)).

### Can developers contribute?
Yes! Contributions, bug reports, scientific clarifications, and documentation improvements are welcome. Please read [CONTRIBUTING.md](./CONTRIBUTING.md) before opening a Pull Request.

### Is it suitable for beginners?
Yes. In addition to advanced engineering modules, the platform includes a `beginner` explanation mode, an interactive Sun-to-Earth explorer, and a Light Realm educational glossary and quiz.

For more answers, see [FAQ.md](./FAQ.md).

---

## 🤝 Contributing

Contributions are warmly welcomed! Please review [CONTRIBUTING.md](./CONTRIBUTING.md) for branch workflow, coding conventions, lint/test checks (`npm run lint` and `npm test`), and documentation guidelines.

---

## 🐛 Issues and Feedback

Found a bug, unexpected behavior, or documentation gap? Please open a GitHub Issue using our structured template at [.github/ISSUE_TEMPLATE/bug_report.md](./.github/ISSUE_TEMPLATE/bug_report.md) with reproduction steps, environment details, and logs.

---

## 📄 License

No standalone `LICENSE` file is currently bundled in this repository. All external space-weather telemetry and imagery are sourced from public NASA CCMC DONKI and NOAA SWPC open-science endpoints with attribution preserved.

---

## ⭐ Support

- Read the full FAQ in [FAQ.md](./FAQ.md)
- Meet the author in [AUTHOR/ABOUT.md](./AUTHOR/ABOUT.md)
- Star the repository on GitHub (`Vedrathod21/cloud-dynasty-space-weather`) if you find it helpful!

---

## 🏷️ Relevant GitHub Profile & Repository Keywords

`space-weather` · `nasa-donki` · `noaa-swpc` · `heliophysics` · `gemini-ai` · `generative-ai` · `agentic-ai` · `llm-systems` · `responsible-ai` · `typescript` · `react-19` · `nodejs` · `express` · `sqlite` · `fastapi` · `tailwindcss` · `verilog-rtl` · `open-source` · `scientific-computing` · `developer-tools`
