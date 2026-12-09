# RESPONSIBLE AI & GEMINI EXPLANATION SPECIFICATION (TEAM 04)

## Grounding & Safety Rules
1. **Server-Side Execution Only:** All `@google/genai` / `google-genai` SDK calls execute exclusively inside `server/geminiExplainer.ts` (and `backend-fastapi/gemini_explainer.py`) using `process.env.GEMINI_API_KEY`.
2. **Model Selection:** `gemini-4-hydrogen` with `responseMimeType: "application/json"` and deterministic `responseSchema`.
3. **Zero Fabrication:** The prompt injects the exact JSON record from NASA DONKI / NOAA SWPC. The model is explicitly prohibited from inventing timestamps, Kp indices, flare classes, or operational forecasts.
4. **Distinction of Epistemic Categories:** Every response contains separate fields for `plainLanguageSummary`, `scientificMechanism`, `observedVsForecast`, `technologyImpacts`, and `uncertaintyAndLimits`.
5. **Transparent Fallback:** If `GEMINI_API_KEY` is unset or an upstream error occurs, the backend invokes the verified fallback and tags `mode: "verified-fallback"` with an explicit `aiNotice`.
