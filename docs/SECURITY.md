# Security Architecture & Verification Report

This document summarizes the security controls, runtime boundaries, and dependency-audit findings for **Cloud Dynasty — Space Weather Intelligence**.

---

## 1. API-Key Storage & Secret Isolation

- **Server-side only:** `GEMINI_SECRET_KEY` (with `GEMINI_API_KEY` fallback), optional `NASA_API_KEY`, optional OpenAI-compatible provider keys (`GROQ_API_KEY`, `OPENROUTER_API_KEY`, `CEREBRAS_API_KEY`, `GITHUB_MODELS_TOKEN`, `OPENAI_API_KEY`), and optional `UPSTASH_REDIS_REST_TOKEN` live solely in server `process.env` (or Google Cloud Secret Manager on Cloud Run).
- **Zero browser exposure:** No `VITE_` secret variables exist, no `@google/genai` SDK code is imported by `src/`, and `.env` / `*.sqlite*` / `*.zip` are excluded in `.gitignore`.
- **No key entry UI:** Users never paste API keys into the browser; when `GEMINI_SECRET_KEY` is absent, `/api/explain` automatically serves the verified deterministic scientific fallback tagged `mode: "verified-fallback"`.

---

## 2. Input Validation & Safe Output Rendering

- **`POST /api/explain`:** Parses JSON with a 64 KB body limit (`express.json({ limit: '64kb' })`), enforces strict types and 400-character length cap on `question`, validates `audienceLevel` (`beginner | intermediate | advanced`) and `providerPreference` (`auto | gemini | openai-free`), and enforces a refusal guard on personal outage/device-failure prompts.
- **`GET /api/aurora`:** Validates `lat` (`[-90, 90]`) and `lon` (`[-180, 180]`) with finite numeric bounds before querying Open-Meteo (`400 Bad Request` on invalid input).
- **`GET /api/noaa-imagery/:channelId`:** Allows only four explicit channel IDs (`suvi-195`, `suvi-304`, `aurora-north`, `aurora-south`) mapped to hardcoded NOAA SWPC HTTPS URLs.
- **SQLite persistence (`server/historyStore.ts`):** Uses `node:sqlite` prepared statements with bound parameters only and rejects inserting `SAMPLE` records into observed history tables.
- **SSRF protection (`server/geminiExplainer.ts`, `server/localLlmClient.ts`):** Validates custom OpenAI/local-LLM URLs against `https:` / explicit `LOCAL_LLM_ALLOWED_HOSTS` and blocks loopback, link-local metadata (`169.254.169.254`), and RFC1918 private subnets.
- **Error masking:** Server 5xx routes log full diagnostic errors server-side (`console.error`) and return generic client JSON errors without stack traces, API tokens, or upstream URLs.

---

## 3. Rate Limiting & Proxy Trust

- **`app.set('trust proxy', 1)`** is enabled in both `server.ts` and `vercel-server.ts` so `req.ip` resolves the real client address from `X-Forwarded-For` behind Cloud Run, Vercel, or reverse proxies instead of collapsing all users into one shared proxy IP bucket.
- **Route scopes & limits:**
  - `/api/explain` and `/api/explain-local`: 30 requests per minute per client IP.
  - `/api/space-weather`: 60 requests per minute per client IP.
  - `/api/package/download`: 20 requests per 5 minutes per client IP.
- **Shared distributed store option:** By default, rate limiting uses a bounded in-memory sliding window (`MAX_RATE_BUCKETS = 2000`, `X-RateLimit-Store: memory`). For multi-instance serverless deployments (Vercel, scaled Cloud Run), set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` to switch automatically to a shared atomic Redis REST pipeline (`X-RateLimit-Store: distributed-rest`).

---

## 4. CORS & HTTP Security Headers (Helmet + CSP)

- **CORS (`server.ts`):** In production, cross-origin requests require an explicit `ALLOWED_ORIGINS` allowlist; disallowed `OPTIONS` preflights return `403` and disallowed `Origin` headers receive no `Access-Control-Allow-Origin` header.
- **Helmet, Permissions-Policy & Content Security Policy:** Configured via `helmet` with:
  - `Content-Security-Policy`: `default-src 'self'`; `script-src 'self'` in production (`'self' 'unsafe-inline'` in Vite dev); `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com`; `font-src 'self' https://fonts.gstatic.com data:`; `img-src 'self' data: blob:`; `connect-src 'self'`; `object-src 'none'`; `base-uri 'self'`; `form-action 'self'`.
  - `Permissions-Policy: camera=(), microphone=(), geolocation=(self)` restricting unused browser hardware sensors while keeping optional local-sky geolocation first-party only.
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `X-Powered-By` disabled.
  - `X-Frame-Options` omitted (`frameguard: false`) so embedded observatory iframe previews render properly.
- **Bounded Query & PIN Controls:** `GET /api/history?limit=` enforces strict integer bounds `[1, 200]` (`400 Bad Request` otherwise); `GET /api/models` validates allowed task enums and positive finite `memoryGb`; `POST /api/pitch-deck/pdf` uses constant-time SHA-256 PIN verification (`crypto.timingSafeEqual`), rate limiting (`15 req / 60s`), and `Cache-Control: no-store`.

---

## 5. Key Rotation & Incident Response Policy

- **Rotation Cadence:** Rotate `GEMINI_SECRET_KEY`, `GEMINI_API_KEY`, `NASA_API_KEY`, optional OpenAI-compatible keys (`GROQ_API_KEY`, `CEREBRAS_API_KEY`, `OPENROUTER_API_KEY`, `GITHUB_MODELS_TOKEN`, `OPENAI_API_KEY`), `UPSTASH_REDIS_REST_TOKEN`, and `PITCH_DECK_PIN` every **90 days** via Google Cloud Secret Manager / deployment Secrets UI (or immediately if suspected exposed).
- **Zero-Downtime Rollover:** Provision a new key version in Secret Manager / hosting settings, verify `/api/health` and `/api/explain` after rollout, then revoke the superseded credential.
- **Automated Leak Prevention:** `tests/apiKeysSecurity.test.ts` and `tests/pitchDeckPdf.test.ts` scan `src/` on every CI run to guarantee zero private credentials or PIN literals enter client bundles.

---

## 6. Dependency Audit Results

- **Command executed (2026-12-09):** `npm i --package-lock-only --legacy-peer-deps --ignore-scripts --no-fund && npm audit --omit=dev` (and full `npm audit --json`).
- **Production dependencies (`--omit=dev`):** **0 vulnerabilities** (`info: 0, low: 0, moderate: 0, high: 0, critical: 0`).
- **All dependencies (including `devDependencies`):** **0 vulnerabilities**.
- **Note on peer resolution:** `vite@8.4.2` declares an optional peer range on `esbuild@"^0.27.0 || ^0.28.0"` alongside root `"esbuild": "^0.25.0"`, so lockfile generation and CI installs use `--legacy-peer-deps`.
