export const CLOUD_DYNASTY_CSS_TOKENS = `:root {
  /* Core */
  --cd-black: #030509;
  --cd-midnight: #080F1D;
  --cd-surface: #101827;

  /* Typography */
  --cd-ivory: #F4F3EF;
  --cd-muted: #929CAB;
  --cd-silver: #D9E0E8;

  /* Accents */
  --cd-platinum: #AAB7C8;
  --cd-gold: #C8A96B;
  --cd-blue: #315D91;
  --cd-violet: #6550A0;

  /* Borders */
  --cd-border: #252F3D;

  /* Fonts */
  --cd-heading: "Cormorant Garamond", serif;
  --cd-body: "Manrope", sans-serif;
  --cd-label: "IBM Plex Mono", monospace;

  /* Layout */
  --cd-radius: 14px;
  --cd-section-space: 120px;
  --cd-container: 1440px;

  /* Effects */
  --cd-transition: 200ms cubic-bezier(0.16, 1, 0.3, 1);
  --cd-shadow: 0 20px 60px #00000055;
}
`;

export const CLOUD_DYNASTY_JSON_TOKENS = {
  brand: {
    name: 'Cloud Dynasty',
    tagline: 'Beyond Boundaries, Beyond Time.',
    signature: 'Built on Vision, United by Purpose, Defined by Infinity.',
    philosophy: 'Infinite Possibilities, One Eternal Dynasty.',
    visualDirection: 'Hybrid Eternal',
  },
  colors: {
    infiniteBlack: '#030509',
    midnightNavy: '#080F1D',
    surfaceSlate: '#101827',
    cloudSilver: '#D9E0E8',
    eternalIvory: '#F4F3EF',
    mutedPlatinum: '#929CAB',
    royalPlatinum: '#AAB7C8',
    dynastyGold: '#C8A96B',
    cosmicBlue: '#315D91',
    nebulaViolet: '#6550A0',
    borderHairline: '#252F3D',
  },
  typography: {
    primaryHeadings: 'Cormorant Garamond',
    bodyTypography: 'Manrope',
    technicalLabels: 'IBM Plex Mono',
  },
  layout: {
    radiusPx: 14,
    sectionSpacePx: 120,
    containerMaxWidthPx: 1440,
  },
};

export const EMBLEM_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" fill="none">
  <defs>
    <linearGradient id="cdGold" x1="24" y1="24" x2="216" y2="216" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#F4F3EF"/>
      <stop offset="50%" stop-color="#C8A96B"/>
      <stop offset="100%" stop-color="#315D91"/>
    </linearGradient>
    <linearGradient id="cdOrbital" x1="40" y1="180" x2="200" y2="60" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#6550A0" stop-opacity="0.85"/>
      <stop offset="100%" stop-color="#AAB7C8" stop-opacity="0.9"/>
    </linearGradient>
  </defs>
  <rect width="240" height="240" rx="28" fill="#030509"/>
  <circle cx="120" cy="120" r="92" stroke="#252F3D" stroke-width="1"/>
  <circle cx="120" cy="120" r="68" stroke="url(#cdGold)" stroke-width="1.25" stroke-dasharray="4 4"/>
  <ellipse cx="120" cy="120" rx="86" ry="30" transform="rotate(-24 120 120)" stroke="url(#cdOrbital)" stroke-width="1.4"/>
  <ellipse cx="120" cy="120" rx="86" ry="30" transform="rotate(24 120 120)" stroke="#D9E0E8" stroke-opacity="0.45" stroke-width="1"/>
  <path d="M120 52L134 106L188 120L134 134L120 188L106 134L52 120L106 106L120 52Z" stroke="#C8A96B" stroke-width="1.5" fill="#080F1D"/>
  <circle cx="120" cy="120" r="14" fill="#F4F3EF"/>
  <circle cx="120" cy="120" r="5" fill="#030509"/>
