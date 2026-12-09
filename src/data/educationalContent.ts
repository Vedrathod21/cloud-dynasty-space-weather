export interface GlossaryEntry {
  term: string;
  symbol: string;
  level: 'Beginner' | 'Intermediate' | 'Advanced';
  definition: string;
  earthInteraction: string;
}

export interface QuizQuestion {
  id: string;
  concept: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  glossaryTerm: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface TeamCharter {
  id: string;
  name: string;
  objective: string;
  roles: string[];
  keyDeliverable: string;
  status: string;
}

export const SPACE_WEATHER_GLOSSARY: GlossaryEntry[] = [
  {
    term: 'Solar Flare',
    symbol: 'FLR · R-Scale',
    level: 'Beginner',
    definition:
      'A sudden flash of intense electromagnetic radiation (X-rays and extreme ultraviolet light) released by magnetic reconnection in active sunspot regions.',
    earthInteraction:
      'Photons arrive at Earth in ~8 minutes, increasing ionization in the sunlit D-layer of the ionosphere and potentially absorbing HF (3–30 MHz) radio signals.',
  },
  {
    term: 'Coronal Mass Ejection',
    symbol: 'CME · km/s',
    level: 'Beginner',
    definition:
      'A massive expulsion of magnetized solar plasma from the Sun’s corona into interplanetary space, typically traveling 300 to 2,500+ km/s.',
    earthInteraction:
      'Earth-directed CMEs arrive in 15 to 72 hours. Their embedded magnetic field determines whether energy efficiently couples into Earth’s magnetosphere.',
  },
  {
    term: 'Interplanetary Magnetic Field (Bz)',
    symbol: 'IMF Bz · nT',
    level: 'Intermediate',
    definition:
      'The north–south component of the solar wind’s magnetic field measured at the Sun–Earth L1 Lagrange point (~1.5 million km upstream of Earth).',
    earthInteraction:
      'When Bz turns strongly southward (negative nT), it opposes Earth’s northward magnetic field, enabling magnetic reconnection and driving geomagnetic storms.',
  },
  {
    term: 'Planetary Kp Index',
    symbol: 'Kp · G-Scale',
    level: 'Intermediate',
    definition:
      'A quasi-logarithmic 0–9 index derived from ground magnetometers measuring global geomagnetic disturbance over 3-hour intervals.',
    earthInteraction:
      'Kp 5 maps to NOAA G1 (Minor), while Kp 9 maps to G5 (Extreme), expanding the auroral oval equatorward and inducing currents in long conductors.',
  },
  {
    term: 'Solar Energetic Particles',
    symbol: 'SEP · S-Scale',
    level: 'Advanced',
    definition:
      'High-energy protons and ions accelerated near the Sun by powerful flares or shock waves ahead of fast CMEs, measured in >=10 MeV proton flux units (pfu).',
    earthInteraction:
      'Funneled along open magnetic field lines near Earth’s poles, causing Polar Cap Absorption (PCA) of HF radio and elevated radiation risk for spacecraft electronics.',
  },
  {
    term: 'Geomagnetically Induced Currents',
    symbol: 'GIC · Amps',
    level: 'Advanced',
    definition:
      'Low-frequency quasi-DC currents induced in grounded electrical transmission networks and pipelines by rapid variations in the geomagnetic field (dB/dt).',
    earthInteraction:
      'Mostly observed at higher geomagnetic latitudes; utility operators manage transformer saturation risk via reactive power reserves and grid telemetry.',
  },
];

export const CLASSROOM_QUIZ: QuizQuestion[] = [
  {
    id: 'q1',
    concept: 'Photon Transit & Flares',
    difficulty: 'Beginner',
    glossaryTerm: 'Solar Flare',
    question: 'Approximately how long does X-ray radiation from a solar flare take to reach Earth’s sunlit ionosphere?',
    options: ['About 8 minutes', 'About 3 days', 'About 1 hour', 'About 30 seconds'],
    correctIndex: 0,
    explanation:
      'Solar flare photons travel at the speed of light (~300,000 km/s), covering 1 Astronomical Unit in roughly 8 minutes and 20 seconds.',
  },
  {
    id: 'q2',
    concept: 'NOAA Geomagnetic Scales',
    difficulty: 'Beginner',
    glossaryTerm: 'Planetary Kp Index',
    question: 'Which NOAA Space Weather Scale measures geomagnetic storm intensity derived from the Planetary Kp index?',
    options: ['R-Scale (Radio Blackouts)', 'S-Scale (Solar Radiation)', 'G-Scale (Geomagnetic Storms)', 'X-Scale (X-Ray Flux)'],
    correctIndex: 2,
    explanation:
      'NOAA uses G1 through G5 for Geomagnetic Storms (Kp 5 to Kp 9), R1–R5 for Radio Blackouts, and S1–S5 for Solar Radiation Storms.',
  },
  {
    id: 'q3',
    concept: 'Magnetopause Coupling (Bz)',
    difficulty: 'Intermediate',
    glossaryTerm: 'Interplanetary Magnetic Field (Bz)',
    question: 'Why does a strongly negative (southward) IMF Bz value increase geomagnetic storm coupling?',
    options: [
      'It reverses Earth’s core rotation',
      'It aligns anti-parallel to Earth’s northward magnetopause field, enabling magnetic reconnection',
      'It blocks solar X-rays from reaching the equator',
      'It slows the solar wind down below 100 km/s',
    ],
    correctIndex: 1,
    explanation:
      'Earth’s dayside magnetopause field points northward. A southward (negative Bz) interplanetary field reconnects efficiently, transferring solar wind energy into the magnetosphere.',
  },
  {
    id: 'q4',
    concept: 'Scientific Accuracy & Safety',
    difficulty: 'Beginner',
    glossaryTerm: 'Coronal Mass Ejection',
    question: 'Which statement aligns with responsible space-weather scientific communication?',
    options: [
      'A G2 storm guarantees a city-wide blackout',
      'Observational telemetry must be separated from forecasts, noting possible sector impacts by latitude',
      'Solar flares directly harm people standing outdoors at sea level',
      'AI explanations may estimate missing Kp timestamps when feeds pause',
    ],
    correctIndex: 1,
    explanation:
      'Earth’s atmosphere and magnetosphere shield surface life from solar radiation; responsible reporting separates measurements from forecasts and avoids unsupported local outage claims.',
  },
  {
    id: 'q5',
    concept: 'Aurora & Sky Visibility',
    difficulty: 'Intermediate',
    glossaryTerm: 'Planetary Kp Index',
    question: 'If Kp reaches 6 (G2), why might an observer inside the auroral oval still miss the aurora?',
    options: [
      'Aurora photons cannot travel when surface wind exceeds 15 km/h',
      'Local cloud cover or daytime sunlight can obscure the upper-atmosphere emission',
      'Planetary Kp only applies to the Southern Hemisphere',
      'Radio blackouts erase visible light from oxygen atoms',
    ],
    correctIndex: 1,
    explanation:
      'Auroral emissions occur ~100–300 km up in the thermosphere; overcast tropospheric clouds or bright daylight block visual observation from the ground.',
  },
  {
    id: 'q6',
    concept: 'Radiation & Grid Effects',
    difficulty: 'Advanced',
    glossaryTerm: 'Solar Energetic Particles',
    question: 'Which pair correctly links a space-weather driver to its primary technological susceptibility?',
    options: [
      'Solar Energetic Particles (S-Scale) -> Polar HF absorption & spacecraft bit-flips; dB/dt -> high-latitude GICs',
      'Solar Flares (R-Scale) -> Ocean tides; Kp -> GPS satellite orbital speed',
      'Northward IMF Bz -> Immediate equatorial transformer failure',
      'Surface cloud cover -> Increased solar proton flux at L1',
    ],
    correctIndex: 0,
    explanation:
      'High-energy protons follow polar field lines (S-scale), causing Polar Cap Absorption and Single-Event Upsets, while rapid geomagnetic field variations (dB/dt) induce quasi-DC GICs.',
  },
];

export const TWELVE_TEAMS_SUMMARY: TeamCharter[] = [
  {
    id: 'TEAM 01',
    name: 'Space Science & Research',
    objective: 'Establish verified solar-terrestrial physics, NOAA R/S/G definitions, and scientific accuracy guardrails.',
    roles: ['Space Weather Research Analyst', 'Solar Physics Researcher', 'Geomagnetic Science Analyst', 'Fact-Checking Analyst'],
    keyDeliverable: 'Verified Scientific Knowledge Base & Terminology',
    status: 'Integrated',
  },
  {
    id: 'TEAM 02',
    name: 'Data Engineering & API Integration',
    objective: 'Ingest NASA DONKI and NOAA SWPC feeds with UTC normalization, caching, validation, and fallback archives.',
    roles: ['Data Engineer', 'ETL Pipeline Engineer', 'API Integration Developer', 'Data Quality Analyst'],
    keyDeliverable: 'Unified ETL Pipeline & Fallback Archive',
    status: 'Live Pipeline',
  },
  {
    id: 'TEAM 03',
    name: 'Backend & Software Development',
    objective: 'Serve normalized telemetry, analytics, explanations, and verifiable project deliverables via clean REST APIs.',
    roles: ['Software Engineer', 'REST API Developer', 'Database Developer', 'Backend Testing Engineer'],
    keyDeliverable: 'Express API + Python FastAPI Blueprint & OpenAPI Spec',
    status: 'Active Server',
  },
  {
    id: 'TEAM 04',
    name: 'AI / GenAI & Intelligent Explanation',
    objective: 'Translate technical solar events into source-grounded explanations with strict hallucination & impact safeguards.',
    roles: ['GenAI Application Engineer', 'Prompt Engineer', 'AI Safety & Validation Specialist', 'Scientific Knowledge Engineer'],
    keyDeliverable: 'Grounded Gemini Explanation Engine + Deterministic Fallback',
    status: 'Grounded',
  },
  {
    id: 'TEAM 05',
    name: 'Data Science & Space Weather Analytics',
    objective: 'Compute descriptive flare class counts, CME speed statistics, and Kp distributions without causal overclaiming.',
    roles: ['Data Scientist', 'Time-Series Analyst', 'Statistical Analyst', 'Data Visualization Specialist'],
    keyDeliverable: 'Descriptive Time-Series & Severity Distribution Engine',
    status: 'Integrated',
  },
  {
    id: 'TEAM 06',
    name: 'Frontend & Dashboard Development',
    objective: 'Deliver a responsive desktop, tablet, and mobile observatory dashboard with clear freshness and source attribution.',
    roles: ['React/TypeScript Developer', 'Dashboard Developer', 'Data Visualization Developer', 'Frontend Performance Engineer'],
    keyDeliverable: 'Cloud Dynasty Observatory Dashboard SPA',
    status: 'Implemented',
  },
  {
    id: 'TEAM 07',
    name: 'UI/UX & Product Design',
    objective: 'Apply Cloud Dynasty Celestial Sovereignty & Light Realm architecture with accessible contrast and typography.',
    roles: ['UI/UX Designer', 'Design System Specialist', 'Information Architect', 'Accessibility Specialist'],
    keyDeliverable: 'Design Tokens, Vector Brand Assets & Seven Pillars Layout',
    status: 'Implemented',
  },
  {
    id: 'TEAM 08',
    name: 'Cloud Infrastructure & DevOps',
    objective: 'Provide containerization, CI/CD workflow templates, health checks, and environment separation.',
    roles: ['Cloud Architect', 'Docker Engineer', 'CI/CD Engineer', 'Site Reliability Engineer'],
    keyDeliverable: 'Dockerfile, GitHub Actions CI/CD & Health Monitoring',
    status: 'Packaged',
  },
  {
    id: 'TEAM 09',
    name: 'Quality Assurance & Testing',
    objective: 'Validate TypeScript compilation, API contracts, fallback datasets, ZIP integrity, and scientific disclaimers.',
    roles: ['QA Engineer', 'API Testing Engineer', 'Scientific Validation Tester', 'UI Testing Engineer'],
    keyDeliverable: 'QA Verification Checklist & Automated Integrity Checks',
    status: 'Verified',
  },
  {
    id: 'TEAM 10',
    name: 'Cybersecurity, Privacy & Compliance',
    objective: 'Enforce server-only secret boundaries, safe URL/input validation, and zero unverified outbound requests.',
    roles: ['Application Security Engineer', 'API Security Engineer', 'DevSecOps Engineer', 'Compliance Analyst'],
    keyDeliverable: 'Security Architecture & Compliance Audit Report',
    status: 'Audited',
  },
  {
    id: 'TEAM 11',
    name: 'Educational Content & Learning Experience',
    objective: 'Transform space weather concepts into an interactive Light Realm learning studio, glossary, and classroom quiz.',
    roles: ['Science Communication Specialist', 'Instructional Designer', 'Astronomy Educator', 'Quiz Designer'],
    keyDeliverable: 'Interactive Light Realm Curriculum & Quiz',
    status: 'Implemented',
  },
  {
    id: 'TEAM 12',
    name: 'Product Management & System Architecture',
    objective: 'Coordinate all departments, discover missing specialist roles, and compile the final master deliverable ZIP.',
    roles: ['AI Solutions Architect', 'System Design Architect', 'Technical Project Manager', 'Product Manager'],
    keyDeliverable: '20-Part UIA Masterplan & Verified Deliverable ZIP',
    status: 'Delivered',
  },
  {
    id: 'TEAM 13',
    name: 'Advanced Master Logic Design Team',
    objective:
      'Formalize combinational Boolean alert gates, 5-state sequential telemetry FSMs, synthesizable Verilog RTL, and TMR radiation-hardened avionics verification.',
    roles: [
      'Logic Design Engineer',
      'Digital Electronics Engineer',
      'Digital Systems Architect',
      'Boolean Algebra Specialist',
      'Combinational Logic Designer',
      'Sequential Logic Designer',
      'VLSI Design Engineer',
      'RTL Design Engineer',
      'FPGA Design Engineer',
      'ASIC Design Engineer',
      'Microarchitecture Engineer',
      'Computer Architecture Engineer',
      'Verification & Validation Engineer',
      'Formal Verification Engineer',
      'Hardware Simulation Engineer',
      'Embedded Systems Engineer',
      'PCB Design Engineer',
      'Hardware Testing Engineer',
      'Electronics Research Engineer',
    ],
    keyDeliverable: 'Verilog RTL (space_weather_alert_fsm.v), Formal Truth-Table Proofs & TMR Gate Simulator',
    status: 'Formally Verified',
  },
];
