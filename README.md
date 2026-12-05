# Cloud Dynasty — Space Weather Intelligence (Complete Reproducible Project)

**Tagline:** Beyond Boundaries, Beyond Time.  
**Signature:** Built on Vision, United by Purpose, Defined by Infinity.

## Quick Start (Primary Node.js / TypeScript Full-Stack Runtime)
```bash
cp .env.example .env
# Optional: set GEMINI_API_KEY and NASA_API_KEY in .env
bun install --frozen-lockfile
npm run lint
npm test
npm run build
# Development server (Vite HMR + Express):
npm run dev
# Production server (compiled bundle):
NODE_ENV=production npm start
```
Open `http://localhost:3000`.

## Alternative Backend Parity Runtime (Python FastAPI)
```bash
cd backend-fastapi
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
pytest
uvicorn main:app --reload --port 8000
```

## Container Deployment
```bash
docker build -t cloud-dynasty-space-weather .
docker run -p 3000:3000 -e GEMINI_API_KEY=your_key cloud-dynasty-space-weather
```

## Repository Structure
- `src/` — Complete React 19 + TypeScript + Tailwind CSS v4 frontend observatory & Light Realm UI
- `server.ts` & `server/` — Express API server, NOAA SWPC & NASA DONKI ETL pipeline, Gemini explainer & ZIP packager
- `backend-fastapi/` — Functional Python FastAPI + Pydantic v2 + httpx implementation & pytest suite
- `tests/` — Executable automated tests (`npm test`) verifying telemetry, AI fallback schema, and ZIP integrity
- `docs/cloud-dynasty-architecture/` — Complete Cloud Dynasty Master Brand, SVG Design Assets, 12-Team RACI, OpenAPI & Masterplan
- `IMPLEMENTATION_TRACKER.md` — Persistent phase-by-phase implementation & verification status