</svg>`;

export const WORDMARK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 160" fill="none">
  <rect width="640" height="160" fill="#030509"/>
  <g transform="translate(36, 32)">
    <circle cx="48" cy="48" r="42" stroke="#252F3D" stroke-width="1"/>
    <ellipse cx="48" cy="48" rx="38" ry="14" transform="rotate(-22 48 48)" stroke="#C8A96B" stroke-width="1.2"/>
    <path d="M48 16L54 42L80 48L54 54L48 80L42 54L16 48L42 42L48 16Z" stroke="#F4F3EF" stroke-width="1.2" fill="#080F1D"/>
    <circle cx="48" cy="48" r="4" fill="#C8A96B"/>
  </g>
  <text x="152" y="78" fill="#F4F3EF" font-family="Cormorant Garamond, Georgia, serif" font-size="40" font-weight="600" letter-spacing="4">CLOUD DYNASTY</text>
  <text x="154" y="106" fill="#C8A96B" font-family="IBM Plex Mono, monospace" font-size="11" letter-spacing="3">BEYOND BOUNDARIES · BEYOND TIME</text>
</svg>`;

export const SUN_EARTH_DIAGRAM_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 380" fill="none">
  <rect width="960" height="380" rx="16" fill="#080F1D"/>
  <rect x="0.5" y="0.5" width="959" height="379" rx="15.5" stroke="#252F3D"/>
  <defs>
    <radialGradient id="sunGlow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#F4F3EF"/>
      <stop offset="45%" stop-color="#C8A96B"/>
      <stop offset="100%" stop-color="#C8A96B" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="windStream" x1="180" y1="190" x2="680" y2="190" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#C8A96B" stop-opacity="0.7"/>
      <stop offset="50%" stop-color="#AAB7C8" stop-opacity="0.45"/>
      <stop offset="100%" stop-color="#315D91" stop-opacity="0.8"/>
    </linearGradient>
  </defs>
  <!-- Sun -->
  <circle cx="110" cy="190" r="88" fill="url(#sunGlow)" opacity="0.32"/>
  <circle cx="110" cy="190" r="52" fill="#C8A96B"/>
  <circle cx="110" cy="190" r="42" stroke="#F4F3EF" stroke-opacity="0.5" stroke-width="1"/>
  <text x="110" y="275" text-anchor="middle" fill="#F4F3EF" font-family="IBM Plex Mono, monospace" font-size="12">SOLAR CORONA</text>
  <text x="110" y="294" text-anchor="middle" fill="#929CAB" font-family="Manrope, sans-serif" font-size="11">Flares (8m) · CMEs (15-72h)</text>

  <!-- Solar Wind & CME Flux Lines -->
  <path d="M180 140 C 310 132, 460 148, 635 152" stroke="url(#windStream)" stroke-width="1.5" stroke-dasharray="6 4"/>
  <path d="M180 190 C 320 190, 480 190, 620 190" stroke="#C8A96B" stroke-width="2"/>
  <path d="M180 240 C 310 248, 460 232, 635 228" stroke="url(#windStream)" stroke-width="1.5" stroke-dasharray="6 4"/>
  <text x="395" y="114" text-anchor="middle" fill="#D9E0E8" font-family="IBM Plex Mono, monospace" font-size="11">INTERPLANETARY SOLAR WIND · IMF Bz</text>
  <text x="395" y="132" text-anchor="middle" fill="#929CAB" font-family="Manrope, sans-serif" font-size="11">L1 Monitor (DSCOVR / ACE) ~1.5M km sunward</text>

  <!-- L1 Monitor Node -->
  <circle cx="535" cy="190" r="5" fill="#F4F3EF"/>
  <circle cx="535" cy="190" r="12" stroke="#C8A96B" stroke-width="1"/>
  <text x="535" y="220" text-anchor="middle" fill="#C8A96B" font-family="IBM Plex Mono, monospace" font-size="10">L1 POINT</text>

  <!-- Bow Shock & Magnetosphere -->
  <path d="M685 78 C 600 120, 600 260, 685 302" stroke="#AAB7C8" stroke-width="1.5"/>
  <path d="M720 96 C 636 135, 636 245, 720 284 C 790 306, 860 285, 910 250" stroke="#315D91" stroke-width="1.5"/>
  <path d="M720 96 C 790 74, 860 95, 910 130" stroke="#315D91" stroke-width="1.5"/>
  <ellipse cx="755" cy="190" rx="44" ry="26" stroke="#6550A0" stroke-width="1.2"/>

  <!-- Earth -->
  <circle cx="755" cy="190" r="20" fill="#315D91" stroke="#D9E0E8" stroke-width="1.2"/>
  <path d="M742 175 C 749 182, 761 182, 768 175" stroke="#C8A96B" stroke-width="1.2"/>
  <path d="M742 205 C 749 198, 761 198, 768 205" stroke="#C8A96B" stroke-width="1.2"/>
  <text x="755" y="330" text-anchor="middle" fill="#F4F3EF" font-family="IBM Plex Mono, monospace" font-size="12">EARTH MAGNETOSPHERE</text>
  <text x="755" y="348" text-anchor="middle" fill="#929CAB" font-family="Manrope, sans-serif" font-size="11">Bow Shock · Ionosphere · Auroral Ovals</text>
