import fs from 'fs';
import os from 'os';
import path from 'path';
import JSZip from 'jszip';
import {
  CLOUD_DYNASTY_CSS_TOKENS,
  CLOUD_DYNASTY_JSON_TOKENS,
  EMBLEM_SVG,
  NOAA_SCALES_SVG,
  SUN_EARTH_DIAGRAM_SVG,
  SYSTEM_ARCHITECTURE_SVG,
  WORDMARK_SVG,
} from '../src/data/brandAssets.js';
import { SPACE_WEATHER_GLOSSARY, TWELVE_TEAMS_SUMMARY } from '../src/data/educationalContent.js';
import type { PackageAssetItem, PackageManifest } from '../src/types/spaceWeather.js';

interface PackageFileEntry {
  path: string;
  category: string;
  description: string;
  content: string;
}

interface SourceAllowlistItem {
  relPath: string;
  category: string;
  description: string;
}

const SOURCE_FILES_ALLOWLIST: SourceAllowlistItem[] = [
  // Root configuration & build files
  { relPath: 'package.json', category: 'App Root & Build', description: 'Node/TypeScript dependency manifest & run/test/build scripts' },
  { relPath: 'index.html', category: 'App Root & Build', description: 'SPA HTML entry point with Cloud Dynasty typography & metadata' },
  { relPath: 'tsconfig.json', category: 'App Root & Build', description: 'TypeScript compiler configuration' },
  { relPath: 'vite.config.ts', category: 'App Root & Build', description: 'Vite 8 + Tailwind v4 + React build configuration' },
  { relPath: 'metadata.json', category: 'App Root & Build', description: 'Application capability and identity manifest' },
  { relPath: '.env.example', category: 'App Root & Build', description: 'Environment variable template (no private secrets)' },
  { relPath: '.gitignore', category: 'App Root & Build', description: 'Git exclusion configuration' },
  { relPath: 'vercel.json', category: 'DevOps & CI/CD', description: 'Vercel multi-service deployment and routing configuration' },
  { relPath: 'vercel-server.ts', category: 'Backend (Node/TS)', description: 'Vercel Express service entrypoint' },
  { relPath: 'Dockerfile', category: 'DevOps & CI/CD', description: 'Production multi-stage container build running compiled dist-server/server.mjs' },
  { relPath: 'cloudbuild.yaml', category: 'DevOps & CI/CD', description: 'Google Cloud Build & Cloud Run deployment pipeline' },
  { relPath: 'deploy/cloud-run-service.yaml', category: 'DevOps & CI/CD', description: 'Declarative Cloud Run service manifest with health probes & Secret Manager' },
  { relPath: '.github/workflows/ci.yml', category: 'DevOps & CI/CD', description: 'GitHub Actions CI workflow (lint, test coverage, production build)' },
  { relPath: 'migrations/001_initial_schema.sql', category: 'Database & Persistence', description: 'SQLite schema migration for historical telemetry, events & ingestion audit logs' },
  { relPath: 'data/api-library-2026-12-08.json', category: 'Database & Persistence', description: 'Curated external API library catalog used by /api/api-catalog' },

  // Engineering Governance, Security & Evidence Docs
  { relPath: 'docs/SECURITY.md', category: 'Engineering Docs', description: 'Security controls: API-key storage, validation, rate limiting, CORS, CSP & npm audit' },
  { relPath: 'docs/reports/IMPLEMENTATION_TRACKER.md', category: 'Engineering Docs', description: 'Persistent multi-phase implementation & verification tracker' },
  { relPath: 'docs/reports/ARCHITECTURE_DECISIONS.md', category: 'Engineering Docs', description: 'Architecture Decision Records (ADRs) covering dual runtime, SQLite, containers & provenance' },
  { relPath: 'docs/reports/SCIENTIFIC_VALIDATION.md', category: 'Engineering Docs', description: 'Verified NOAA SWPC & NASA DONKI mathematical thresholds and rolling Kp methodology' },
  { relPath: 'docs/reports/SECURITY_AUDIT.md', category: 'Engineering Docs', description: 'Secret isolation, header hardening, rate limits, path confinement & SQL controls' },
  { relPath: 'docs/reports/TEST_EVIDENCE.md', category: 'Engineering Docs', description: 'Evidence-based test execution log separating verified checks from blocked environment checks' },
  { relPath: 'docs/reports/DEPLOYMENT_GUIDE.md', category: 'Engineering Docs', description: 'Local dev, compiled Node startup, Docker & FastAPI deployment instructions' },
  { relPath: 'docs/reports/CHANGELOG.md', category: 'Engineering Docs', description: 'Release changelog across v2.0.0 upgrades' },
  { relPath: 'docs/reports/ENVIRONMENT_CAPABILITY_REPORT.md', category: 'Engineering Docs', description: 'Verified sandbox/toolchain availability & workaround report' },
  { relPath: 'docs/reports/FINAL_ENGINEERING_REPORT.md', category: 'Engineering Docs', description: 'Comprehensive engineering validation & release report' },
  { relPath: 'docs/reports/FINAL_ENGINEERING_AUDIT.md', category: 'Engineering Docs', description: 'Workstream A-K final closure audit & defect resolution matrix' },
  { relPath: 'docs/reports/FINAL_TEST_RESULTS.md', category: 'Engineering Docs', description: 'Reproduced automated test, lint, build & live runtime evidence log' },
  { relPath: 'docs/reports/SECURITY_VERIFICATION_REPORT.md', category: 'Engineering Docs', description: 'Security controls verification, PoC trace & dependency audit report' },
  { relPath: 'docs/reports/GEMINI_INTEGRATION_REPORT.md', category: 'Engineering Docs', description: 'Gemini SDK, grounding, schema & fallback verification report' },
  { relPath: 'docs/reports/DEPLOYMENT_VERIFICATION_REPORT.md', category: 'Engineering Docs', description: 'Production Node bundle, SQLite persistence, Docker & CI/CD audit report' },
  { relPath: 'docs/reports/FINAL_CHANGELOG.md', category: 'Engineering Docs', description: 'Chronological release changelog' },
  { relPath: 'docs/reports/REMAINING_BLOCKERS.md', category: 'Engineering Docs', description: 'Environment-blocked verification scope and remediation steps' },
  { relPath: 'docs/reports/walkthrough.md', category: 'Engineering Docs', description: 'Security summary and end-to-end verification walkthrough' },
  { relPath: 'ACCESSIBILITY_AUDIT.md', category: 'Engineering Docs', description: 'WCAG 2.2 AA & axe-core accessibility compliance audit report' },

  // Express / TypeScript Backend
  { relPath: 'server.ts', category: 'Backend (Node/TS)', description: 'Full-stack Express + Vite server entry point with REST APIs, headers, rate limits & shutdown' },
  { relPath: 'server/scientificEngine.ts', category: 'Backend (Node/TS)', description: 'Pure NOAA SWPC R/S/G classifiers & strict rolling 24h UTC Kp engine' },
  { relPath: 'server/historyStore.ts', category: 'Backend (Node/TS)', description: 'Node 22 built-in SQLite WAL historical store with provenance enforcement & retention pruning' },
  { relPath: 'server/spaceWeatherService.ts', category: 'Backend (Node/TS)', description: '6-feed NOAA SWPC/GOES & NASA DONKI ETL pipeline with retries & strict provenance' },
  { relPath: 'server/geminiExplainer.ts', category: 'Backend (Node/TS)', description: 'Multi-model Gemini + OpenAI-free router with cache, cooldowns & verified fallback' },
  { relPath: 'server/logicDesignEngine.ts', category: 'Digital Logic & RTL', description: 'Formal Boolean alert gates, 5-state FSM & TMR majority voter engine' },
  { relPath: 'server/apiCatalog.ts', category: 'Backend (Node/TS)', description: 'External API library catalog classifier and relevance filter' },
  { relPath: 'server/auroraConditions.ts', category: 'Backend (Node/TS)', description: 'Kp auroral boundary heuristic and Open-Meteo cloud cover evaluator' },
  { relPath: 'server/catalogRoutes.ts', category: 'Backend (Node/TS)', description: 'Express route registration for models, catalog, aurora, and local LLM' },
  { relPath: 'server/localLlmClient.ts', category: 'Backend (Node/TS)', description: 'SSRF-guarded local OpenAI-compatible open-weight LLM client' },
  { relPath: 'server/modelRegistry.ts', category: 'Backend (Node/TS)', description: 'Verified open-weight model registry and host-memory recommender' },
  { relPath: 'server/packageBuilder.ts', category: 'Backend (Node/TS)', description: 'Reproducible ZIP archive & manifest builder' },
  { relPath: 'server/buildPackageCli.ts', category: 'Backend (Node/TS)', description: 'CLI build script pre-generating deliverable ZIP & manifest' },
  { relPath: 'server/pitchDeckContent.ts', category: 'Backend (Node/TS)', description: 'Structured executive presentation script, Q&A playbook & scorecard content' },
  { relPath: 'server/pitchDeckPdf.ts', category: 'Backend (Node/TS)', description: 'PIN-gated server-side PDFKit generator for the Cloud Dynasty pitch deck' },

  // Frontend React + TypeScript Source
  { relPath: 'src/main.tsx', category: 'Frontend (React/TS)', description: 'React 19 client mount entry point' },
  { relPath: 'src/App.tsx', category: 'Frontend (React/TS)', description: 'Main Cloud Dynasty Observatory SPA with epistemic card tagging & auto-refresh' },
  { relPath: 'src/index.css', category: 'Frontend (React/TS)', description: 'Tailwind CSS v4 & Cloud Dynasty CSS tokens with WCAG focus rings' },
  { relPath: 'src/types/spaceWeather.ts', category: 'Frontend (React/TS)', description: 'Shared TypeScript interfaces for provenance, GOES telemetry, dataset health & history' },
  { relPath: 'src/data/brandAssets.ts', category: 'Frontend (React/TS)', description: 'Vector SVG brand marks, schematics & token exports' },
  { relPath: 'src/data/educationalContent.ts', category: 'Frontend (React/TS)', description: 'Glossary and classroom quiz educational content' },
  { relPath: 'src/components/DatasetHealthPanel.tsx', category: 'Frontend (React/TS)', description: 'Per-dataset upstream health, freshness, units, provenance & SQLite archive table' },
  { relPath: 'src/components/ObservatoryCharts.tsx', category: 'Frontend (React/TS)', description: 'Interactive L1 solar wind, Kp index, GOES X-ray & GOES proton SVG visualizations' },
  { relPath: 'src/components/EventTimeline.tsx', category: 'Frontend (React/TS)', description: 'Filterable solar flare, CME, geomagnetic & NOAA bulletin timeline with provenance' },
  { relPath: 'src/components/AiExplainerPanel.tsx', category: 'Frontend (React/TS)', description: 'Responsible AI briefing & 4-domain technology impact matrix' },
  { relPath: 'src/components/LightRealmEducation.tsx', category: 'Frontend (React/TS)', description: 'Eternal Ivory contrast classroom simulator, glossary & quiz' },
  { relPath: 'src/components/AuroraParticleField.tsx', category: 'Frontend (React/TS)', description: 'Compositor-friendly aurora glow & animated solar particle backdrop' },
  { relPath: 'src/components/InteractiveSunEarthExplorer.tsx', category: 'Frontend (React/TS)', description: 'Interactive 5-node Sun-to-Earth propagation physics explorer' },
  { relPath: 'src/components/LiveSkyWeatherPanel.tsx', category: 'Frontend (React/TS)', description: 'Live Open-Meteo surface weather & NOAA Kp aurora visibility evaluator' },
  { relPath: 'src/components/SolarVisualObservatory.tsx', category: 'Frontend (React/TS)', description: 'Live NOAA GOES SUVI EUV solar disk & Ovation auroral oval imagery viewer' },
  { relPath: 'src/components/VisitorGuideDeck.tsx', category: 'Frontend (React/TS)', description: 'Visitor persona brief, plain-language summary & verified telemetry export hub' },

  // Python FastAPI Implementation
  { relPath: 'backend-fastapi/main.py', category: 'Backend (FastAPI)', description: 'Functional Python FastAPI service with /api/health, /api/space-weather, /api/explain' },
  { relPath: 'backend-fastapi/models.py', category: 'Backend (FastAPI)', description: 'Pydantic v2 telemetry, DatasetHealth, GOES X-ray/proton & ProvenanceTag schemas' },
  { relPath: 'backend-fastapi/scientific_engine.py', category: 'Backend (FastAPI)', description: 'Python parity module for NOAA R/S/G classifiers & rolling 24h UTC Kp calculation' },
  { relPath: 'backend-fastapi/swpc_donki_client.py', category: 'Backend (FastAPI)', description: 'Async httpx 6-feed NOAA SWPC/GOES & NASA DONKI ETL client with retries & SAMPLE fallback' },
  { relPath: 'backend-fastapi/gemini_explainer.py', category: 'Backend (FastAPI)', description: 'Python google-genai & OpenAI-free multi-model router + verified fallback' },
  { relPath: 'backend-fastapi/logic_design_engine.py', category: 'Digital Logic & RTL', description: 'Python FastAPI parity module for Boolean gates, FSM & TMR voter' },
  { relPath: 'backend-fastapi/requirements.txt', category: 'Backend (FastAPI)', description: 'FastAPI, httpx, Pydantic & pytest dependency manifest' },
  { relPath: 'backend-fastapi/test_api.py', category: 'Tests', description: 'Pytest suite for FastAPI health, GOES thresholds, rolling Kp & explain contracts' },

  // Hardware RTL
  { relPath: 'hardware/space_weather_alert_fsm.v', category: 'Digital Logic & RTL', description: 'Synthesizable Verilog-2001 RTL implementing Space Weather FSM & TMR Majority Voter' },

  // Executable Automated Tests
  { relPath: 'tests/scientificEngine.test.ts', category: 'Tests', description: 'Unit tests for GOES X-ray/proton thresholds and rolling 24h UTC Kp window boundaries' },
  { relPath: 'tests/logicDesignEngine.test.ts', category: 'Tests', description: 'Exhaustive formal truth-table proof over all 32 combinational + 8 TMR vectors' },
  { relPath: 'tests/historyStore.test.ts', category: 'Tests', description: 'SQLite migration, deduplication, restart persistence, retention & SAMPLE-rejection tests' },
  { relPath: 'tests/ingestionResilience.test.ts', category: 'Tests', description: 'Upstream fault-injection tests (timeout, 429, 5xx, malformed JSON, stale & partial feeds)' },
  { relPath: 'tests/aiEvaluation.test.ts', category: 'Tests', description: 'Responsible AI evaluation, GPS refusal guardrails & payload schema test suite' },
  { relPath: 'tests/apiIntegration.test.ts', category: 'Tests', description: 'Real HTTP integration, CORS, proxy-aware rate-limit, CSP & compiled startup tests' },
  { relPath: 'tests/spaceWeather.test.ts', category: 'Tests', description: 'Automated Node/tsx tests for 6-feed ETL normalization & AI impact contract' },
  { relPath: 'tests/packageIntegrity.test.ts', category: 'Tests', description: 'Automated ZIP reproducibility & secret-hygiene verification test' },
  { relPath: 'tests/apiCatalog.test.ts', category: 'Tests', description: 'API catalog normalization and relevance classification tests' },
  { relPath: 'tests/auroraConditions.test.ts', category: 'Tests', description: 'Aurora viewing heuristic and coordinate validation tests' },
  { relPath: 'tests/e2eIntegration.test.ts', category: 'Tests', description: 'End-to-end telemetry, logic, catalog, aurora, and local LLM HTTP tests' },
  { relPath: 'tests/localLlmClient.test.ts', category: 'Tests', description: 'Local LLM SSRF, reasoning-tag stripping, and Kp grounding guard tests' },
  { relPath: 'tests/modelRegistry.test.ts', category: 'Tests', description: 'Open-weight model registry and hardware recommendation tests' },
  { relPath: 'tests/noaaSchemaContract.test.ts', category: 'Tests', description: 'Real NOAA 2026 JSON schema and sentinel contract tests' },
  { relPath: 'tests/browserAccessibility.test.ts', category: 'Tests', description: 'JSDOM UI flow & axe-core accessibility compliance tests' },
  { relPath: 'tests/accessibilityAudit.test.ts', category: 'Tests', description: 'Static WCAG 2.2 landmark, focus-visible, contrast & safe-rendering tests' },
  { relPath: 'tests/apiKeysSecurity.test.ts', category: 'Tests', description: 'API key secret isolation, error redaction & Upstash limiter tests' },
  { relPath: 'tests/securityHardening.test.ts', category: 'Tests', description: 'HTTP security header, query bounds & input validation integration tests' },
  { relPath: 'tests/pitchDeckPdf.test.ts', category: 'Tests', description: 'PIN verification, server-side PDF output & frontend isolation tests' },
];

