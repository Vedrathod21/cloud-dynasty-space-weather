# CLOUD DYNASTY — SCIENTIFIC VALIDATION & FORMULAS (TEAM 01 & TEAM 05)

## 1. Authoritative Upstream Data Sources
| Feed | Endpoint | Channel / Metric | Units | Refresh / Staleness Threshold |
|---|---|---|---|---|
| NOAA SWPC Scales | `https://services.swpc.noaa.gov/products/noaa-scales.json` | R, S, G current levels (`"0"`) | Scale 0–5 | Stale > 3,600s |
| NOAA Planetary Kp | `https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json` | 3-hour Kp index | Kp (0–9) | Stale > 21,600s |
| NOAA Solar Wind & IMF | `json/rtsw/rtsw_wind_1m.json` & `json/rtsw/rtsw_mag_1m.json` | Speed, proton density, IMF Bz & Bt | km/s, p/cm³, nT | Stale > 1,800s |
| NOAA GOES Primary X-Ray | `https://services.swpc.noaa.gov/json/goes/primary/xrays-1-day.json` | Long XRS channel (`0.1-0.8nm`) | W/m² | Stale > 1,800s |
| NOAA GOES Primary Protons | `https://services.swpc.noaa.gov/json/goes/primary/integral-protons-1-day.json` | Integral protons (`>=10 MeV`) | pfu (p/cm²·s·sr) | Stale > 1,800s |
| NOAA Alerts & NASA DONKI | `alerts.json`, `DONKI/FLR`, `DONKI/CME`, `DONKI/GST` | Flares, CMEs, Storms, Bulletins | Class / km/s / Kp | Provenance split: DONKI=`OBSERVED`, Alerts=`FORECAST` |

---

## 2. Deterministic Classification Thresholds (`server/scientificEngine.ts` & `backend-fastapi/scientific_engine.py`)

### A. GOES 0.1–0.8 nm X-Ray Flare Class & NOAA R-Scale
- **Flux Classification:** A (`>= 1e-8 W/m²`), B (`>= 1e-7 W/m²`), C (`>= 1e-6 W/m²`), M (`>= 1e-5 W/m²`), X (`>= 1e-4 W/m²`).
- **NOAA R-Scale Mapping:**
  - `R1 · Minor`: `>= 1e-5 W/m²` (M1.0)
  - `R2 · Moderate`: `>= 5e-5 W/m²` (M5.0)
  - `R3 · Strong`: `>= 1e-4 W/m²` (X1.0)
  - `R4 · Severe`: `>= 1e-3 W/m²` (X10.0)
  - `R5 · Extreme`: `>= 2e-3 W/m²` (X20.0)

### B. GOES >=10 MeV Integral Proton Flux & NOAA S-Scale
- `S1 · Minor`: `>= 10 pfu`
- `S2 · Moderate`: `>= 100 pfu`
- `S3 · Strong`: `>= 1,000 pfu`
- `S4 · Severe`: `>= 10,000 pfu`
- `S5 · Extreme`: `>= 100,000 pfu`

### C. Planetary Kp Index & NOAA G-Scale
- `G1 · Minor`: `Kp >= 5.0`
- `G2 · Moderate`: `Kp >= 6.0`
- `G3 · Strong`: `Kp >= 7.0`
- `G4 · Severe`: `Kp >= 8.0`
- `G5 · Extreme`: `Kp >= 9.0`

---

## 3. Rolling 24-Hour UTC Kp Maximum (`computeRolling24hKpMax`)
- **Window Definition:** Strictly `(referenceTimeUtc - 24h, referenceTimeUtc]` in UTC milliseconds (`tMs > windowStartMs && tMs <= refMs`).
- **Exclusions:** Rejects exact boundary `t === windowStartUtc`, future records (`t > referenceTimeUtc`), invalid Kp values (`< 0` or `> 9`), and all `SAMPLE`, `SIMULATED`, `FORECAST`, and `UNAVAILABLE` provenance rows.
- **Deduplication:** Collapses duplicate UTC timestamps (including equivalent ISO timezone offsets such as `+05:30`) keeping the highest valid observed Kp for that instant.
- **Output Tag:** Tagged `provenance: 'DERIVED'`, exposing exact `kp24hWindowStartUtc`, `kp24hWindowEndUtc`, and `kp24hSampleCount`.