</svg>`;

export const NOAA_SCALES_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 920 340" fill="none">
  <rect width="920" height="340" rx="16" fill="#030509"/>
  <rect x="0.5" y="0.5" width="919" height="339" rx="15.5" stroke="#252F3D"/>
  <text x="36" y="44" fill="#F4F3EF" font-family="Cormorant Garamond, Georgia, serif" font-size="24" font-weight="600">NOAA Space Weather Scales Reference</text>
  <text x="36" y="66" fill="#929CAB" font-family="IBM Plex Mono, monospace" font-size="11">OFFICIAL SEVERITY TAXONOMY · R (RADIO) · S (SOLAR RADIATION) · G (GEOMAGNETIC)</text>
  <!-- R Row -->
  <rect x="36" y="92" width="848" height="64" rx="10" fill="#080F1D" stroke="#252F3D"/>
  <text x="56" y="122" fill="#C8A96B" font-family="IBM Plex Mono, monospace" font-size="14" font-weight="600">R1 – R5</text>
  <text x="150" y="120" fill="#F4F3EF" font-family="Manrope, sans-serif" font-size="14" font-weight="600">Radio Blackouts (Solar X-Ray Flares)</text>
  <text x="150" y="140" fill="#929CAB" font-family="Manrope, sans-serif" font-size="12">Measured via GOES X-ray flux (M1 to X20+). Impacts sunlit-side HF radio and low-frequency navigation.</text>
  <!-- S Row -->
  <rect x="36" y="170" width="848" height="64" rx="10" fill="#080F1D" stroke="#252F3D"/>
  <text x="56" y="200" fill="#AAB7C8" font-family="IBM Plex Mono, monospace" font-size="14" font-weight="600">S1 – S5</text>
  <text x="150" y="198" fill="#F4F3EF" font-family="Manrope, sans-serif" font-size="14" font-weight="600">Solar Radiation Storms (Energetic Protons)</text>
  <text x="150" y="218" fill="#929CAB" font-family="Manrope, sans-serif" font-size="12">Measured via &gt;=10 MeV proton flux (pfu). Affects polar HF radio, high-altitude aviation, and satellite electronics.</text>
  <!-- G Row -->
  <rect x="36" y="248" width="848" height="64" rx="10" fill="#080F1D" stroke="#252F3D"/>
  <text x="56" y="278" fill="#6550A0" font-family="IBM Plex Mono, monospace" font-size="14" font-weight="600">G1 – G5</text>
  <text x="150" y="276" fill="#F4F3EF" font-family="Manrope, sans-serif" font-size="14" font-weight="600">Geomagnetic Storms (Planetary Kp Index)</text>
  <text x="150" y="296" fill="#929CAB" font-family="Manrope, sans-serif" font-size="12">Measured via Kp 5 to Kp 9. Influences high-latitude power voltage control, LEO satellite drag, and aurora reach.</text>
</svg>`;

