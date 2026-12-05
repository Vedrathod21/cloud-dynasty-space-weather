/**
 * Team 13 — Advanced Master Logic Design Team
 * Formal Combinational Boolean Gates, Sequential 5-State Alert FSM,
 * and Spacecraft Triple Modular Redundancy (TMR) Majority Voter Engine.
 */
import type { SpaceWeatherSnapshot } from '../src/types/spaceWeather.js';

export type FsmStateCode =
  | 'S0_NOMINAL_WATCH'
  | 'S1_SOLAR_ELEVATED'
  | 'S2_STORM_ACTIVE'
  | 'S3_SEVERE_SAFEGUARD'
  | 'S4_TELEMETRY_HOLD';

export interface CombinationalInputVector {
  rGe1: boolean; // NOAA R-scale >= 1 (M1+ flare)
  sGe1: boolean; // NOAA S-scale >= 1 (>=10 pfu protons)
  gGe2: boolean; // NOAA G-scale >= 2 (Kp >= 6)
  bzSouth: boolean; // L1 IMF Bz <= -5 nT
  telemetryObserved: boolean; // Live telemetry verified (not hold/unavailable)
  severeFlag?: boolean; // Any S >= 3, G >= 4, or R >= 4
}

export interface CombinationalGateOutput {
  hfRadioFadeGate: boolean;
  polarRadiationGate: boolean;
  gicGridWatchGate: boolean;
  spacecraftSafeguardGate: boolean;
  telemetryHoldGate: boolean;
  nextFsmState: FsmStateCode;
  rtlStateBits: '000' | '001' | '010' | '011' | '100';
  booleanEquations: Record<string, string>;
}

export interface TmrVoterResult {
  channels: [0 | 1, 0 | 1, 0 | 1];
  votedOutput: 0 | 1;
  seuFaultDetected: boolean;
  faultedChannel: 'None' | 'Channel A' | 'Channel B' | 'Channel C';
  booleanEquation: string;
}

export const FSM_STATE_BITS: Record<FsmStateCode, '000' | '001' | '010' | '011' | '100'> = {
  S0_NOMINAL_WATCH: '000',
  S1_SOLAR_ELEVATED: '001',
  S2_STORM_ACTIVE: '010',
  S3_SEVERE_SAFEGUARD: '011',
  S4_TELEMETRY_HOLD: '100',
};

/**
 * Combinational logic & next-state transition function matching hardware/space_weather_alert_fsm.v
 */
export function evaluateCombinationalGates(input: CombinationalInputVector): CombinationalGateOutput {
  const telemetryHoldGate = !input.telemetryObserved;
  const hfRadioFadeGate = input.rGe1 && input.telemetryObserved;
  const polarRadiationGate = input.sGe1 && input.telemetryObserved;
  const gicGridWatchGate = (input.gGe2 || input.bzSouth) && input.telemetryObserved;
  const spacecraftSafeguardGate =
    (Boolean(input.severeFlag) || (input.rGe1 && input.sGe1 && input.bzSouth)) && input.telemetryObserved;

  let nextFsmState: FsmStateCode = 'S0_NOMINAL_WATCH';
  if (telemetryHoldGate) {
    nextFsmState = 'S4_TELEMETRY_HOLD';
  } else if (spacecraftSafeguardGate) {
    nextFsmState = 'S3_SEVERE_SAFEGUARD';
  } else if (gicGridWatchGate) {
    nextFsmState = 'S2_STORM_ACTIVE';
  } else if (hfRadioFadeGate || polarRadiationGate) {
    nextFsmState = 'S1_SOLAR_ELEVATED';
  }

  return {
    hfRadioFadeGate,
    polarRadiationGate,
    gicGridWatchGate,
    spacecraftSafeguardGate,
    telemetryHoldGate,
    nextFsmState,
    rtlStateBits: FSM_STATE_BITS[nextFsmState],
    booleanEquations: {
      telemetryHoldGate: 'Y_HOLD = ~OBS',
      hfRadioFadeGate: 'Y_HF   = R1 & OBS',
      polarRadiationGate: 'Y_SEP  = S1 & OBS',
      gicGridWatchGate: 'Y_GIC  = (G2 | BZ_S) & OBS',
      spacecraftSafeguardGate: 'Y_SAFE = (SEV | (R1 & S1 & BZ_S)) & OBS',
      tmrVoter: 'Y_TMR  = (A & B) | (B & C) | (A & C)',
    },
  };
}

/**
 * Triple Modular Redundancy (TMR) 1-bit majority voter gate for radiation-hardened avionics.
 * Y = (A & B) | (B & C) | (A & C)
 */
export function evaluateTmrVoter(a: 0 | 1, b: 0 | 1, c: 0 | 1): TmrVoterResult {
  const votedOutput = ((a & b) | (b & c) | (a & c)) as 0 | 1;
  const seuFaultDetected = !(a === b && b === c);
  let faultedChannel: TmrVoterResult['faultedChannel'] = 'None';
  if (seuFaultDetected) {
    if (b === c && a !== b) faultedChannel = 'Channel A';
    else if (a === c && b !== a) faultedChannel = 'Channel B';
    else if (a === b && c !== a) faultedChannel = 'Channel C';
  }
  return {
    channels: [a, b, c],
    votedOutput,
    seuFaultDetected,
    faultedChannel,
    booleanEquation: 'Y = (A · B) + (B · C) + (A · C)',
  };
}

/**
 * Maps a live SpaceWeatherSnapshot into verified hardware Boolean inputs and evaluates the RTL FSM.
 */
export function evaluateSnapshotLogic(snapshot: SpaceWeatherSnapshot): {
  inputs: CombinationalInputVector;
  outputs: CombinationalGateOutput;
  tmrHealthyVoter: TmrVoterResult;
  evaluatedAtUtc: string;
} {
  const rLevel = snapshot.scales.r.level;
  const sLevel = snapshot.scales.s.level;
  const gLevel = snapshot.scales.g.level;
  const bz = snapshot.latestSolarWind?.bzNt ?? 0;
  const coreObserved =
    snapshot.datasets.noaaScales.provenance === 'OBSERVED' &&
    snapshot.datasets.noaaSolarWind.provenance === 'OBSERVED' &&
    snapshot.datasets.noaaKp.provenance === 'OBSERVED';

  const inputs: CombinationalInputVector = {
    rGe1: rLevel >= 1,
    sGe1: sLevel >= 1,
    gGe2: gLevel >= 2,
    bzSouth: bz <= -5,
    telemetryObserved: coreObserved,
    severeFlag: sLevel >= 3 || gLevel >= 4 || rLevel >= 4,
  };

  return {
    inputs,
    outputs: evaluateCombinationalGates(inputs),
    tmrHealthyVoter: evaluateTmrVoter(1, 1, 1),
    evaluatedAtUtc: new Date().toISOString(),
  };
}
