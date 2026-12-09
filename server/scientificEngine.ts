/**
 * Cloud Dynasty Scientific Calculation & Classification Engine (Team 01 & Team 05).
 * Pure, deterministic functions validated against official NOAA SWPC Space Weather Scales.
 *
 * Authoritative References:
 * - NOAA Space Weather Scales: https://www.swpc.noaa.gov/noaa-scales-explanation
 * - GOES X-Ray Sensor (XRS) 0.1-0.8 nm flux classification
 * - GOES Solar Energetic Particle (SEISS/SGPS) >=10 MeV integral proton flux
 */

import type { KpIndexSample, ProvenanceTag } from '../src/types/spaceWeather.js';

export interface XrayClassification {
  flareClass: string;
  rScaleLevel: number;
  rScaleLabel: string;
  provenance: 'DERIVED';
}

export interface ProtonClassification {
  sScaleLevel: number;
  sScaleLabel: string;
  provenance: 'DERIVED';
}

export interface KpWindowResult {
  maxKp24h: number | null;
  windowStartUtc: string;
  windowEndUtc: string;
  sampleCount: number;
  provenance: 'DERIVED';
}

export function classifyXrayFlux(fluxWm2: number): XrayClassification {
  if (!Number.isFinite(fluxWm2) || fluxWm2 <= 0) {
    return {
      flareClass: 'Below A1.0',
      rScaleLevel: 0,
      rScaleLabel: 'R0 · Quiet / None',
      provenance: 'DERIVED',
    };
  }

  let letter = 'A';
  let base = 1e-8;
  if (fluxWm2 >= 1e-4) {
    letter = 'X';
    base = 1e-4;
  } else if (fluxWm2 >= 1e-5) {
    letter = 'M';
    base = 1e-5;
  } else if (fluxWm2 >= 1e-6) {
    letter = 'C';
    base = 1e-6;
  } else if (fluxWm2 >= 1e-7) {
    letter = 'B';
    base = 1e-7;
  }

  const coeff = Number((fluxWm2 / base).toFixed(1));
  const flareClass = `${letter}${coeff.toFixed(1)}`;

  let rScaleLevel = 0;
  let rDesc = 'Quiet / None';
  if (fluxWm2 >= 2e-3) {
    rScaleLevel = 5;
    rDesc = 'Extreme';
  } else if (fluxWm2 >= 1e-3) {
    rScaleLevel = 4;
    rDesc = 'Severe';
  } else if (fluxWm2 >= 1e-4) {
    rScaleLevel = 3;
    rDesc = 'Strong';
  } else if (fluxWm2 >= 5e-5) {
    rScaleLevel = 2;
    rDesc = 'Moderate';
  } else if (fluxWm2 >= 1e-5) {
    rScaleLevel = 1;
    rDesc = 'Minor';
  }

  return {
    flareClass,
    rScaleLevel,
    rScaleLabel: `R${rScaleLevel} · ${rDesc}`,
    provenance: 'DERIVED',
  };
}

export function classifyProtonFlux(fluxPfu: number): ProtonClassification {
  if (!Number.isFinite(fluxPfu) || fluxPfu < 10) {
    return { sScaleLevel: 0, sScaleLabel: 'S0 · Quiet / None', provenance: 'DERIVED' };
  }
  if (fluxPfu >= 1e5) {
    return { sScaleLevel: 5, sScaleLabel: 'S5 · Extreme', provenance: 'DERIVED' };
  }
  if (fluxPfu >= 1e4) {
    return { sScaleLevel: 4, sScaleLabel: 'S4 · Severe', provenance: 'DERIVED' };
  }
  if (fluxPfu >= 1e3) {
    return { sScaleLevel: 3, sScaleLabel: 'S3 · Strong', provenance: 'DERIVED' };
  }
  if (fluxPfu >= 1e2) {
    return { sScaleLevel: 2, sScaleLabel: 'S2 · Moderate', provenance: 'DERIVED' };
  }
  return { sScaleLevel: 1, sScaleLabel: 'S1 · Minor', provenance: 'DERIVED' };
}