export const SYSTEM_ARCHITECTURE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 380" fill="none">
  <rect width="960" height="380" rx="16" fill="#080F1D"/>
  <rect x="0.5" y="0.5" width="959" height="379" rx="15.5" stroke="#252F3D"/>
  <text x="36" y="42" fill="#F4F3EF" font-family="Cormorant Garamond, Georgia, serif" font-size="24" font-weight="600">Cloud Dynasty End-to-End Architecture</text>
  <text x="36" y="62" fill="#929CAB" font-family="IBM Plex Mono, monospace" font-size="11">TEAM 01–12 UNIFIED SYSTEM TOPOLOGY</text>
  <!-- Column 1: Sources -->
  <rect x="36" y="92" width="200" height="110" rx="12" fill="#101827" stroke="#252F3D"/>
  <text x="54" y="122" fill="#C8A96B" font-family="IBM Plex Mono, monospace" font-size="11">01 · UPSTREAM FEEDS</text>
  <text x="54" y="148" fill="#F4F3EF" font-family="Manrope, sans-serif" font-size="13" font-weight="600">NASA DONKI API</text>
  <text x="54" y="170" fill="#929CAB" font-family="Manrope, sans-serif" font-size="12">NOAA SWPC JSON Feeds</text>
  <text x="54" y="188" fill="#929CAB" font-family="Manrope, sans-serif" font-size="11">Fallback Verified Archive</text>
  <!-- Arrow 1 -->
  <path d="M242 147H292" stroke="#C8A96B" stroke-width="1.5"/>
  <!-- Column 2: ETL & Backend -->
  <rect x="298" y="92" width="220" height="190" rx="12" fill="#101827" stroke="#315D91"/>
  <text x="316" y="122" fill="#AAB7C8" font-family="IBM Plex Mono, monospace" font-size="11">02 · ETL &amp; API SERVER</text>
  <text x="316" y="148" fill="#F4F3EF" font-family="Manrope, sans-serif" font-size="13" font-weight="600">Normalization &amp; Cache</text>
  <text x="316" y="170" fill="#929CAB" font-family="Manrope, sans-serif" font-size="12">UTC Validation · Dedupe</text>
  <text x="316" y="190" fill="#929CAB" font-family="Manrope, sans-serif" font-size="12">Descriptive Analytics</text>
  <text x="316" y="216" fill="#C8A96B" font-family="IBM Plex Mono, monospace" font-size="11">03 · GEMINI EXPLAINER</text>
  <text x="316" y="238" fill="#929CAB" font-family="Manrope, sans-serif" font-size="12">Grounded Schema Output</text>
  <text x="316" y="256" fill="#929CAB" font-family="Manrope, sans-serif" font-size="12">Scientific Fallback KB</text>
  <!-- Arrow 2 -->
  <path d="M524 187H574" stroke="#AAB7C8" stroke-width="1.5"/>
  <!-- Column 3: Frontend & Deliverables -->
  <rect x="580" y="92" width="344" height="190" rx="12" fill="#101827" stroke="#252F3D"/>
  <text x="598" y="122" fill="#D9E0E8" font-family="IBM Plex Mono, monospace" font-size="11">04 · OBSERVATORY INTERFACE</text>
  <text x="598" y="148" fill="#F4F3EF" font-family="Manrope, sans-serif" font-size="13" font-weight="600">React + TypeScript Workspace</text>
  <text x="598" y="170" fill="#929CAB" font-family="Manrope, sans-serif" font-size="12">NOAA Scales · Solar Wind &amp; Kp Charts</text>
  <text x="598" y="190" fill="#929CAB" font-family="Manrope, sans-serif" font-size="12">Responsible AI Impact Briefing</text>
  <text x="598" y="210" fill="#929CAB" font-family="Manrope, sans-serif" font-size="12">Light Realm Education &amp; Quiz</text>
  <text x="598" y="230" fill="#929CAB" font-family="Manrope, sans-serif" font-size="12">12-Team Blueprint &amp; Verified ZIP Export</text>
</svg>`;
