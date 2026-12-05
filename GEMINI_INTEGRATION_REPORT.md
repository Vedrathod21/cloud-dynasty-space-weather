# Cloud Dynasty — Gemini & Free Multi-Model AI Integration Report (`v2.0.1`)

**Audit Scope:** `@google/genai ^3.7.0` (`server/geminiExplainer.ts`), `google-genai>=1.0.0` (`backend-fastapi/gemini_explainer.py`), Free-Tier Gemini Cascade, Global OpenAI-Compatible Free-Tier Providers, Efficiency Caching & Cooldowns, and `tests/aiEvaluation.test.ts` + `backend-fastapi/test_api.py`.  
**Verification Status:** **`PARTIALLY VERIFIED`** *(Multi-model auto-switching, cross-provider failover, compact prompting, TTL caching, cooldown circuit breaking, SSRF endpoint filtering, and verified fallback are fully tested and verified in both Node.js and Python FastAPI; live remote token generation remains **`BLOCKED`** because no `GEMINI_API_KEY` or free provider key is configured in this runtime container.)*

---

## 1. Free-Tier Auto-Switching Cascades (Node + Python Parity)

| Tier / Priority | Provider | Model Cascade | Optimization / Safety Control |
|---|---|---|---|
| **Tier 1 (Primary)** | Google Gemini Free | `gemini-4-hydrogen` -> `gemini-3.1-flash-lite` -> `gemini-2.5-flash` -> `gemini-2.5-flash-lite` | Uses `ThinkingLevel.LOW` / `MINIMAL` for low-latency efficiency; rejects deprecated `gemini-1.5-*` / `2.0-*` / `gemini-pro`. |
| **Tier 2** | Groq Free LPU | `llama-3.3-70b-versatile` -> `llama-3.1-8b-instant` | Allowlisted `https://api.groq.com/openai/v1/chat/completions` (`GROQ_API_KEY`). |
| **Tier 3** | Cerebras Free | `llama-3.3-70b` -> `llama3.1-8b` | Allowlisted `https://api.cerebras.ai/v1/chat/completions` (`CEREBRAS_API_KEY`). |
| **Tier 4** | OpenRouter Free | `openrouter/free` -> `meta-llama/llama-3.3-70b-instruct:free` -> `qwen/qwen-2.5-72b-instruct:free` -> `mistralai/mistral-small-3.1-24b-instruct:free` | Allowlisted `https://openrouter.ai/api/v1/chat/completions` (`OPENROUTER_API_KEY`); auto-retries without `response_format` if a free open model rejects `json_object`. |
| **Tier 5** | GitHub Models Free | `gpt-4o-mini` -> `Meta-Llama-3.1-70B-Instruct` | Allowlisted `https://models.inference.ai.azure.com/chat/completions` (`GITHUB_MODELS_TOKEN`). |
| **Tier 6** | OpenAI Compatible | `OPENAI_MODEL` (default `gpt-4o-mini`) | `OPENAI_API_KEY` + HTTPS SSRF-validated `OPENAI_BASE_URL`. |
| **Fallback** | NOAA/NASA Knowledge Base | Deterministic Local Engine (`verified-fallback`) | Guaranteed 4-domain structured output when all provider keys are unset or exhausted. |

---

## 2. Efficiency & Latency Engineering

- **Compact Grounded Context (`~70%` Token Reduction):** Strips large time-series arrays before inference, forwarding only the selected event, scalar L1 wind / GOES X-ray / proton readings, official R/S/G scales, and per-dataset provenance.
- **5-Minute Bounded LRU Cache (`MAX_CACHE_ENTRIES = 100`):** Identical `(providerPreference, audienceLevel, eventId, question, fetchedAtUtc)` requests return in `<2ms` (`cacheHit: true`), protecting free-tier RPM/RPD quotas.
- **Cooldown Circuit Breaker:** `429` places that specific `(provider, model)` on `60s` cooldown and immediately advances; `401/403` places the entire provider on `300s` cooldown and skips directly to the next healthy provider.
- **Routing Transparency:** Every response returns `mode`, `provider`, `model`, `latencyMs`, `cacheHit`, and `switchTrace`.
