/**
 * Cloud Dynasty — Verified Jury Presentation & Pitch Deck Playbook Content (Steps 1–8).
 * Strictly grounded in actual audited project modules, APIs, tests, and limitations.
 */

export interface PitchSectionBlock {
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
}

export interface JuryQaItem {
  id: number;
  category: string;
  question: string;
  answer: string;
}

export interface JuryScoreItem {
  criterion: string;
  score: number;
  maxScore: number;
  rationale: string;
}

export interface SlideTimingItem {
  slideNo: number;
  title: string;
  pillar: string;
  durationSec: number;
  keyTakeaway: string;
}

export interface PitchDeckPlaybook {
  brand: {
    name: string;
    tagline: string;
    signature: string;
    philosophy: string;
    manifestoHeadline: string;
  };
  step1ProjectAnalysis: PitchSectionBlock[];
  step2PresentationFlow: PitchSectionBlock[];
  step3SpeakingScript: PitchSectionBlock[];
  step4LiveDemoPlaybook: PitchSectionBlock[];
  step5JuryQas: JuryQaItem[];
  step6CompetitiveAnalysis: PitchSectionBlock[];
  step7PresentationStrategy: {
    slides: SlideTimingItem[];
    openingHook: string;
    closingStatement: string;
    deliveryTips: string[];
  };
  step8JuryEvaluation: {
    scores: JuryScoreItem[];
    overallScoreText: string;
    verdictSummary: string;
    actionableUpgrades: string[];
  };
}

