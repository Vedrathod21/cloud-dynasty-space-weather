"""Cloud Dynasty Scientific Calculation & Classification Engine — Python Parity Module (Team 01 & Team 05)."""
import math
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional, Sequence, Tuple


def classify_xray_flux(flux_wm2: float) -> Dict[str, object]:
    if not isinstance(flux_wm2, (int, float)) or flux_wm2 <= 0:
        return {
            "flareClass": "Below A1.0",
            "rScaleLevel": 0,
            "rScaleLabel": "R0 · Quiet / None",
            "provenance": "DERIVED",
        }

    if flux_wm2 >= 1e-4:
        letter, base = "X", 1e-4
    elif flux_wm2 >= 1e-5:
        letter, base = "M", 1e-5
    elif flux_wm2 >= 1e-6:
        letter, base = "C", 1e-6
    elif flux_wm2 >= 1e-7:
        letter, base = "B", 1e-7
    else:
        letter, base = "A", 1e-8

    coeff = round(flux_wm2 / base, 1)
    flare_class = f"{letter}{coeff:.1f}"

    if flux_wm2 >= 2e-3:
        lvl, desc = 5, "Extreme"
    elif flux_wm2 >= 1e-3:
        lvl, desc = 4, "Severe"
    elif flux_wm2 >= 1e-4:
        lvl, desc = 3, "Strong"
    elif flux_wm2 >= 5e-5:
        lvl, desc = 2, "Moderate"
    elif flux_wm2 >= 1e-5:
        lvl, desc = 1, "Minor"
    else:
        lvl, desc = 0, "Quiet / None"

    return {
        "flareClass": flare_class,
        "rScaleLevel": lvl,
        "rScaleLabel": f"R{lvl} · {desc}",
        "provenance": "DERIVED",
    }


def classify_proton_flux(flux_pfu: float) -> Dict[str, object]:
    if not isinstance(flux_pfu, (int, float)) or flux_pfu < 10:
        return {"sScaleLevel": 0, "sScaleLabel": "S0 · Quiet / None", "provenance": "DERIVED"}
    if flux_pfu >= 1e5:
        return {"sScaleLevel": 5, "sScaleLabel": "S5 · Extreme", "provenance": "DERIVED"}
    if flux_pfu >= 1e4:
        return {"sScaleLevel": 4, "sScaleLabel": "S4 · Severe", "provenance": "DERIVED"}
    if flux_pfu >= 1e3:
        return {"sScaleLevel": 3, "sScaleLabel": "S3 · Strong", "provenance": "DERIVED"}
    if flux_pfu >= 1e2:
        return {"sScaleLevel": 2, "sScaleLabel": "S2 · Moderate", "provenance": "DERIVED"}
    return {"sScaleLevel": 1, "sScaleLabel": "S1 · Minor", "provenance": "DERIVED"}


def kp_to_g_scale(kp: float) -> Tuple[str, int]:
    if not isinstance(kp, (int, float)) or not math.isfinite(kp) or kp < 5:
        return "G0 Quiet", 0
    if kp >= 9:
        return "G5 Extreme", 5
    if kp >= 8:
        return "G4 Severe", 4
    if kp >= 7:
        return "G3 Strong", 3
    if kp >= 6:
        return "G2 Moderate", 2
    if kp >= 5:
        return "G1 Minor", 1
    return "G0 Quiet", 0


def parse_utc_iso(ts: str) -> datetime:
    normalized = ts.strip()
    if normalized.endswith("Z"):
        normalized = normalized[:-1] + "+00:00"
    dt = datetime.fromisoformat(normalized)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def compute_rolling_24h_kp_max(
    kp_series: Sequence[object],
    reference_time_utc: str,
    allowed_provenance: Tuple[str, ...] = ("OBSERVED", "STALE"),
) -> Dict[str, object]:
    ref_dt = parse_utc_iso(reference_time_utc)
    window_start = ref_dt - timedelta(hours=24)

    deduped: Dict[datetime, float] = {}
    for sample in kp_series:
        prov = getattr(sample, "provenance", None) if not isinstance(sample, dict) else sample.get("provenance")
        kp_val = getattr(sample, "kpValue", None) if not isinstance(sample, dict) else sample.get("kpValue")
        ts_raw = getattr(sample, "timestampUtc", None) if not isinstance(sample, dict) else sample.get("timestampUtc")

        if prov not in allowed_provenance:
            continue
        if not isinstance(kp_val, (int, float)) or kp_val < 0 or kp_val > 9:
            continue
        if not isinstance(ts_raw, str):
            continue
        try:
            dt = parse_utc_iso(ts_raw)
        except ValueError:
            continue

        if dt <= window_start or dt > ref_dt:
            continue
        prev = deduped.get(dt)
        if prev is None or kp_val > prev:
            deduped[dt] = float(kp_val)

    return {
        "maxKp24h": round(max(deduped.values()), 2) if deduped else None,
        "windowStartUtc": window_start.isoformat().replace("+00:00", "Z"),
        "windowEndUtc": ref_dt.isoformat().replace("+00:00", "Z"),
        "sampleCount": len(deduped),
        "provenance": "DERIVED",
    }
