# Cloud Dynasty — Remaining Blockers (`v2.0.1`)

**Current Release Classification:** **`CONDITIONALLY READY`**  
Node.js/TypeScript compilation, automated tests (`19/19`), live `dist-server/server.mjs` HTTP + SQLite WAL checks, **Python FastAPI `pytest` (`5/5`) + live `uvicorn` HTTP server execution**, and `bun audit` (`0` vulnerabilities) are ALL **VERIFIED**. Two external runtime items remain blocked solely by container constraints:

---

## 1. Environment-Blocked Verifications

| Blocker ID | Blocked Check | Observed Environment Cause | Risk / Impact | Exact Command / Action to Clear Externally |
|---|---|---|---|---|
| **BLK-01** | Live authenticated Gemini / OpenAI-free token generation (`mode: "gemini"` / `"openai-free"`) | `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `CEREBRAS_API_KEY`, `GITHUB_MODELS_TOKEN`, and `OPENAI_API_KEY` are unset in this container. | Auto-switching logic, TTL caching, cooldown circuit breaking, SSRF filtering, and `verified-fallback` mode are 100% tested locally across Node & FastAPI; live remote token generation awaits a runtime API key. | Add `GEMINI_API_KEY` (and optionally `GROQ_API_KEY` / `OPENROUTER_API_KEY` / `CEREBRAS_API_KEY`) in `.env` or Settings -> Secrets and call `POST /api/explain`. |
| **BLK-02** | Multi-stage Docker image build & container run test | `docker` CLI / daemon is absent in this container (`NO_DOCKER`). | `Dockerfile` static structure and compiled `node dist-server/server.mjs` runtime behavior are verified; Alpine container layer caching awaits a Docker host. | `docker build -t cloud-dynasty-space-weather . && docker run --rm -p 3000:3000 -e GEMINI_API_KEY=... cloud-dynasty-space-weather` |

---

## 2. Cleared Since Initial Closure Report

- **Python FastAPI `pytest` & Live `uvicorn` Runtime (NOW VERIFIED):** Bootstrapped an isolated `/tmp/cd-pyvenv` Python 3.11.2 virtualenv via `bootstrap.pypa.io/get-pip.py`, installed `backend-fastapi/requirements.txt`, passed **`5/5` `pytest` tests**, and verified live `uvicorn main:app` HTTP endpoints (`/api/health`, `/api/space-weather`, `/api/explain`, `/docs`).