export const PITCH_DECK_PLAYBOOK: PitchDeckPlaybook = {
  brand: {
    name: 'CLOUD DYNASTY — SPACE WEATHER INTELLIGENCE',
    tagline: 'Beyond Boundaries, Beyond Time.',
    signature: 'Built on Vision, United by Purpose, Defined by Infinity.',
    philosophy: 'Infinite Possibilities, One Eternal Dynasty.',
    manifestoHeadline: 'We were never made to fit the sky. We were made to redefine infinity.',
  },

  step1ProjectAnalysis: [
    {
      heading: 'What Cloud Dynasty Does (In Simple Language)',
      paragraphs: [
        'Cloud Dynasty — Space Weather Intelligence is a full-stack scientific observatory and educational web application that collects real-time solar and geomagnetic measurements from NASA DONKI, NOAA SWPC, and Open-Meteo, and translates raw astrophysical telemetry into plain, cautious, audience-adapted explanations.',
        'Instead of dumping intimidating W/m² X-ray flux logs or IMF Bz vectors onto students or curious citizens, it shows what is happening on the Sun right now, which technologies (HF radio, GPS/GNSS, satellites, high-latitude power grids) could experience minor-to-strong disturbances, and why surface life remains shielded.',
      ],
    },
    {
      heading: 'The Core Problem It Solves',
      bullets: [
        'Public space-weather data exists across fragmented NOAA JSON feeds and NASA catalogs, but lacks plain-language impact translation for students, educators, and amateur astronomers.',
        'Many third-party apps or naive AI wrappers blur observed measurements, official forecasts, and sensationalized "blackout/outage" predictions—violating responsible science communication.',
        'Upstream NASA/NOAA feeds can also return stale timestamps, -9999 sentinels, trailing NUL bytes, HTTP 429 rate-limits, or sub-feed 404s; naive dashboards silently crash or show misleading zeros.',
      ],
    },
    {
      heading: 'Uniqueness, Innovation & Strongest Technical Advantages',
      bullets: [
        'Strict Epistemic Provenance Separation: Every number carries an explicit provenance tag (OBSERVED, FORECAST, DERIVED, SIMULATED, SAMPLE, STALE, or UNAVAILABLE) enforced in TypeScript schemas, SQLite CHECK constraints, and UI tables.',
        'Resilient 11-Feed Ingestion Pipeline: Pulls NOAA Scales, Planetary Kp, 3-Day Kp Forecast, L1 Solar Wind plasma & magnetometer, GOES X-ray & >=10 MeV protons, SWPC Alerts, and NASA DONKI (FLR/CME/GST) with request coalescing, stale-while-revalidate caching, -9999 sentinel rejection, and automatic live NOAA GOES 7-day flare fallback if NASA DONKI FLR returns HTTP 404.',
        'Dual-Verified Responsible AI Router: Supports Google Gemini (gemini-4-hydrogen -> gemini-3.1-flash-lite -> 2.5 cascade) and OpenAI-free providers (Groq LPU, Cerebras, OpenRouter, GitHub Models) plus a deterministic NOAA/NASA verified fallback—strictly forbidding fabricated Kp/flux numbers or local outage predictions.',
        'Cross-Domain Engineering Depth: Includes Node 22 built-in SQLite WAL persistence (90-day retention), Python FastAPI parity backend, synthesizable Verilog-2001 RTL alert FSM + Triple Modular Redundancy (TMR) voter matching server logic, live Open-Meteo + NOAA Kp local sky/aurora observatory, and live NOAA GOES SUVI/Ovation visual maps.',
      ],
    },
    {
      heading: 'Target Users & Real-World Applications',
      bullets: [
        'STEM Students & Educators: Adaptive Mastery quiz tracker, What-If R/S/G storm sandbox, 5-node interactive Sun-Earth physics explorer, and real-telemetry CSV/Markdown lab exports.',
        'Amateur Astronomers & Aurora Watchers: Real-time local cloud cover, temperature, wind, and geomagnetic latitude oval heuristic via Open-Meteo + NOAA Kp + Ovation Northern/Southern oval maps.',
        'Aviation/Radio Enthusiasts & Citizen Science Clubs: Transparent monitoring of sunlit D-layer HF radio fadeout thresholds (R1-R5) and official SWPC alert bulletins without hype.',
      ],
    },
  ],

  step2PresentationFlow: [
    {
      heading: 'Complete 13-Step Jury Presentation Flow (Mapped to Cloud Dynasty Pillars)',
      bullets: [
        '01. Opening & Team Introduction (0:00–0:35) — Hook with a real solar flare fact, introduce Cloud Dynasty ("Beyond Boundaries, Beyond Time"), and state the mission.',
        '02. Problem Statement (0:35–1:15) — Raw NASA/NOAA feeds vs human understanding; technical jargon barrier + sensational misinformation.',
        '03. Why This Problem Matters (1:15–1:50) — Sun-Earth impacts on HF radio, GNSS timing, LEO satellite drag, and high-latitude grids without exaggerating risk.',
        '04. Proposed Solution (1:50–2:25) — A unified, responsible space-weather observatory pairing verified telemetry with dual-checked plain-language education.',
        '05. Project Overview (2:25–2:55) — The Seven Pillars architecture uniting dark-mode Mission Observatory with the Eternal Ivory Light Realm classroom.',
        '06. Key Features & Functionalities (2:55–3:45) — 11-feed health telemetry, live solar/aurora maps, Open-Meteo sky weather, AI impact briefing, and adaptive learner studio.',
        '07. Technology Stack & Architecture (3:45–4:30) — React 19 + Vite 8 + Tailwind v4, Express/TS + Node SQLite WAL, Python FastAPI parity, Verilog RTL FSM/TMR, Gemini/Groq AI cascade.',
        '08. System Workflow (4:30–5:05) — Ingestion -> Sentinel & UTC validation -> Deterministic NOAA R/S/G + 24h Kp engine -> SQLite persistence -> Grounded AI JSON schema -> UI.',
        '09. Live Demo Walkthrough (5:05–6:50) — Live screen-share sequence: Entrance & KPIs -> Dataset Health transparency -> Live Sky & SUVI imagery -> AI Briefing -> Light Realm.',
        '10. Innovation & Uniqueness (6:50–7:25) — Provenance integrity (never faking data), multi-provider AI failover, and formal 32-vector hardware/software logic parity.',
        '11. Real-World Impact & Scalability (7:25–7:55) — Classroom adoption, citizen aurora alerts, caching/coalescing under classroom traffic, Vercel + Docker readiness.',
        '12. Future Scope (7:55–8:20) — Multi-user classroom cohorts, PostgreSQL/TimescaleDB upgrade, WebSocket alert streaming, and local open-weight Ollama GPU hosting.',
        '13. Conclusion & Thank You (8:20–8:45) — Recap measurable proof (60/60 tests passing, live multi-source data) and open for jury Q&A.',
      ],
    },
  ],

  step3SpeakingScript: [
    {
      heading: 'Slide-by-Slide Natural Spoken Script (~8 Minutes)',
      paragraphs: [
        '[OPENING — 0:00] "Good morning, respected jury members. Every 11 years, our Sun enters Solar Maximum—releasing X-ray flares and magnetized plasma clouds toward Earth. When a strong storm hits, aviation radio can fade, GPS accuracy can drift, and satellites face extra drag. Yet for students, educators, and everyday skywatchers, official NASA and NOAA dashboards still read like raw spacecraft logs. Today, we present Cloud Dynasty: Space Weather Intelligence—built to bridge raw heliophysics telemetry and clear, responsible public understanding."',
        '[PROBLEM & WHY IT MATTERS — 0:45] "We found two major gaps while researching existing tools. First, public telemetry is scattered across technical endpoints—flux in watts per square meter, magnetic fields in nanotesla—without telling a student what actually happens to GPS or radio. Second, many consumer apps and ungrounded chatbots exaggerate risk, predicting city-wide blackouts or confusing historical samples with live readings. In space weather, false certainty is just as harmful as confusion."',
        '[PROPOSED SOLUTION & OVERVIEW — 1:35] "Our solution enforces one non-negotiable engineering rule: zero fabricated data. Cloud Dynasty ingests live public feeds from NOAA SWPC, NASA CCMC DONKI, and Open-Meteo, separates every data point by strict provenance—OBSERVED, FORECAST, DERIVED, SIMULATED, SAMPLE, or UNAVAILABLE—and pairs deterministic NOAA physics scales with a dual-verified AI briefing studio and an interactive Light Realm classroom."',
        '[ARCHITECTURE & WORKFLOW — 2:30] "Under the hood, our primary stack runs React 19, TypeScript, and Tailwind CSS v4 on an Express server with Node 22 built-in SQLite in WAL mode, alongside a parity Python FastAPI backend. Every 5 minutes—with request coalescing and stale-while-revalidate caching—the backend queries 11 NOAA and NASA feeds, rejects missing -9999 sentinels, computes official R, S, and G scales plus a strict rolling 24-hour UTC Kp maximum, and logs verified observations to SQLite."',
        '[TRANSITION TO DEMO — 3:25] "Now let me switch to our live running application so you can see real-time telemetry, AI grounding, and our classroom tools working together."',
        '[DURING DEMO — 3:30–5:30] "(Follow exact Step 4 click sequence: Hero Explorer -> NOAA R/S/G cards -> Dataset Provenance Table highlighting honest upstream NASA 404 + live NOAA GOES 7-day flare backup -> Live Open-Meteo Sky & SUVI 195Å Corona imagery -> AI Briefing switching beginner/advanced -> Light Realm What-If sandbox & Adaptive Mastery Quiz.)"',
        '[INNOVATION, IMPACT & CLOSING — 5:35] "Three innovations set Cloud Dynasty apart: first, epistemic provenance enforcement across database, API, and UI; second, a resilient multi-provider AI cascade—routing across Gemini and Groq Free LPU down to a deterministic NOAA/NASA fallback so a classroom never hits a dead screen; and third, formal verification—including 60 passing automated tests and a Verilog-2001 5-state alert state machine verified across all 32 Boolean combinations. Thank you, respected judges. We are ready for your questions."',
      ],
    },
  ],

  step4LiveDemoPlaybook: [
    {
      heading: 'Exact Screen-Share Sequence (Highest-Impact First)',
      bullets: [
        '1. Entrance Hero & 5-Node Sun-Earth Explorer (0:00–0:25): Show live NOAA R/S/G cards and click nodes (Solar Corona -> L1 Monitor -> Magnetosphere) to show real-time speed/Bz driving the animated explainer.',
        '2. Dataset-Level Provenance & Freshness Table (0:25–0:55): Scroll to the 6-row table. Point out OBSERVED timestamps, SQLite row counter, and—if NASA DONKI FLR shows Partial (2/3) HTTP 404—explain proudly: "Notice our validator caught an actual upstream NASA FLR 404, disclosed it transparently as external, and automatically supplemented live flares from NOAA GOES 7-day telemetry instead of faking green status."',
        '3. Live Local Weather & NOAA Solar Imagery (0:55–1:25): Click Fairbanks/Tromso in Live Sky & Aurora (Open-Meteo temp, clouds, wind + Kp oval heuristic), then toggle SUVI 195Å Corona vs Ovation Aurora North.',
        '4. Responsible AI Briefing Studio (1:25–1:55): Click a live Curiosity Prompt chip, show the 4-domain Technology Impact Matrix (HF Radio, GPS/GNSS, Satellites, Power Grid) plus Uncertainty & Limits.',
        '5. Eternal Ivory Light Realm & Team 13 Logic Lab (1:55–2:25): Contrast the dark observatory with the Light Realm classroom: slide the What-If Storm Scale (explicitly tagged SIMULATED) and show the Adaptive Quiz Mastery tracker.',
      ],
    },
    {
      heading: 'What NOT To Show During the Live Demo',
      bullets: [
        'NEVER open .env, browser DevTools network headers with sensitive tokens, or paste API keys on screen.',
        'NEVER claim that a solar storm "will cause" a power outage in a specific city or harm humans on Earth.',
        'NEVER skip past a "Degraded" badge awkwardly—own it as proof of real upstream monitoring rather than mock data.',
        'NEVER try to live-edit code or restart the server during a 7-minute jury slot unless asked specifically to inspect source files.',
      ],
    },
    {
      heading: 'Contingency / Backup Plan If Something Fails Live',
      bullets: [
        'If NASA or NOAA upstream times out mid-demo: Point immediately to the cached SQLite snapshot ("Notice the app preserves the last valid snapshot or switches cleanly to labeled SAMPLE benchmarks without crashing or showing fake live timestamps").',
        'If AI provider quota/network drops: Point to the automatic switchTrace badge showing "verified-fallback" ("Our multi-provider router auto-switched to our deterministic NOAA/NASA Knowledge Base in under 10ms").',
        'If local geolocation permission is denied in screen-share: Click "Tromso" or "Fairbanks" preset stations in 1 click—preloaded coordinates fetch live Open-Meteo weather instantaneously.',
      ],
    },
  ],

  step5JuryQas: [
    { id: 1, category: 'Concept & Motivation', question: 'Why build another space-weather dashboard when NOAA SWPC and NASA DONKI already exist?', answer: 'NOAA and NASA publish authoritative scientific feeds, not student-friendly impact translators. They display raw flux (W/m²) and nanotesla values without explaining what an R2 or G3 event means for GPS or aviation, nor do they combine local Open-Meteo cloud cover for aurora viewing or adaptive classroom quizzes.' },
    { id: 2, category: 'Concept & Motivation', question: 'How do you prevent users from panicking over storm alerts?', answer: 'Every explanation—both deterministic and AI-generated—includes a mandatory "Uncertainty & Limits" block and explicitly states that surface life is shielded, local grid impacts depend on latitude and engineering, and no localized outages are predicted.' },
    { id: 3, category: 'Concept & Motivation', question: 'Who validated your scientific impact mappings?', answer: 'All R (0.1–0.8 nm X-ray), S (>=10 MeV proton), and G (Planetary Kp) boundaries in server/scientificEngine.ts are directly calibrated to published NOAA SWPC Space Weather Scale specifications and verified by deterministic unit tests.' },
    { id: 4, category: 'Technical Implementation', question: 'What happens when NOAA or NASA sends malformed JSON or missing fields?', answer: 'Our parser strips trailing NUL bytes observed on NOAA file servers, rejects -9999 sentinels and nulls via finiteOrNull() instead of coercing null to 0, drops out-of-range Kp rows, and keeps failed datasets strictly tagged UNAVAILABLE.' },
    { id: 5, category: 'Technical Implementation', question: 'How do you compute the 24-hour maximum Kp without distorting it with forecasts?', answer: 'computeRolling24hKpMax() filters strictly for OBSERVED and STALE provenance—excluding FORECAST, SIMULATED, and SAMPLE records—deduplicates identical timestamps, and enforces a half-open (T-24h, T] UTC window.' },
    { id: 6, category: 'Technical Implementation', question: 'How do you prevent duplicate upstream API storms when 30 students open the dashboard simultaneously?', answer: 'We implement in-flight promise coalescing on space-weather snapshots, Open-Meteo aurora queries, NOAA imagery proxy channels, and AI briefings, combined with 5-minute TTL and 15-minute Stale-While-Revalidate caching.' },
    { id: 7, category: 'Technical Implementation', question: 'Why did you include Verilog RTL and a 5-state FSM in a web app?', answer: 'Spacecraft and critical infrastructure rely on deterministic, radiation-tolerant hardware logic. Modeling our alert thresholds as both a combinational/sequential 5-state FSM and a Triple Modular Redundancy (TMR) voter proved 100% parity across all 32 input vectors.' },
    { id: 8, category: 'Technical Implementation', question: 'How does the Triple Modular Redundancy (TMR) simulation work?', answer: 'Three redundant boolean sensor channels (A, B, C) feed Y = (A·B) + (B·C) + (A·C). If a cosmic ray flips one bit (Single Event Upset), the voter outputs the consensus value and identifies the faulted channel.' },
    { id: 9, category: 'Technology Choices', question: 'Why Node/Express + React instead of Next.js or Python-only?', answer: 'React 19 + Vite 8 gives ultra-fast client interactivity for SVG charts and animations without Next.js SSR hydration complexity, while Express serves REST APIs cleanly on port 3000. We also built a Python FastAPI parity backend for scientific teams preferring Python ecosystems.' },
    { id: 10, category: 'Technology Choices', question: 'Why Node 22 built-in node:sqlite instead of MongoDB or external Postgres for MVP?', answer: 'Node 22 built-in DatabaseSync runs zero-dependency SQLite in WAL mode with native transactions, parameterized queries, and ~1ms reads—making the whole project reproducible locally or in a single container without provisioning external DB credentials.' },
    { id: 11, category: 'Technology Choices', question: 'Why use raw SVG charts instead of heavy charting libraries like Chart.js or Recharts?', answer: 'Custom responsive SVGs keep bundle bloat down, support precise logarithmic X-ray axes (1e-9 to 1e-3 W/m²), align dual Solar Wind/Bz axes cleanly, and work seamlessly with touch pointer scrubbing and keyboard focus accessibility.' },
    { id: 12, category: 'Database & APIs', question: 'How is SQLite data protected from sample contamination?', answer: 'migrations/001_initial_schema.sql enforces database-level CHECK constraints (provenance IN (\'OBSERVED\', \'STALE\') or \'FORECAST\'), and persistObservedSnapshot() explicitly skips any fallback/SAMPLE/SIMULATED records before starting a transaction.' },
    { id: 13, category: 'Database & APIs', question: 'How do you manage SQLite disk growth over months?', answer: 'pruneHistoryRetention() runs automatically at most once per hour and deletes records older than 90 days across all telemetry tables, capped with bounded query limits.' },
    { id: 14, category: 'Database & APIs', question: 'What happens if NASA DONKI returns HTTP 429 or HTTP 404?', answer: 'HTTP 429 fails immediately with zero retry amplification (preventing quota bans). When NASA DONKI FLR returns 404 upstream, our service discloses the external NASA error honestly and supplements real observed flares from NOAA GOES 7-day catalog.' },
    { id: 15, category: 'Database & APIs', question: 'How does your local sky weather integration work without paid keys?', answer: 'GET /api/aurora validates lat/lon bounds, queries public Open-Meteo current weather (temperature, cloud cover, wind speed, relative humidity, WMO code), combines it with current NOAA Kp, and applies a documented geomagnetic-latitude heuristic.' },
    { id: 16, category: 'Security & Privacy', question: 'Where are Gemini, Groq, and NASA API keys stored?', answer: 'Strictly in server-side process.env. Keys are never embedded in client React bundles, never returned in API responses, and excluded from the deliverable ZIP archive (verified by regex secret scan in packageIntegrity.test.ts).' },
    { id: 17, category: 'Security & Privacy', question: 'How do you prevent Server-Side Request Forgery (SSRF) in your imagery proxy and local LLM client?', answer: 'The NOAA imagery proxy uses a strict 4-channel static URL allowlist (never accepting user URLs). The local LLM client restricts endpoints to loopback addresses only unless explicitly allowlisted, blocks private metadata IPs, and rejects embedded credentials.' },
    { id: 18, category: 'Security & Privacy', question: 'How do you protect against AI prompt injection or malformed JSON outputs?', answer: 'User questions are length-clamped (<=400 chars), wrapped inside structured JSON context, validated by strict 4-domain schema checks (validateAiPayload), and rendered safely via React JSX without dangerouslySetInnerHTML.' },
    { id: 19, category: 'Security & Privacy', question: 'How is the downloadable Jury Pitch Deck PDF protected?', answer: 'The PDF is generated dynamically on the server only after verifying the access PIN via SHA-256 + crypto.timingSafeEqual behind a strict IP rate limiter; the PIN never ships in frontend JavaScript.' },
    { id: 20, category: 'Innovation', question: 'What makes your AI integration genuinely reliable rather than a generic ChatGPT wrapper?', answer: 'First, it uses structured JSON schema enforcement and compact grounded telemetry context. Second, it runs a multi-provider cascade (Gemini cascade -> Groq/Cerebras/OpenRouter -> deterministic NOAA/NASA Knowledge Base). Third, our local LLM client rejects responses that hallucinate Kp numbers outside the active snapshot.' },
    { id: 21, category: 'Innovation', question: 'How does the Light Realm support adaptive learning rather than static reading?', answer: 'The Adaptive Learner Tracker tracks answered quiz mastery in localStorage, identifies the weakest unmastered concept, recommends matching glossary filters, and syncs audience depth (Beginner / Intermediate / Advanced) directly to the AI Briefing engine.' },
    { id: 22, category: 'Challenges Faced', question: 'What was the toughest real-world bug you encountered with NOAA/NASA feeds?', answer: 'Two real bugs discovered via contract testing: NOAA RTSW files occasionally emit trailing NUL bytes that crash JSON.parse, and multiple spacecraft rows share timestamps where inactive spacecraft report stale/sentinel values. We solved both with NUL trimming and order-independent active=true selection.' },
    { id: 23, category: 'Challenges Faced', question: 'How did you handle NASA DONKI FLR returning HTTP 404 during testing?', answer: 'Instead of masking it or showing empty timelines, we surfaced the exact external NASA HTTP 404 attribution in Dataset Health and integrated NOAA SWPC primary GOES 7-day flare events so students still see real observed flares.' },
    { id: 24, category: 'Limitations', question: 'What are the honest scientific limitations of your aurora visibility model?', answer: 'Our aurora boundary formula uses an approximate geomagnetic dipole latitude heuristic (66.5 - 2.4*Kp) and Open-Meteo cloud percentage; it does not yet account for local light pollution, moonlight phase, or horizon terrain obstruction.' },
    { id: 25, category: 'Limitations', question: 'Does your Python FastAPI backend include every Node.js route?', answer: 'FastAPI currently implements full parity for /api/health, /api/space-weather, /api/explain, and /api/logic/evaluate, whereas Open-Meteo aurora, SQLite history, and PDF packaging run on the primary Node/Express server.' },
    { id: 26, category: 'Limitations', question: 'Why is Docker or Python pytest not run inside this cloud preview container?', answer: 'The preview container provides Node 22 + Python 3.11 syntax checking, not a Docker daemon or Python pip/pytest runtime. Rather than faking pass badges, our TEST_EVIDENCE.md marks those two items clearly as container-unavailable while running them in GitHub Actions CI.' },
    { id: 27, category: 'Scalability', question: 'How would this handle 10,000 concurrent school users during a G4 storm?', answer: 'Currently, request coalescing + 5m TTL protects upstream APIs on a single instance. For 10,000+ concurrent users, we would place Redis/CDN edge caching in front of /api/space-weather and /api/noaa-imagery, and move SQLite history to managed PostgreSQL/TimescaleDB.' },
    { id: 28, category: 'Scalability', question: 'What happens to SQLite if deployed on stateless serverless functions like Vercel?', answer: 'On Vercel, SQLite falls back to ephemeral /tmp storage, which resets across cold starts. For persistent multi-region cloud archives, migrating historyStore.ts to PostgreSQL or Turso/libSQL is the clean next step.' },
    { id: 29, category: 'Future Improvements', question: 'What is your top post-hackathon product upgrade?', answer: 'Classroom Teacher Mode with shared cohort quiz rooms backed by Firestore/Postgres, WebSocket push alerts for sudden M/X flares, and 3D WebGL WSA-Enlil solar wind cone visualization.' },
    { id: 30, category: 'Real-World Implementation', question: 'Can schools or astronomy clubs deploy this today for free?', answer: 'Yes. All NOAA SWPC, GOES, Ovation, and Open-Meteo feeds are 100% public with zero key cost, NASA API keys are free, and even without any AI key the verified NOAA/NASA fallback renders complete impact briefings cleanly.' },
    { id: 31, category: 'Real-World Implementation', question: 'How do you ensure accessibility and reduced motion compliance?', answer: 'Every section uses semantic headings, ARIA labels, keyboard-focusable chart targets, high-contrast Eternal Ivory mode, and a persistent Aurora FX On/Off toggle alongside prefers-reduced-motion CSS.' },
    { id: 32, category: 'Real-World Implementation', question: 'How did you verify that all features actually work end-to-end?', answer: 'We run 60 automated tests across 14 suites (fault injection, 32-vector logic truth tables, 13 Responsible-AI scenarios, SQLite retention, ZIP secret scans, and NOAA schema contracts), TypeScript strict checks, production bundle builds, and live HTTP checks against NOAA, NASA, Open-Meteo, Gemini, and Groq.' },
  ],

  step6CompetitiveAnalysis: [
    {
      heading: 'How Cloud Dynasty Compares to Existing Solutions',
      bullets: [
        'vs. Raw Agency Portals (NOAA SWPC / NASA DONKI): Agency portals provide rich raw data for specialists, but intimidate beginners, lack plain-language sector impact guides, and lack local sky weather or classroom quizzes. Cloud Dynasty preserves agency provenance while making it immediately teachable.',
        'vs. Consumer Aurora Apps: Most consumer apps show a single Kp number with hype notifications and zero solar X-ray/proton telemetry, hardware logic transparency, or educational depth.',
        'vs. Generic AI Chatbots: Standard chatbots hallucinate flare classes, ignore real-time Bz/Kp timestamps, and fail completely if a single API quota expires. Cloud Dynasty binds AI strictly to live telemetry JSON, cascades across providers, and falls back deterministically.',
      ],
    },
    {
      heading: 'Unique Selling Points (USPs)',
      bullets: [
        'Zero-Fabrication Architecture: Hard separation of OBSERVED / FORECAST / DERIVED / SIMULATED / SAMPLE / UNAVAILABLE.',
        'Triple-Resilience Layer: Multi-feed fault tolerance + Multi-provider AI routing + Live GOES flare supplement when NASA FLR returns 404.',
        'Dual-Experience Editorial UI: Celestial Obsidian Mission Observatory + Eternal Ivory Light Realm classroom studio.',
        'Full-Stack + Hardware Parity: TypeScript/Express + Python FastAPI + Verilog-2001 FSM/TMR.',
      ],
    },
    {
      heading: 'Weak Areas Jury Members Might Criticize (& Honest Mitigation)',
      bullets: [
        'Single-Node SQLite on Serverless: Ephemeral /tmp on Vercel limits long-term historical persistence. Mitigation: Clearly scope SQLite for single-node/Docker persistence and present PostgreSQL/Turso migration on the roadmap.',
        'Approximate Aurora Heuristic: Dipolar latitude boundary is simplified. Mitigation: Explicitly labeled "APPROXIMATE_HEURISTIC" in API and UI alongside official NOAA Ovation maps.',
        'Dual-Runtime Feature Skew: FastAPI covers core endpoints while Open-Meteo/SQLite/PDF live in Node. Mitigation: Document Express/Node as primary production runtime and FastAPI as core scientific API parity.',
        'Initial JS Bundle Size (~648 kB): Reached Vite chunk warning threshold. Mitigation: Next optimization step is React.lazy code-splitting for DeliverablesHub and LightRealmEducation.',
      ],
    },
  ],

  step7PresentationStrategy: {
    slides: [
      { slideNo: 1, title: 'Cover & Mission Hook', pillar: '01 · The Entrance', durationSec: 30, keyTakeaway: 'Bridge space physics & public clarity with zero hype.' },
      { slideNo: 2, title: 'The Problem & Risk of Misinformation', pillar: '02 · The Identity', durationSec: 40, keyTakeaway: 'Public data exists, but jargon + false outage hype confuse learners.' },
      { slideNo: 3, title: 'Our Solution & Epistemic Provenance Rule', pillar: '02 · The Identity', durationSec: 40, keyTakeaway: 'Never fabricate; separate Observed, Forecast, Derived & Simulated.' },
      { slideNo: 4, title: '11-Feed Ingestion & Fault Tolerance', pillar: '03 · The Empire', durationSec: 45, keyTakeaway: 'NOAA + NASA + Open-Meteo with coalescing & GOES flare supplement.' },
      { slideNo: 5, title: 'Responsible AI Cascade & Tech Matrix', pillar: '04 · The Creation', durationSec: 45, keyTakeaway: 'Gemini -> Groq LPU -> Verified deterministic fallback across 4 tech sectors.' },
      { slideNo: 6, title: 'Live Product Walkthrough (Screen Share)', pillar: 'Live Demo', durationSec: 110, keyTakeaway: 'Show live telemetry, honest Dataset Health, SUVI maps & Light Realm.' },
      { slideNo: 7, title: 'Light Realm Adaptive Education Studio', pillar: '05 · The Vision', durationSec: 40, keyTakeaway: 'What-If sandbox, 5-node explorer & adaptive mastery tracker.' },
      { slideNo: 8, title: 'Architecture, SQLite & Team 13 Logic RTL', pillar: '06 · The Legacy', durationSec: 45, keyTakeaway: 'React/Express + SQLite WAL + FastAPI parity + 32-vector Verilog FSM/TMR.' },
      { slideNo: 9, title: 'Verification Proof (60/60 Tests & Live APIs)', pillar: '06 · The Legacy', durationSec: 35, keyTakeaway: 'Every claim backed by automated tests and live HTTP responses.' },
      { slideNo: 10, title: 'Competitive Edge & Scalability Roadmap', pillar: '07 · The Connection', durationSec: 35, keyTakeaway: 'Postgres/Redis scaling, WebSocket push, classroom cohorts.' },
      { slideNo: 11, title: 'Impact Summary & Q&A', pillar: '07 · The Connection', durationSec: 25, keyTakeaway: 'Free, accurate, accessible heliophysics observatory ready for classrooms.' },
    ],
    openingHook:
      '"On May 10, 2024, an extreme G5 geomagnetic storm sent auroras across skies where people had never seen them—yet millions didn’t know whether their GPS, radio, or power grid was actually at risk. Public solar data exists, but understanding it shouldn’t require a PhD in heliophysics."',
    closingStatement:
      '"Cloud Dynasty proves that scientific rigor and beautiful design don’t compete—they reinforce each other. With 11 live telemetry streams, 60 verified tests, multi-provider AI failover, and strict zero-fabrication rules, we turn raw solar data into calm, reliable understanding for every student and skywatcher. Thank you."',
    deliveryTips: [
      'Online Screen Share: Keep browser zoom at 100%–110%, close all unrelated tabs/bookmarks, and silence desktop notifications before sharing.',
      'Camera & Voice: Look directly into the webcam lens during opening and closing statements; pause 1 second after showing each live chart so judges can absorb numbers.',
      'Own Trade-Offs Before Judges Ask: Mention SQLite single-node scope and approximate aurora heuristic proactively—judges reward engineering honesty.',
      'Pre-Warm Before Joining Call: Open the live app URL 2 minutes before your slot so caches and live imagery are warm and crisp.',
    ],
  },

  step8JuryEvaluation: {
    scores: [
      {
        criterion: 'Innovation',
        score: 8.5,
        maxScore: 10,
        rationale: 'Strong originality in enforcing strict provenance separation end-to-end, multi-provider AI auto-failover with anti-hallucination Kp checks, and pairing a Light Realm classroom with hardware RTL FSM parity.',
      },
      {
        criterion: 'Technical Complexity',
        score: 9.0,
        maxScore: 10,
        rationale: '11-feed ETL pipeline with sentinel guards, request coalescing, SWR caching, Node SQLite WAL persistence, Python FastAPI parity, custom SVG charts, and 32-vector Verilog TMR logic.',
      },
      {
        criterion: 'Problem-Solving',
        score: 9.0,
        maxScore: 10,
        rationale: 'Solves both the user comprehension gap (plain-language sector guidance + adaptive learning) and real upstream engineering failure modes (NOAA NUL bytes, NASA 404/429 handling).',
      },
      {
        criterion: 'UI / UX',
        score: 8.5,
        maxScore: 10,
        rationale: 'Distinctive editorial Obsidian + Eternal Ivory Cloud Dynasty aesthetic, interactive 5-node diagram, responsive touch/keyboard charts, and clean contrast—only slight density risk across long scroll sections.',
      },
      {
        criterion: 'Practical Implementation',
        score: 9.0,
        maxScore: 10,
        rationale: 'Working live deployment with verified live APIs (NOAA, NASA, Open-Meteo, Gemini, Groq), 60/60 passing tests, strict TypeScript build, and zero-key deterministic fallback.',
      },
      {
        criterion: 'Real-World Impact',
        score: 8.5,
        maxScore: 10,
        rationale: 'Immediately usable by STEM classrooms, astronomy clubs, and citizen aurora observers with zero paywalls and responsible non-alarmist risk framing.',
      },
      {
        criterion: 'Scalability',
        score: 7.5,
        maxScore: 10,
        rationale: 'In-memory SWR + coalescing handles moderate classroom spikes well, but single-node SQLite and lack of Redis/edge caching require a straightforward Postgres/Redis upgrade for massive multi-region traffic.',
      },
      {
        criterion: 'Overall Presentation Readiness',
        score: 8.5,
        maxScore: 10,
        rationale: 'Highly competitive Top-10 shortlist contender once the demo stays tight (<2 minutes), skips technical clutter, and leads clearly with live proof + zero-fabrication differentiation.',
      },
    ],
    overallScoreText: '8.6 / 10 (68.5 / 80) — Strong Top-10 Shortlist Contender',
    verdictSummary:
      'Honest Jury Assessment: This project stands well above typical hackathon AI dashboards because every feed is real, edge cases are proven with 60 automated tests, and scientific caveats are never hidden. Keep the live demo focused on user value before diving into backend architecture, and address SQLite horizontal scaling transparently.',
    actionableUpgrades: [
      'Add React.lazy code-splitting on LightRealmEducation and DeliverablesHub to trim the ~648 kB initial client chunk below 500 kB.',
      'Rehearse the exact 2-minute live demo sequence twice with a timer so you leave 2+ minutes for sharp jury Q&A.',
      'Migrate SQLite historyStore to Turso/PostgreSQL and add Redis response caching if scaling beyond single-node classroom deployments.',
    ],
  },
};
