"""Team 13 — Advanced Master Logic Design Team (Python FastAPI Parity).

Formal combinational Boolean alert gates, 5-state sequential alert FSM,
and spacecraft Triple Modular Redundancy (TMR) majority voter gate.
"""
from datetime import datetime, timezone
from typing import Dict, Literal, Tuple

from pydantic import BaseModel

FsmStateCode = Literal[
    "S0_NOMINAL_WATCH",
    "S1_SOLAR_ELEVATED",
    "S2_STORM_ACTIVE",
    "S3_SEVERE_SAFEGUARD",
    "S4_TELEMETRY_HOLD",
]

FSM_STATE_BITS: Dict[FsmStateCode, str] = {
    "S0_NOMINAL_WATCH": "000",
    "S1_SOLAR_ELEVATED": "001",
    "S2_STORM_ACTIVE": "010",
    "S3_SEVERE_SAFEGUARD": "011",
    "S4_TELEMETRY_HOLD": "100",
}


class CombinationalInputVector(BaseModel):
    rGe1: bool
    sGe1: bool
    gGe2: bool
    bzSouth: bool
    telemetryObserved: bool
    severeFlag: bool = False


class CombinationalGateOutput(BaseModel):
    hfRadioFadeGate: bool
    polarRadiationGate: bool
    gicGridWatchGate: bool
    spacecraftSafeguardGate: bool
    telemetryHoldGate: bool
    nextFsmState: FsmStateCode
    rtlStateBits: str
    booleanEquations: Dict[str, str]


class TmrVoterResult(BaseModel):
    channels: Tuple[int, int, int]
    votedOutput: int
    seuFaultDetected: bool
    faultedChannel: Literal["None", "Channel A", "Channel B", "Channel C"]
    booleanEquation: str


def evaluate_combinational_gates(vec: CombinationalInputVector) -> CombinationalGateOutput:
    hold = not vec.telemetryObserved
    hf = vec.rGe1 and vec.telemetryObserved
    polar = vec.sGe1 and vec.telemetryObserved
    gic = (vec.gGe2 or vec.bzSouth) and vec.telemetryObserved
    safe = (vec.severeFlag or (vec.rGe1 and vec.sGe1 and vec.bzSouth)) and vec.telemetryObserved

    next_state: FsmStateCode = "S0_NOMINAL_WATCH"
    if hold:
        next_state = "S4_TELEMETRY_HOLD"
    elif safe:
        next_state = "S3_SEVERE_SAFEGUARD"
    elif gic:
        next_state = "S2_STORM_ACTIVE"
    elif hf or polar:
        next_state = "S1_SOLAR_ELEVATED"

    return CombinationalGateOutput(
        hfRadioFadeGate=hf,
        polarRadiationGate=polar,
        gicGridWatchGate=gic,
        spacecraftSafeguardGate=safe,
        telemetryHoldGate=hold,
        nextFsmState=next_state,
        rtlStateBits=FSM_STATE_BITS[next_state],
        booleanEquations={
            "telemetryHoldGate": "Y_HOLD = ~OBS",
            "hfRadioFadeGate": "Y_HF   = R1 & OBS",
            "polarRadiationGate": "Y_SEP  = S1 & OBS",
            "gicGridWatchGate": "Y_GIC  = (G2 | BZ_S) & OBS",
            "spacecraftSafeguardGate": "Y_SAFE = (SEV | (R1 & S1 & BZ_S)) & OBS",
            "tmrVoter": "Y_TMR  = (A & B) | (B & C) | (A & C)",
        },
    )


def evaluate_tmr_voter(a: int, b: int, c: int) -> TmrVoterResult:
    a_b = 1 if a else 0
    b_b = 1 if b else 0
    c_b = 1 if c else 0
    voted = (a_b & b_b) | (b_b & c_b) | (a_b & c_b)
    fault = not (a_b == b_b == c_b)
    fault_ch: Literal["None", "Channel A", "Channel B", "Channel C"] = "None"
    if fault:
        if b_b == c_b and a_b != b_b:
            fault_ch = "Channel A"
        elif a_b == c_b and b_b != a_b:
            fault_ch = "Channel B"
        elif a_b == b_b and c_b != a_b:
            fault_ch = "Channel C"
    return TmrVoterResult(
        channels=(a_b, b_b, c_b),
        votedOutput=voted,
        seuFaultDetected=fault,
        faultedChannel=fault_ch,
        booleanEquation="Y = (A · B) + (B · C) + (A · C)",
    )


def evaluate_snapshot_logic(snapshot) -> dict:
    r_lvl = snapshot.scales["r"].level
    s_lvl = snapshot.scales["s"].level
    g_lvl = snapshot.scales["g"].level
    bz = snapshot.latestSolarWind.bzNt if snapshot.latestSolarWind else 0.0
    observed = (
        snapshot.datasets["noaaScales"].provenance == "OBSERVED"
        and snapshot.datasets["noaaSolarWind"].provenance == "OBSERVED"
        and snapshot.datasets["noaaKp"].provenance == "OBSERVED"
    )
    vec = CombinationalInputVector(
        rGe1=r_lvl >= 1,
        sGe1=s_lvl >= 1,
        gGe2=g_lvl >= 2,
        bzSouth=bz <= -5.0,
        telemetryObserved=observed,
        severeFlag=(s_lvl >= 3 or g_lvl >= 4 or r_lvl >= 4),
    )
    return {
        "inputs": vec.model_dump(),
        "outputs": evaluate_combinational_gates(vec).model_dump(),
        "tmrHealthyVoter": evaluate_tmr_voter(1, 1, 1).model_dump(),
        "evaluatedAtUtc": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
    }