export function kpToGScale(kp: number): { level: number; label: string; rank: number } {
  if (!Number.isFinite(kp) || kp < 5) return { level: 0, label: 'G0 Quiet', rank: 0 };
  if (kp >= 9) return { level: 5, label: 'G5 Extreme', rank: 5 };
  if (kp >= 8) return { level: 4, label: 'G4 Severe', rank: 4 };
  if (kp >= 7) return { level: 3, label: 'G3 Strong', rank: 3 };
  if (kp >= 6) return { level: 2, label: 'G2 Moderate', rank: 2 };
  return { level: 1, label: 'G1 Minor', rank: 1 };
}

export function flareClassToRScale(classType: string): { label: string; rank: number } {
  const upper = (classType || '').toUpperCase().trim();
  if (upper.startsWith('X')) {
    const val = parseFloat(upper.slice(1)) || 1;
    if (val >= 20) return { label: 'R5 Extreme', rank: 5 };
    if (val >= 10) return { label: 'R4 Severe', rank: 4 };
    return { label: 'R3 Strong', rank: 3 };
  }
  if (upper.startsWith('M')) {
    const val = parseFloat(upper.slice(1)) || 1;
    if (val >= 5) return { label: 'R2 Moderate', rank: 2 };
    return { label: 'R1 Minor', rank: 1 };
  }
  return { label: 'R0 Background', rank: 0 };
}

/**
 * Computes maximum observed Planetary Kp strictly within the rolling 24-hour UTC window:
 * (referenceTimeUtc - 24h, referenceTimeUtc].
 * - Rejects future timestamps (> referenceMs) and records older than or equal to 24h ago (<= windowStartMs).
 * - Excludes SIMULATED, SAMPLE, FORECAST, and UNAVAILABLE records by default.
 * - Deduplicates identical UTC timestamps, keeping the highest validated Kp reading for that instant.
 */
export function computeRolling24hKpMax(
  kpSeries: KpIndexSample[],
  referenceTimeUtc: string,
  allowedProvenance: ProvenanceTag[] = ['OBSERVED', 'STALE']
): KpWindowResult {
  const refMs = Date.parse(referenceTimeUtc);
  if (Number.isNaN(refMs)) {
    throw new Error(`Invalid referenceTimeUtc passed to computeRolling24hKpMax: ${referenceTimeUtc}`);
  }
  const windowStartMs = refMs - 24 * 60 * 60 * 1000;
  const windowStartUtc = new Date(windowStartMs).toISOString();
  const windowEndUtc = new Date(refMs).toISOString();

  const dedupedByMs = new Map<number, number>();
  for (const sample of kpSeries) {
    if (!allowedProvenance.includes(sample.provenance)) continue;
    if (!Number.isFinite(sample.kpValue) || sample.kpValue < 0 || sample.kpValue > 9) continue;
    const tMs = Date.parse(sample.timestampUtc);
    if (Number.isNaN(tMs)) continue;
    // Strict rolling 24h UTC window: (windowStartMs, refMs]
    if (tMs <= windowStartMs || tMs > refMs) continue;

    const existing = dedupedByMs.get(tMs);
    if (existing === undefined || sample.kpValue > existing) {
      dedupedByMs.set(tMs, sample.kpValue);
    }
  }

  if (dedupedByMs.size === 0) {
    return {
      maxKp24h: null,
      windowStartUtc,
      windowEndUtc,
      sampleCount: 0,
      provenance: 'DERIVED',
    };
  }

  let maxVal = -Infinity;
  for (const v of dedupedByMs.values()) {
    if (v > maxVal) maxVal = v;
  }

  return {
    maxKp24h: Number(maxVal.toFixed(2)),
    windowStartUtc,
    windowEndUtc,
    sampleCount: dedupedByMs.size,
    provenance: 'DERIVED',
  };
}
