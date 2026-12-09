# v2.1 Models + API Library Integration (Cloud Dynasty)

## Principle
Deterministic engine = numbers. Models = narration/retrieval. Models cannot raise telemetry accuracy; they reduce
quota/network dependence and latency when hosted locally. No benchmark figures are bundled.

## New endpoints
| Route | Purpose |
|---|---|
| GET /api/models?task=&hasGpu=&memoryGb= | Registry + host-fit recommendation |
| GET /api/api-catalog | Summary of the 490-row library + relevant slice |
| GET /api/aurora?lat=&lon= | Kp (NOAA) + cloud cover (Open-Meteo) + heuristic visibility |
| POST /api/explain-local | Local open-weight briefing (503 unless LOCAL_LLM_MODEL set) |

## Enable the local model
    ollama pull qwen3:8b
    LOCAL_LLM_MODEL=qwen3:8b npm run dev

## Status
Tests: 60/60 runnable pass (`npm test`), `npm run lint` passes, `npm run build` passes. Live Open-Meteo, NOAA SWPC, NOAA SUVI/Ovation imagery, NASA DONKI, Google Gemini, and Groq Free LPU verified end-to-end. Live Ollama daemon, Docker build, and FastAPI `pytest` remain external-host checks (tools absent in container).