function readWorkspaceSourceFiles(): PackageFileEntry[] {
  const rootDir = path.resolve(process.cwd());
  const entries: PackageFileEntry[] = [];

  for (const item of SOURCE_FILES_ALLOWLIST) {
    const resolved = path.resolve(rootDir, item.relPath);
    if (!resolved.startsWith(rootDir + path.sep)) {
      throw new Error(`Unsafe path outside workspace root: ${item.relPath}`);
    }
    if (!fs.existsSync(resolved)) {
      continue;
    }
    const content = fs.readFileSync(resolved, 'utf8');
    entries.push({
      path: item.relPath,
      category: item.category,
      description: item.description,
      content,
    });
  }

  return entries;
}

function buildArchitectureDocsEntries(): PackageFileEntry[] {
  const prefix = 'docs/cloud-dynasty-architecture';

  const brandConstitution = `# CLOUD DYNASTY — BRAND & DESIGN CONSTITUTION

**Tagline:** Beyond Boundaries, Beyond Time.  
**Brand Signature:** Built on Vision, United by Purpose, Defined by Infinity.  
**Brand Philosophy:** Infinite Possibilities, One Eternal Dynasty.  
**Visual Direction:** Hybrid Eternal (Celestial Sovereignty · Royal Imperial · Infinite Future)

---

## 01. Core Design Philosophy
1. **Eternal** — Timeless editorial restraint, independent of fleeting UI trends.
2. **Celestial** — Deep obsidian space depth balanced with luminous ivory clarity.
3. **Sovereign** — Precision hierarchy, confident whitespace, hairline borders.
4. **Intelligent** — Verifiable scientific rigor paired with accessible clarity.

## 02. The Celestial Sovereignty Palette
| Token | Name | HEX | Semantic Role |
|---|---|---|---|
| \`--cd-black\` | Infinite Black | \`#030509\` | Primary obsidian canvas (60% budget) |
| \`--cd-midnight\` | Midnight Navy | \`#080F1D\` | Glass cards & observatory surfaces (30% budget) |
| \`--cd-surface\` | Surface Slate | \`#101827\` | Elevated telemetry cards |
| \`--cd-ivory\` | Eternal Ivory | \`#F4F3EF\` | Primary headings & Light Realm canvas |
| \`--cd-silver\` | Cloud Silver | \`#D9E0E8\` | Secondary readable prose |
| \`--cd-platinum\` | Royal Platinum | \`#AAB7C8\` | Technical dividers & subtle highlights |
| \`--cd-gold\` | Dynasty Gold | \`#C8A96B\` | Selective prestige accent (10% budget) |
| \`--cd-blue\` | Cosmic Blue | \`#315D91\` | Ionospheric / solar wind telemetry |
| \`--cd-violet\` | Nebula Violet | \`#6550A0\` | Geomagnetic storm indicators |

## 03. Typography Voice (2+1 System)
- **Primary Headings:** Cormorant Garamond (Editorial serif authority)
- **Body Prose:** Manrope (High-legibility geometric humanist sans)
- **Telemetry & Monospace:** IBM Plex Mono with \`font-variant-numeric: tabular-nums\`

## 04. The Seven Pillars Architecture
1. **01 · The Entrance** — Hero & real-time NOAA Space Weather Scale summary
2. **02 · The Identity** — Scientific foundation & telemetry overview
3. **03 · The Empire** — Unified 12-team ecosystem & live NASA/NOAA event feed
4. **04 · The Creation** — Gemini Responsible AI Explanation & Technology Impact Studio
5. **05 · The Vision (Light Realm)** — Eternal Ivory contrast educational observatory, glossary & quiz
6. **06 · The Legacy** — Statistical analytics, historical baselines & architectural blueprints
7. **07 · The Connection** — Final deliverables, reproducible ZIP package & institutional footer
`;

  const teamCharterMd = `# CLOUD DYNASTY — 12-TEAM ARCHITECTURE & RACI MATRIX

## User-Provided Teams & Capabilities
${TWELVE_TEAMS_SUMMARY.map(
  (t) => `### ${t.id} — ${t.name}
- **Objective:** ${t.objective}
- **Assigned Roles:** ${t.roles.join(', ')}
- **Primary Deliverable:** ${t.keyDeliverable}
- **Status:** ${t.status}
`
).join('\n')}

## Dynamic Role Discovery (Recommended Specialist Additions)
In addition to the user-provided 12-team roster, Cloud Dynasty UIA identified three specialist roles that materially strengthen scientific, operational, and accessibility integrity:
1. **Ionospheric Scintillation Modeling Specialist** *(Recommended under Team 01 & Team 05)* — Clarifies L-band GPS/GNSS phase vs amplitude scintillation across equatorial and high-latitude zones.
2. **Heliophysics Responsible-AI Ethics Reviewer** *(Recommended under Team 04 & Team 10)* — Audits AI summaries against NOAA/NASA communication policies to prevent overstated outage claims.
3. **WCAG 2.2 Accessibility & Color-Blind Telemetry Auditor** *(Recommended under Team 07 & Team 09)* — Ensures R/S/G severity levels are never communicated by color alone.

## RACI Responsibility Matrix
| Workstream | Owner (A/R) | Consulted (C) | Validated By (I/Q) |
|---|---|---|---|
| Scientific Knowledge Base & Scales | Team 01 | Team 11, Team 04 | Team 09 |
| NASA DONKI & NOAA SWPC ETL | Team 02 | Team 03, Team 01 | Team 09 |
| REST API & Cache Architecture | Team 03 | Team 02, Team 10 | Team 09 |
| Gemini Explanation & Fallback Engine | Team 04 | Team 01, Team 10 | Team 09 |
| Analytics & Descriptive Statistics | Team 05 | Team 01, Team 02 | Team 09 |
| Observatory UI & Brand System | Team 06 & Team 07 | Team 11, Team 05 | Team 09 |
| Containerization, CI/CD & Security | Team 08 & Team 10 | Team 03, Team 12 | Team 09 |
`;

  const knowledgeGraphMmd = `graph TD
  UIA[Cloud Dynasty UIA Masterplan] --> T01[Team 01: Space Science]
  UIA --> T02[Team 02: Data Engineering]
  UIA --> T03[Team 03: Backend APIs]
  UIA --> T04[Team 04: Gemini Explainer]
  UIA --> T05[Team 05: Space Analytics]
  UIA --> T06[Team 06: React Dashboard]
  UIA --> T07[Team 07: Brand & Design System]
  UIA --> T08[Team 08: Cloud & DevOps]
  UIA --> T09[Team 09: QA & Testing]
  UIA --> T10[Team 10: Security & Compliance]
  UIA --> T11[Team 06/11: Education Studio]
  UIA --> T12[Team 12: Product Architecture]
  UIA --> T13[Team 13: Advanced Master Logic Design]

  NASA[NASA DONKI API] --> T02
  NOAA[NOAA SWPC Feeds] --> T02
  T02 --> T03
  T01 --> T04
  T01 --> T11
  T03 --> T04
  T03 --> T05
  T03 --> T06
  T07 --> T06
  T04 --> T06
  T05 --> T06
  T11 --> T06
  T10 --> T03
  T09 --> T06
`;

  const scientificFoundationMd = `# SCIENTIFIC FOUNDATION & EDUCATIONAL GLOSSARY (TEAM 01 & TEAM 11)

## Verified NOAA Space Weather Scales
- **R1–R5 (Radio Blackouts):** Driven by solar X-ray flares (M1 to X20+). Affect sunlit-side HF (3–30 MHz) radio propagation and low-frequency navigation.
- **S1–S5 (Solar Radiation Storms):** Driven by >=10 MeV energetic solar proton flux (10 to 100,000 pfu). Affect polar HF radio, high-altitude polar aviation routes, and spacecraft electronics.
- **G1–G5 (Geomagnetic Storms):** Driven by global geomagnetic field disturbances measured by the 3-hour Planetary Kp index (Kp 5 to Kp 9). Influence high-latitude voltage regulation, LEO orbital drag, and auroral visibility.

## Responsible Scientific Communication Rules
1. Always preserve original UTC timestamps, spacecraft/source attribution (NASA DONKI / NOAA SWPC), and official scale designations.
2. Separate **observed measurements** from **official forecasts** and **AI-generated educational summaries**.
3. Never predict localized city power blackouts, individual device GPS failures, or surface human health effects.

## Verified Glossary
${SPACE_WEATHER_GLOSSARY.map(
  (g) => `### ${g.term} (${g.symbol}) — ${g.level}
- **Definition:** ${g.definition}
- **Earth & Technology Interaction:** ${g.earthInteraction}
`
).join('\n')}
`;

  const openApiYaml = `openapi: 3.1.0
info:
  title: Cloud Dynasty Space Weather Intelligence API
  version: 1.0.0
  description: Unified REST API for NASA DONKI & NOAA SWPC telemetry, descriptive analytics, grounded Gemini explanations, and project deliverable packaging.
servers:
  - url: /api
paths:
  /health:
    get:
      summary: Service health & uptime status
      responses:
        '200':
          description: Service nominal
  /space-weather:
    get:
      summary: Retrieve 6-feed normalized NOAA/GOES/DONKI telemetry, provenance health, rolling 24h Kp & analytics
      parameters:
        - in: query
          name: refresh
          schema:
            type: string
            enum: ['true', 'false']
      responses:
        '200':
          description: Normalized SpaceWeatherSnapshot payload
  /history:
    get:
      summary: Query persisted SQLite observed historical telemetry & event records
      parameters:
        - in: query
          name: limit
          schema:
            type: integer
            default: 48
      responses:
        '200':
          description: Persisted SQLite history summary and recent records
  /explain:
    post:
      summary: Generate responsible scientific & technology-impact explanation via Gemini or verified fallback
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              properties:
                eventId:
                  type: string
                question:
                  type: string
                audienceLevel:
                  type: string
                  enum: [beginner, intermediate, advanced]
      responses:
        '200':
          description: Grounded ExplanationResponse object
  /package/manifest:
    get:
      summary: Inspect Cloud Dynasty deliverable ZIP manifest
      responses:
        '200':
          description: Package manifest metadata
  /package/download:
    get:
      summary: Download verified Cloud Dynasty complete project ZIP archive
      responses:
        '200':
          description: Binary application/zip stream
`;

  const sampleDonkiEvents = JSON.stringify(
    {
      attribution: 'NASA CCMC Space Weather Database Of Notifications, Knowledge, Information (DONKI)',
      license_note: 'Public NASA Open Science reference records preserved with original timestamps.',
      events: [
        {
          id: '2024-05-14T16:46:00-FLR-001',
          category: 'FLR',
          classType: 'X8.7',
          activeRegionNum: 13664,
          beginTime: '2024-05-14T16:46:00Z',
          peakTime: '2024-05-14T16:51:00Z',
          sourceLocation: 'S18W89',
        },
        {
          id: '2024-05-10T06:54:00-CME-001',
          category: 'CME',
          speedKms: 1450,
          type: 'Halo',
          beginTime: '2024-05-10T06:54:00Z',
          sourceLocation: 'S18W17',
        },
      ],
    },
    null,
    2
  );

  const sampleNoaaScales = JSON.stringify(
    {
      attribution: 'NOAA Space Weather Prediction Center (SWPC)',
      scales: {
        R: { min: 0, max: 5, metric: 'GOES X-ray peak flux (W/m^2)' },
        S: { min: 0, max: 5, metric: '>=10 MeV proton flux (pfu)' },
        G: { min: 0, max: 5, metric: 'Planetary Kp index (Kp 5 to Kp 9)' },
      },
    },
    null,
    2
  );

  const responsibleAiSpec = `# RESPONSIBLE AI & GEMINI EXPLANATION SPECIFICATION (TEAM 04)

## Grounding & Safety Rules
1. **Server-Side Execution Only:** All \`@google/genai\` / \`google-genai\` SDK calls execute exclusively inside \`server/geminiExplainer.ts\` (and \`backend-fastapi/gemini_explainer.py\`) using \`process.env.GEMINI_API_KEY\`.
2. **Model Selection:** \`gemini-4-hydrogen\` with \`responseMimeType: "application/json"\` and deterministic \`responseSchema\`.
3. **Zero Fabrication:** The prompt injects the exact JSON record from NASA DONKI / NOAA SWPC. The model is explicitly prohibited from inventing timestamps, Kp indices, flare classes, or operational forecasts.
4. **Distinction of Epistemic Categories:** Every response contains separate fields for \`plainLanguageSummary\`, \`scientificMechanism\`, \`observedVsForecast\`, \`technologyImpacts\`, and \`uncertaintyAndLimits\`.
5. **Transparent Fallback:** If \`GEMINI_API_KEY\` is unset or an upstream error occurs, the backend invokes the verified fallback and tags \`mode: "verified-fallback"\` with an explicit \`aiNotice\`.
`;

  const securityAuditMd = `# SECURITY, PRIVACY & COMPLIANCE AUDIT (TEAM 10)

## Verified Safeguards
1. **Secret Isolation:** \`GEMINI_API_KEY\` and optional \`NASA_API_KEY\` exist solely in server \`process.env\` and are excluded from browser bundles and the deliverable ZIP archive.
2. **Allowlisted Outbound Requests:** Backend telemetry ingestion exclusively queries hardcoded \`services.swpc.noaa.gov\` and \`api.nasa.gov\` HTTPS endpoints with \`AbortController\` / \`httpx\` timeouts (5.5s).
3. **Path Confinement in ZIP Builder:** \`server/packageBuilder.ts\` reads strictly from an explicit allowlist of workspace paths and verifies \`resolved.startsWith(rootDir + path.sep)\`.
4. **Input Validation & Safe Rendering:** \`POST /api/explain\` clamps question length and enforces strict enum validation; React JSX text binding is used without \`dangerouslySetInnerHTML\`.
`;

  const qaMatrixMd = `# EVIDENCE-BASED QA & VERIFICATION REPORT (TEAM 09)

## Verification Methodology
This matrix strictly separates checks executed in the build workspace from external runtime checks requiring Docker or Python virtual environments.

| Check ID | Scope | Reproduction Command | Verification Scope |
|---|---|---|---|
| QA-01 | ETL Normalization, Analytics & AI Impact Schema | \`npm test\` (\`tests/spaceWeather.test.ts\`) | Executed locally with Node/tsx test runner |
| QA-02 | Complete Reproducible ZIP & Secret Hygiene | \`npm test\` (\`tests/packageIntegrity.test.ts\`) | Executed locally; verifies all source, tests, FastAPI & docs exist inside ZIP |
| QA-03 | TypeScript Strict Typecheck | \`npm run lint\` (\`tsc --noEmit\`) | Executed locally across frontend, server, and tests |
| QA-04 | Production Frontend Bundle | \`npm run build\` (\`vite build\`) | Executed locally; compiles React + Tailwind v4 into \`dist/\` |
| QA-05 | FastAPI Python Unit Tests | \`cd backend-fastapi && pytest\` | Runnable externally in Python 3.11+ environment (not executed where Python/FastAPI venv is absent) |
| QA-06 | Container Build | \`docker build -t cloud-dynasty-space-weather .\` | Runnable externally on a host with Docker daemon running |
`;

  const masterplanMd = `# CLOUD DYNASTY UNIVERSAL INTELLIGENCE ARCHITECTURE (CD-UIA)
## 20-Part Project Masterplan — Space Weather Intelligence Observatory

### PART 01 — EXECUTIVE SUMMARY
Cloud Dynasty Space Weather Intelligence combines a complete full-stack production implementation (React 19 + TypeScript + Vite 8 + Express + Python FastAPI parity service + automated test suite) with the Cloud Dynasty Master Brand & 12-Team Architecture.

### PART 02–06 — PROJECT UNDERSTANDING, 12 TEAMS & ROLE DISCOVERY
All 12 Teams coordinate end-to-end across science, ETL, backend APIs, responsible Gemini briefings, analytics, UI/UX, DevOps, QA, security, education, and product management, supported by three discovered specialist roles (Ionospheric Scintillation Modeling Specialist, Heliophysics Responsible-AI Ethics Reviewer, WCAG 2.2 Telemetry Auditor).

### PART 07–12 — SYSTEM ARCHITECTURE, INNOVATION LAB & SIMULATION LAB
- **Parallel Workstream A:** Live NOAA SWPC & NASA DONKI ingestion with 5-minute TTL cache and Solar Cycle 25 fallback archive.
- **Parallel Workstream B:** Grounded Gemini explanation engine + Eternal Ivory Light Realm classroom simulator & quiz.
- **Resilience Simulations:** Covers NASA \`DEMO_KEY\` rate limits (429), SWPC timeouts (5.5s abort), missing \`GEMINI_API_KEY\` fallback transparency, and concurrent classroom load caching.

### PART 13–20 — REPRODUCIBLE DELIVERY & ROADMAP
- **Phase 1 (Implemented in This Archive):** Complete runnable Node/TS/React application, Python FastAPI parity backend, root \`Dockerfile\`, GitHub Actions CI/CD, executable \`tests/\` suite, and full Cloud Dynasty architectural & SVG asset library.
- **Phase 2 (Roadmap):** Persistent TimescaleDB historical archive, multi-region edge caching, and WSA-Enlil 3D solar wind cone visualization.
`;

  const readmeMd = `# Cloud Dynasty — Space Weather Intelligence (Complete Reproducible Project)

**Tagline:** Beyond Boundaries, Beyond Time.  
**Signature:** Built on Vision, United by Purpose, Defined by Infinity.

## Quick Start (Primary Node.js / TypeScript Full-Stack Runtime)
\`\`\`bash
cp .env.example .env
# Optional: set GEMINI_API_KEY and NASA_API_KEY in .env
npm install
npm run lint
npm test
npm run build
# Development server (Vite HMR + Express):
npm run dev
# Production server (compiled bundle):
NODE_ENV=production npm start
\`\`\`
Open \`http://localhost:3000\`.

## Alternative Backend Parity Runtime (Python FastAPI)
\`\`\`bash
cd backend-fastapi
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
pytest
uvicorn main:app --reload --port 8000
\`\`\`

## Container Deployment
\`\`\`bash
docker build -t cloud-dynasty-space-weather .
docker run -p 3000:3000 -e GEMINI_API_KEY=your_key cloud-dynasty-space-weather
\`\`\`

## Repository Structure
- \`src/\` — Complete React 19 + TypeScript + Tailwind CSS v4 frontend observatory & Light Realm UI
- \`server.ts\` & \`server/\` — Express API server, NOAA SWPC & NASA DONKI ETL pipeline, Gemini explainer & ZIP packager
- \`backend-fastapi/\` — Functional Python FastAPI + Pydantic v2 + httpx implementation & pytest suite
- \`tests/\` — Executable automated tests (\`npm test\`) verifying telemetry, AI fallback schema, and ZIP integrity
- \`docs/cloud-dynasty-architecture/\` — Complete Cloud Dynasty Master Brand, SVG Design Assets, 12-Team RACI, OpenAPI & Masterplan
- \`IMPLEMENTATION_TRACKER.md\` — Persistent phase-by-phase implementation & verification status
`;

  return [
    { path: 'README.md', category: 'Overview', description: 'Complete setup, test, FastAPI, and Docker execution guide', content: readmeMd },
    { path: `${prefix}/00-BRAND-IDENTITY/CLOUD_DYNASTY_BRAND_CONSTITUTION.md`, category: 'Brand & Design Docs', description: 'Celestial Sovereignty philosophy, palette, typography & Seven Pillars spec', content: brandConstitution },
    { path: `${prefix}/00-BRAND-IDENTITY/design-tokens.css`, category: 'Brand & Design Docs', description: 'Permanent :root CSS custom properties for Cloud Dynasty surfaces', content: CLOUD_DYNASTY_CSS_TOKENS },
    { path: `${prefix}/00-BRAND-IDENTITY/design-tokens.json`, category: 'Brand & Design Docs', description: 'Structured JSON design tokens for cross-platform UI alignment', content: JSON.stringify(CLOUD_DYNASTY_JSON_TOKENS, null, 2) },
    { path: `${prefix}/01-DESIGN-ASSETS/svg/cloud-dynasty-emblem.svg`, category: 'Vector Design Assets', description: 'Original Cloud Dynasty celestial compass & orbital rings emblem SVG', content: EMBLEM_SVG },
    { path: `${prefix}/01-DESIGN-ASSETS/svg/cloud-dynasty-wordmark.svg`, category: 'Vector Design Assets', description: 'Silver-ivory editorial Cloud Dynasty wordmark lockup SVG', content: WORDMARK_SVG },
    { path: `${prefix}/01-DESIGN-ASSETS/svg/sun-earth-magnetosphere-diagram.svg`, category: 'Vector Design Assets', description: 'Educational Sun-L1-Magnetosphere-Ionosphere interaction vector diagram', content: SUN_EARTH_DIAGRAM_SVG },
    { path: `${prefix}/01-DESIGN-ASSETS/svg/noaa-rsg-scales-matrix.svg`, category: 'Vector Design Assets', description: 'NOAA R (Radio), S (Radiation), and G (Geomagnetic) visual scale sheet SVG', content: NOAA_SCALES_SVG },
    { path: `${prefix}/01-DESIGN-ASSETS/svg/system-architecture-diagram.svg`, category: 'Vector Design Assets', description: 'End-to-end 12-team data ingestion, Gemini AI & observatory architecture SVG', content: SYSTEM_ARCHITECTURE_SVG },
    { path: `${prefix}/02-TEAM-ARCHITECTURE/12_TEAM_CHARTER_AND_RACI.md`, category: 'Team Governance', description: 'All 12 teams, discovered specialist roles & cross-team RACI matrix', content: teamCharterMd },
    { path: `${prefix}/02-TEAM-ARCHITECTURE/KNOWLEDGE_GRAPH.mmd`, category: 'Team Governance', description: 'Editable Mermaid dependency graph linking data feeds, teams & modules', content: knowledgeGraphMmd },
    { path: `${prefix}/03-SPACE-SCIENCE/SCIENTIFIC_FOUNDATION_AND_GLOSSARY.md`, category: 'Space Science', description: 'NOAA R/S/G taxonomy, communication rules & multi-level glossary', content: scientificFoundationMd },
    { path: `${prefix}/04-DATA-AND-BACKEND/openapi-spec.yaml`, category: 'API Specification', description: 'OpenAPI 3.1 contract for telemetry, AI briefing & package endpoints', content: openApiYaml },
    { path: `${prefix}/04-DATA-AND-BACKEND/sample-datasets/donki-reference-events.json`, category: 'Sample Datasets', description: 'Verified NASA DONKI reference flare & CME dataset', content: sampleDonkiEvents },
    { path: `${prefix}/04-DATA-AND-BACKEND/sample-datasets/noaa-scales-reference.json`, category: 'Sample Datasets', description: 'Official NOAA Space Weather Scales threshold reference', content: sampleNoaaScales },
    { path: `${prefix}/05-AI-ENGINEERING/RESPONSIBLE_AI_PROMPT_SPEC.md`, category: 'AI Engineering', description: 'Gemini grounding instructions, structured schema rules & fallback protocol', content: responsibleAiSpec },
    { path: `${prefix}/06-DEVOPS-AND-SECURITY/SECURITY_AND_COMPLIANCE_AUDIT.md`, category: 'Security & QA Docs', description: 'Team 10 security controls, secret boundaries & path-confinement rules', content: securityAuditMd },
    { path: `${prefix}/06-DEVOPS-AND-SECURITY/QA_VERIFICATION_MATRIX.md`, category: 'Security & QA Docs', description: 'Evidence-based QA matrix separating executed vs external checks', content: qaMatrixMd },
    { path: `${prefix}/07-PRODUCT-AND-ROADMAP/ARCHITECTURE_AND_PROJECT_MASTERPLAN.md`, category: 'Product Masterplan', description: 'Complete 20-part Cloud Dynasty UIA blueprint, Innovation & Simulation Labs', content: masterplanMd },
  ];
}

let cachedZipBuffer: Buffer | null = null;
let cachedManifest: PackageManifest | null = null;
let inFlightPackagePromise: Promise<{ buffer: Buffer; manifest: PackageManifest }> | null = null;

export async function buildDeliverablePackage(): Promise<{
  buffer: Buffer;
  manifest: PackageManifest;
  outputPath: string;
}> {
  const sourceEntries = readWorkspaceSourceFiles();
  const docEntries = buildArchitectureDocsEntries();

  // Deduplicate by path (source entries take precedence if overlapping)
  const seen = new Set<string>();
  const allEntries: PackageFileEntry[] = [];
  for (const entry of [...sourceEntries, ...docEntries]) {
    if (seen.has(entry.path)) continue;
    seen.add(entry.path);
    allEntries.push(entry);
  }

  const zip = new JSZip();
  const items: PackageAssetItem[] = [];

  for (const entry of allEntries) {
    zip.file(entry.path, entry.content);
    items.push({
      path: entry.path,
      category: entry.category,
      description: entry.description,
      sizeBytes: Buffer.byteLength(entry.content, 'utf8'),
    });
  }

  const buffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  const writePublic = process.env.WRITE_DOWNLOAD_ARTIFACTS === 'true';
  const outputDir = writePublic
    ? path.resolve(process.cwd(), 'public', 'downloads')
    : path.join(os.tmpdir(), 'cloud-dynasty-downloads');
  const filename = 'cloud-dynasty-space-weather-package.zip';
  const outputPath = path.join(outputDir, filename);

  const manifest: PackageManifest = {
    filename,
    downloadUrl: '/api/package/download',
    generatedAtUtc: new Date().toISOString(),
    totalFiles: items.length,
    totalSizeBytes: buffer.length,
    items,
  };

  try {
    fs.mkdirSync(outputDir, { recursive: true });
    fs.writeFileSync(outputPath, buffer);
    fs.writeFileSync(path.join(outputDir, 'package-manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code !== 'EROFS' && code !== 'EACCES') {
      throw err;
    }
  }

  cachedZipBuffer = buffer;
  cachedManifest = manifest;

  return { buffer, manifest, outputPath };
}

export async function getDeliverablePackage(): Promise<{
  buffer: Buffer;
  manifest: PackageManifest;
}> {
  if (cachedZipBuffer && cachedManifest) {
    return { buffer: cachedZipBuffer, manifest: cachedManifest };
  }

  // In lean production containers (where src/tests are omitted), serve prebuilt ZIP & manifest directly
  if (process.env.NODE_ENV === 'production') {
    const outputDir = path.resolve(process.cwd(), 'public', 'downloads');
    const zipPath = path.join(outputDir, 'cloud-dynasty-space-weather-package.zip');
    const manifestPath = path.join(outputDir, 'package-manifest.json');
    if (fs.existsSync(zipPath) && fs.existsSync(manifestPath)) {
      cachedZipBuffer = fs.readFileSync(zipPath);
      cachedManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as PackageManifest;
      return { buffer: cachedZipBuffer, manifest: cachedManifest };
    }
  }

  if (inFlightPackagePromise) {
    return inFlightPackagePromise;
  }

  inFlightPackagePromise = buildDeliverablePackage()
    .then((built) => ({ buffer: built.buffer, manifest: built.manifest }))
    .finally(() => {
      inFlightPackagePromise = null;
    });

  return inFlightPackagePromise;
}
