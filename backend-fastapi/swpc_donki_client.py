"""Live NOAA SWPC and NASA DONKI ETL client with retries, GOES feeds, strict provenance, and fallback (Team 02)."""
import asyncio
import math
import os
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple
import httpx

from models import (
    DatasetHealth,
    DatasetKey,
    FlareCountItem,
    GoesProtonSample,
    GoesXraySample,
    KpBinItem,
    KpIndexSample,
    ScaleStatus,
    SolarEvent,
    SolarWindSample,
    SpaceWeatherAnalytics,
    SpaceWeatherSnapshot,
)
from scientific_engine import (
    classify_proton_flux,
    classify_xray_flux,
    compute_rolling_24h_kp_max,
    kp_to_g_scale,
    parse_utc_iso,
)

CACHE_TTL_SECONDS = 300
_cache_lock = asyncio.Lock()
_cached_snapshot: Optional[SpaceWeatherSnapshot] = None
_cached_at: float = 0.0


def _scale_label(category: str, level: int) -> str:
    names = {0: "Quiet / None", 1: "Minor", 2: "Moderate", 3: "Strong", 4: "Severe", 5: "Extreme"}
    return f"{category}{level} · {names.get(level, 'Observed')}"


def _flare_to_r_scale(class_type: str) -> Tuple[str, int]:
    upper = (class_type or "").upper().strip()
    if upper.startswith("X"):
        try:
            val = float(upper[1:])
        except ValueError:
            val = 1.0
        if val >= 20:
            return "R5 Extreme", 5
        if val >= 10:
            return "R4 Severe", 4
        return "R3 Strong", 3
    if upper.startswith("M"):
        try:
            val = float(upper[1:])
        except ValueError:
            val = 1.0
        return ("R2 Moderate", 2) if val >= 5 else ("R1 Minor", 1)
    return "R0 Background", 0


def _freshness_seconds(observed_at_utc: Optional[str], ref_dt: datetime) -> Optional[int]:
    if not observed_at_utc:
        return None
    try:
        obs_dt = parse_utc_iso(observed_at_utc)
        return max(0, round((ref_dt - obs_dt).total_seconds()))
    except ValueError:
        return None


def _sanitize_http_url(raw: Any, fallback: str) -> str:
    if not isinstance(raw, str) or not raw.strip():
        return fallback
    val = raw.strip()
    if val.startswith("https://") or val.startswith("http://"):
        return val
    return fallback


DATASET_URLS: Dict[DatasetKey, str] = {
    "noaaScales": "https://services.swpc.noaa.gov/products/noaa-scales.json",
    "noaaKp": "https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json",
    "noaaSolarWind": "https://services.swpc.noaa.gov/json/rtsw/rtsw_wind_1m.json",
    "noaaXray": "https://services.swpc.noaa.gov/json/goes/primary/xrays-1-day.json",
    "noaaProton": "https://services.swpc.noaa.gov/json/goes/primary/integral-protons-1-day.json",
    "nasaDonki": "https://kauai.ccmc.gsfc.nasa.gov/DONKI/",
}


def _build_health(
    dataset: DatasetKey,
    source: str,
    label: str,
    units: str,
    observed_at_utc: Optional[str],
    now_iso: str,
    ref_dt: datetime,
    data_status: str,
    provenance: str,
    validation_status: str,
    record_count: int,
    error: Optional[str] = None,
) -> DatasetHealth:
    return DatasetHealth(
        source=source,
        sourceUrl=DATASET_URLS[dataset],
        dataset=dataset,
        label=label,
        observedAtUtc=observed_at_utc,
        fetchedAtUtc=now_iso,
        receivedAtUtc=now_iso,
        dataStatus=data_status,  # type: ignore[arg-type]
        provenance=provenance,  # type: ignore[arg-type]
        units=units,
        validationStatus=validation_status,  # type: ignore[arg-type]
        error=error,
        freshnessSeconds=_freshness_seconds(observed_at_utc, ref_dt),
        recordCount=record_count,
    )


def compute_analytics(
    events: List[SolarEvent],
    kp_series: List[KpIndexSample],
    reference_time_utc: Optional[str] = None,
) -> SpaceWeatherAnalytics:
    ref_iso = reference_time_utc or datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    counts = {"C": 0, "M": 0, "X": 0, "Other": 0}
    cme_speeds: List[int] = []
    for ev in events:
        if ev.category == "FLR":
            cls = ev.officialClassification.strip().upper()
            if cls.startswith("X"):
                counts["X"] += 1
            elif cls.startswith("M"):
                counts["M"] += 1
            elif cls.startswith("C"):
                counts["C"] += 1
            else:
                counts["Other"] += 1
        if ev.category == "CME" and ev.measuredSpeedKms is not None:
            cme_speeds.append(ev.measuredSpeedKms)

    kp_bins = {
        "Kp 0–2 (Quiet)": 0,
        "Kp 3–4 (Unsettled/Active)": 0,
        "Kp 5–6 (G1–G2 Storm)": 0,
        "Kp 7–9 (G3–G5 Storm)": 0,
    }
    observed_kp = [k for k in kp_series if k.provenance in ("OBSERVED", "STALE")]
    for kp in observed_kp:
        if kp.kpValue < 3:
            kp_bins["Kp 0–2 (Quiet)"] += 1
        elif kp.kpValue < 5:
            kp_bins["Kp 3–4 (Unsettled/Active)"] += 1
        elif kp.kpValue < 7:
            kp_bins["Kp 5–6 (G1–G2 Storm)"] += 1
        else:
            kp_bins["Kp 7–9 (G3–G5 Storm)"] += 1

    rolling = compute_rolling_24h_kp_max(kp_series, ref_iso, allowed_provenance=("OBSERVED", "STALE"))
    avg_speed = round(sum(cme_speeds) / len(cme_speeds)) if cme_speeds else None
    peak_speed = max(cme_speeds) if cme_speeds else None

    return SpaceWeatherAnalytics(
        flareClassCounts=[FlareCountItem(classLabel=k, count=v) for k, v in counts.items()],
        kpDistribution=[KpBinItem(rangeLabel=k, count=v) for k, v in kp_bins.items()],
        averageCmeSpeedKms=avg_speed,
        peakCmeSpeedKms=peak_speed,
        maxKp24h=rolling["maxKp24h"],  # type: ignore[arg-type]
        kp24hWindowStartUtc=str(rolling["windowStartUtc"]),
        kp24hWindowEndUtc=str(rolling["windowEndUtc"]),
        kp24hSampleCount=int(rolling["sampleCount"]),  # type: ignore[arg-type]
        totalEventsWindow=len(events),
        provenance="DERIVED",
        methodologyNote=(
            "Descriptive statistical summary computed over retrieved NASA DONKI & NOAA SWPC records. "
            "24h max Kp strictly evaluates observed Kp samples within (windowEnd - 24h, windowEnd] UTC, "
            "excluding SAMPLE/SIMULATED fallback records. Correlation does not imply local outage causation."
        ),
    )


def build_fallback_snapshot(reason: Optional[str] = None) -> SpaceWeatherSnapshot:
    now = datetime.now(timezone.utc)
    now_iso = now.isoformat().replace("+00:00", "Z")
    err_note = reason or "Upstream feed unreachable; displaying labeled SAMPLE reference data"

    # SAMPLE time series clearly tagged provenance="SAMPLE" — never disguised as "OBSERVED"
    solar_wind_series = []
    for i in range(18):
        t = (now - timedelta(minutes=(17 - i) * 10)).isoformat().replace("+00:00", "Z")
        solar_wind_series.append(
            SolarWindSample(
                timestampUtc=t,
                speedKms=round(432 + math.sin(i * 0.45) * 28 + i * 2.1),
                densityCm3=round(4.6 + math.cos(i * 0.5) * 1.3, 2),
                bzNt=round(-2.8 + math.sin(i * 0.6) * 3.1, 2),
                btNt=round(6.4 + abs(math.cos(i * 0.4)) * 2.4, 2),
                provenance="SAMPLE",
                source="Reference Archive (SAMPLE)",
            )
        )

    kp_series = [
        KpIndexSample(timestampUtc=(now - timedelta(hours=12)).isoformat().replace("+00:00", "Z"), kpValue=3.33, status="Sample", provenance="SAMPLE", gScale="G0", source="Reference Archive (SAMPLE)"),
        KpIndexSample(timestampUtc=(now - timedelta(hours=9)).isoformat().replace("+00:00", "Z"), kpValue=4.67, status="Sample", provenance="SAMPLE", gScale="G1", source="Reference Archive (SAMPLE)"),
        KpIndexSample(timestampUtc=(now - timedelta(hours=6)).isoformat().replace("+00:00", "Z"), kpValue=3.67, status="Sample", provenance="SAMPLE", gScale="G0", source="Reference Archive (SAMPLE)"),
        KpIndexSample(timestampUtc=(now - timedelta(hours=3)).isoformat().replace("+00:00", "Z"), kpValue=3.00, status="Sample", provenance="SAMPLE", gScale="G0", source="Reference Archive (SAMPLE)"),
        KpIndexSample(timestampUtc=now_iso, kpValue=3.33, status="Sample", provenance="SAMPLE", gScale="G0", source="Reference Archive (SAMPLE)"),
    ]

    events = [
        SolarEvent(
            id="REF-DONKI-FLR-20240514-X87",
            source="NASA DONKI",
            category="FLR",
            title="Solar Flare Class X8.7 (Verified Reference Event)",
            officialClassification="X8.7 Solar Flare",
            severityScale="R3 Strong",
            severityRank=3,
            startTimeUtc="2024-05-14T16:46:00Z",
            peakTimeUtc="2024-05-14T16:51:00Z",
            sourceLocation="S18W89",
            activeRegion="AR 13664",
            summaryNote=f"Reference Solar Cycle 25 event from NASA DONKI archive ({err_note}).",
            sourceUrl="https://kauai.ccmc.gsfc.nasa.gov/DONKI/",
            provenance="SAMPLE",
            isFallback=True,
        ),
        SolarEvent(
            id="REF-DONKI-CME-20240510-HALO",
            source="NASA DONKI",
            category="CME",
            title="Earth-Directed Halo Coronal Mass Ejection (Reference)",
            officialClassification="Halo CME · 1,450 km/s",
            severityScale="CME High Speed",
            severityRank=4,
            startTimeUtc="2024-05-10T06:54:00Z",
            measuredSpeedKms=1450,
            sourceLocation="S18W17",
            activeRegion="AR 13664",
            summaryNote="Verified NASA DONKI historical Halo CME measurement preserved as SAMPLE fallback.",
            sourceUrl="https://kauai.ccmc.gsfc.nasa.gov/DONKI/",
            provenance="SAMPLE",
            isFallback=True,
        ),
    ]

    datasets: Dict[DatasetKey, DatasetHealth] = {
        "noaaScales": _build_health("noaaScales", "NOAA SWPC", "NOAA R/S/G Scales", "Scale 0-5", None, now_iso, now, "unavailable", "UNAVAILABLE", "invalid", 0, err_note),
        "noaaKp": _build_health("noaaKp", "NOAA SWPC", "Planetary Kp Index", "Kp (0-9)", None, now_iso, now, "degraded", "SAMPLE", "partial", len(kp_series), err_note),
        "noaaSolarWind": _build_health("noaaSolarWind", "NOAA SWPC L1", "L1 Solar Wind & IMF", "km/s, p/cm3, nT", None, now_iso, now, "degraded", "SAMPLE", "partial", len(solar_wind_series), err_note),
        "noaaXray": _build_health("noaaXray", "NOAA GOES", "GOES X-Ray Flux (0.1-0.8nm)", "W/m^2", None, now_iso, now, "unavailable", "UNAVAILABLE", "invalid", 0, err_note),
        "noaaProton": _build_health("noaaProton", "NOAA GOES", "GOES Proton Flux (>=10 MeV)", "pfu", None, now_iso, now, "unavailable", "UNAVAILABLE", "invalid", 0, err_note),
        "nasaDonki": _build_health("nasaDonki", "NASA DONKI", "Solar Events (FLR/CME/GST)", "events", None, now_iso, now, "degraded", "SAMPLE", "partial", len(events), err_note),
    }

    return SpaceWeatherSnapshot(
        fetchedAtUtc=now_iso,
        dataFreshnessStatus="fallback",
        datasets=datasets,
        scales={
            "r": ScaleStatus(category="R", name="Radio Blackouts", level=0, label=_scale_label("R", 0), minorEffects="NOAA SWPC scales feed currently unavailable.", timestampUtc=now_iso, provenance="UNAVAILABLE"),
            "s": ScaleStatus(category="S", name="Solar Radiation Storms", level=0, label=_scale_label("S", 0), minorEffects="NOAA SWPC scales feed currently unavailable.", timestampUtc=now_iso, provenance="UNAVAILABLE"),
            "g": ScaleStatus(category="G", name="Geomagnetic Storms", level=0, label=_scale_label("G", 0), minorEffects="NOAA SWPC scales feed currently unavailable.", timestampUtc=now_iso, provenance="UNAVAILABLE"),
        },
        latestSolarWind=solar_wind_series[-1],
        solarWindSeries=solar_wind_series,
        kpSeries=kp_series,
        latestGoesXray=None,
        goesXraySeries=[],
        latestGoesProton=None,
        goesProtonSeries=[],
        events=events,
        analytics=compute_analytics(events, kp_series, now_iso),
    )


async def _fetch_json_with_retry(client: httpx.AsyncClient, url: str, retries: int = 2) -> Any:
    last_exc: Optional[Exception] = None
    for attempt in range(retries + 1):
        try:
            resp = await client.get(url, headers={"Accept": "application/json", "User-Agent": "CloudDynasty-FastAPI/1.1"})
            if resp.status_code in (502, 503, 504) and attempt < retries:
                await asyncio.sleep(0.3 * (2 ** attempt))
                continue
            resp.raise_for_status()
            return resp.json()
        except httpx.HTTPStatusError as exc:
            if exc.response.status_code < 500 or attempt >= retries:
                raise
            last_exc = exc
            await asyncio.sleep(0.3 * (2 ** attempt))
        except Exception as exc:
            last_exc = exc
            if attempt < retries:
                await asyncio.sleep(0.3 * (2 ** attempt))
    if last_exc:
        raise last_exc
    raise RuntimeError(f"Failed fetching {url}")


async def get_space_weather_snapshot(force_refresh: bool = False) -> SpaceWeatherSnapshot:
    global _cached_snapshot, _cached_at

    async with _cache_lock:
        if not force_refresh and _cached_snapshot is not None and (time.monotonic() - _cached_at) < CACHE_TTL_SECONDS:
            return _cached_snapshot.model_copy(
                update={
                    "dataFreshnessStatus": "fallback"
                    if _cached_snapshot.dataFreshnessStatus == "fallback"
                    else "cached"
                }
            )

        fallback = build_fallback_snapshot()
        nasa_key = os.getenv("NASA_API_KEY", "DEMO_KEY")
        now = datetime.now(timezone.utc)
        start_date = (now - timedelta(days=21)).strftime("%Y-%m-%d")
        end_date = now.strftime("%Y-%m-%d")
        now_iso = now.isoformat().replace("+00:00", "Z")

        async with httpx.AsyncClient(timeout=5.5) as client:
            tasks = [
                _fetch_json_with_retry(client, "https://services.swpc.noaa.gov/products/noaa-scales.json"),
                _fetch_json_with_retry(client, "https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json"),
                _fetch_json_with_retry(client, "https://services.swpc.noaa.gov/json/rtsw/rtsw_wind_1m.json"),
                _fetch_json_with_retry(client, "https://services.swpc.noaa.gov/json/rtsw/rtsw_mag_1m.json"),
                _fetch_json_with_retry(client, "https://services.swpc.noaa.gov/json/goes/primary/xrays-1-day.json"),
                _fetch_json_with_retry(client, "https://services.swpc.noaa.gov/json/goes/primary/integral-protons-1-day.json"),
                _fetch_json_with_retry(client, "https://services.swpc.noaa.gov/products/alerts.json"),
                _fetch_json_with_retry(client, f"https://api.nasa.gov/DONKI/FLR?startDate={start_date}&endDate={end_date}&api_key={nasa_key}"),
                _fetch_json_with_retry(client, f"https://api.nasa.gov/DONKI/CME?startDate={start_date}&endDate={end_date}&api_key={nasa_key}"),
                _fetch_json_with_retry(client, f"https://api.nasa.gov/DONKI/GST?startDate={start_date}&endDate={end_date}&api_key={nasa_key}"),
            ]
            results = await asyncio.gather(*tasks, return_exceptions=True)

        scales_raw, kp_raw, plasma_raw, mag_raw, xray_raw, proton_raw, alerts_raw, flr_raw, cme_raw, gst_raw = results
        datasets: Dict[DatasetKey, DatasetHealth] = dict(fallback.datasets)
        live_count = 0

        scales = dict(fallback.scales)
        if isinstance(scales_raw, dict) and "0" in scales_raw:
            curr = scales_raw["0"]
            r_lvl = int(curr.get("R", {}).get("Scale", 0) or 0)
            s_lvl = int(curr.get("S", {}).get("Scale", 0) or 0)
            g_lvl = int(curr.get("G", {}).get("Scale", 0) or 0)
            scales = {
                "r": ScaleStatus(category="R", name="Radio Blackouts", level=r_lvl, label=_scale_label("R", r_lvl), minorEffects="NOAA SWPC scale observation.", timestampUtc=now_iso, provenance="OBSERVED"),
                "s": ScaleStatus(category="S", name="Solar Radiation Storms", level=s_lvl, label=_scale_label("S", s_lvl), minorEffects="NOAA SWPC scale observation.", timestampUtc=now_iso, provenance="OBSERVED"),
                "g": ScaleStatus(category="G", name="Geomagnetic Storms", level=g_lvl, label=_scale_label("G", g_lvl), minorEffects="NOAA SWPC scale observation.", timestampUtc=now_iso, provenance="OBSERVED"),
            }
            datasets["noaaScales"] = _build_health("noaaScales", "NOAA SWPC", "NOAA R/S/G Scales", "Scale 0-5", now_iso, now_iso, now, "ok", "OBSERVED", "valid", 3)
            live_count += 1

        kp_series = fallback.kpSeries
        if isinstance(kp_raw, list) and len(kp_raw) > 0:
            parsed_kp: List[KpIndexSample] = []
            kp_rows = kp_raw[1:] if isinstance(kp_raw[0], list) else kp_raw
            for row in kp_rows[-24:]:
                try:
                    t_raw = str(row[0]) if isinstance(row, list) else str(row.get("time_tag", ""))
                    raw_val = row[1] if isinstance(row, list) else row.get("Kp", row.get("kp_index"))
                    kp_val = float(raw_val)
                    iso = t_raw if ("T" in t_raw and t_raw.endswith("Z")) else (t_raw.replace(" ", "T") + "Z" if "T" not in t_raw else t_raw + "Z")
                    g_lbl, _ = kp_to_g_scale(kp_val)
                    parsed_kp.append(KpIndexSample(timestampUtc=iso, kpValue=round(kp_val, 2), status="Observed", provenance="OBSERVED", gScale=g_lbl.split(" ")[0], source="NOAA SWPC Kp"))
                except (IndexError, ValueError, TypeError, AttributeError):
                    continue
            if parsed_kp:
                kp_series = parsed_kp
                fresh_kp = _freshness_seconds(kp_series[-1].timestampUtc, now)
                is_stale_kp = fresh_kp is not None and fresh_kp > 21600
                if is_stale_kp:
                    kp_series = [k.model_copy(update={"provenance": "STALE"}) for k in kp_series]
                datasets["noaaKp"] = _build_health(
                    "noaaKp",
                    "NOAA SWPC",
                    "Planetary Kp Index",
                    "Kp (0-9)",
                    kp_series[-1].timestampUtc,
                    now_iso,
                    now,
                    "degraded" if is_stale_kp else "ok",
                    "STALE" if is_stale_kp else "OBSERVED",
                    "valid",
                    len(kp_series),
                )
                live_count += 1

        wind_series = fallback.solarWindSeries
        if isinstance(plasma_raw, list) and len(plasma_raw) > 0:
            mag_map: Dict[str, Tuple[float, float, bool]] = {}
            if isinstance(mag_raw, list):
                for m_row in mag_raw[:600]:
                    if not isinstance(m_row, dict):
                        continue
                    try:
                        t_key = str(m_row.get("time_tag", ""))[:16]
                        bz = round(float(m_row.get("bz_gsm") if m_row.get("bz_gsm") is not None else m_row.get("bz_gse", 0.0)), 2)
                        bt = round(float(m_row.get("bt", 0.0)), 2)
                        is_act = bool(m_row.get("active", False))
                        prev = mag_map.get(t_key)
                        if prev is None or (not prev[2] and is_act):
                            mag_map[t_key] = (bz, bt, is_act)
                    except (ValueError, TypeError):
                        continue
            wind_by_min: Dict[str, Tuple[SolarWindSample, bool]] = {}
            for p_row in plasma_raw[:600]:
                if not isinstance(p_row, dict):
                    continue
                try:
                    t_raw = str(p_row.get("time_tag", ""))
                    spd = float(p_row.get("proton_speed"))
                    dens = float(p_row.get("proton_density"))
                    if spd <= 0 or dens < 0:
                        continue
                    t_key = t_raw[:16]
                    is_act = bool(p_row.get("active", False))
                    prev_w = wind_by_min.get(t_key)
                    if prev_w is None or (not prev_w[1] and is_act):
                        bz, bt, _ = mag_map.get(t_key, (0.0, 5.0, False))
                        iso = t_raw if t_raw.endswith("Z") else t_raw + "Z"
                        wind_by_min[t_key] = (SolarWindSample(timestampUtc=iso, speedKms=round(spd), densityCm3=round(dens, 2), bzNt=bz, btNt=bt, provenance="OBSERVED", source=f"NOAA SWPC RTSW ({p_row.get('source', 'L1')})"), is_act)
                except (ValueError, TypeError):
                    continue
            if wind_by_min:
                chron = sorted((v[0] for v in wind_by_min.values()), key=lambda s: s.timestampUtc)
                wind_series = chron[-24:]
                fresh_wind = _freshness_seconds(wind_series[-1].timestampUtc, now)
                is_stale_wind = fresh_wind is not None and fresh_wind > 1800
                if is_stale_wind:
                    wind_series = [w.model_copy(update={"provenance": "STALE"}) for w in wind_series]
                datasets["noaaSolarWind"] = _build_health(
                    "noaaSolarWind",
                    "NOAA SWPC RTSW",
                    "L1 Solar Wind & IMF",
                    "km/s, p/cm3, nT",
                    wind_series[-1].timestampUtc,
                    now_iso,
                    now,
                    "degraded" if is_stale_wind else "ok",
                    "STALE" if is_stale_wind else "OBSERVED",
                    "valid",
                    len(wind_series),
                )
                live_count += 1

        goes_xray_series: List[GoesXraySample] = []
        if isinstance(xray_raw, list):
            for x_row in xray_raw:
                if not isinstance(x_row, dict) or x_row.get("energy") != "0.1-0.8nm":
                    continue
                try:
                    flux = float(x_row.get("flux", 0))
                    if flux <= 0:
                        continue
                    cls = classify_xray_flux(flux)
                    goes_xray_series.append(
                        GoesXraySample(
                            timestampUtc=str(x_row.get("time_tag")),
                            satellite=int(x_row.get("satellite", 18)),
                            fluxWm2=flux,
                            energyChannel="0.1-0.8nm",
                            flareClass=str(cls["flareClass"]),
                            rScaleLevel=int(cls["rScaleLevel"]),  # type: ignore[arg-type]
                            provenance="OBSERVED",
                            source=f"NOAA GOES-{x_row.get('satellite', 18)}",
                        )
                    )
                except (ValueError, TypeError):
                    continue
            goes_xray_series = goes_xray_series[-24:]
            if goes_xray_series:
                fresh_x = _freshness_seconds(goes_xray_series[-1].timestampUtc, now)
                is_stale_x = fresh_x is not None and fresh_x > 1800
                if is_stale_x:
                    goes_xray_series = [x.model_copy(update={"provenance": "STALE"}) for x in goes_xray_series]
                datasets["noaaXray"] = _build_health("noaaXray", "NOAA GOES", "GOES X-Ray Flux (0.1-0.8nm)", "W/m^2", goes_xray_series[-1].timestampUtc, now_iso, now, "degraded" if is_stale_x else "ok", "STALE" if is_stale_x else "OBSERVED", "valid", len(goes_xray_series))
                live_count += 1

        goes_proton_series: List[GoesProtonSample] = []
        if isinstance(proton_raw, list):
            for pr_row in proton_raw:
                if not isinstance(pr_row, dict) or pr_row.get("energy") != ">=10 MeV":
                    continue
                try:
                    flux = float(pr_row.get("flux", 0))
                    if flux < 0:
                        continue
                    cls = classify_proton_flux(flux)
                    goes_proton_series.append(
                        GoesProtonSample(
                            timestampUtc=str(pr_row.get("time_tag")),
                            satellite=int(pr_row.get("satellite", 18)),
                            fluxPfu=flux,
                            energyChannel=">=10 MeV",
                            sScaleLevel=int(cls["sScaleLevel"]),  # type: ignore[arg-type]
                            provenance="OBSERVED",
                            source=f"NOAA GOES-{pr_row.get('satellite', 18)}",
                        )
                    )
                except (ValueError, TypeError):
                    continue
            goes_proton_series = goes_proton_series[-24:]
            if goes_proton_series:
                fresh_p = _freshness_seconds(goes_proton_series[-1].timestampUtc, now)
                is_stale_p = fresh_p is not None and fresh_p > 1800
                if is_stale_p:
                    goes_proton_series = [p.model_copy(update={"provenance": "STALE"}) for p in goes_proton_series]
                datasets["noaaProton"] = _build_health("noaaProton", "NOAA GOES", "GOES Proton Flux (>=10 MeV)", "pfu", goes_proton_series[-1].timestampUtc, now_iso, now, "degraded" if is_stale_p else "ok", "STALE" if is_stale_p else "OBSERVED", "valid", len(goes_proton_series))
                live_count += 1

        collected: List[SolarEvent] = []
        nasa_ok = False
        if isinstance(flr_raw, list):
            nasa_ok = True
            for item in flr_raw[-15:]:
                cls = str(item.get("classType") or "C1.0")
                r_lbl, r_rank = _flare_to_r_scale(cls)
                collected.append(
                    SolarEvent(
                        id=str(item.get("flrID") or f"FLR-{item.get('beginTime')}"),
                        source="NASA DONKI",
                        category="FLR",
                        title=f"Solar Flare {cls}",
                        officialClassification=f"{cls} Solar Flare",
                        severityScale=r_lbl,
                        severityRank=r_rank,
                        startTimeUtc=str(item.get("beginTime") or now_iso),
                        peakTimeUtc=str(item["peakTime"]) if item.get("peakTime") else None,
                        sourceLocation=str(item["sourceLocation"]) if item.get("sourceLocation") else None,
                        activeRegion=f"AR {item['activeRegionNum']}" if item.get("activeRegionNum") else None,
                        summaryNote=str(item.get("note") or f"GOES X-ray flare {cls} recorded in NASA DONKI.")[:320],
                        sourceUrl=str(item.get("link") or "https://kauai.ccmc.gsfc.nasa.gov/DONKI/"),
                        provenance="OBSERVED",
                        isFallback=False,
                    )
                )

        if isinstance(cme_raw, list):
            nasa_ok = True
            for item in cme_raw[-15:]:
                analyses = item.get("cmeAnalyses") or []
                first = analyses[0] if isinstance(analyses, list) and analyses else {}
                speed = round(float(first["speed"])) if isinstance(first, dict) and first.get("speed") else None
                rank = 4 if (speed or 0) >= 1500 else 3 if (speed or 0) >= 900 else 2 if (speed or 0) >= 500 else 1
                collected.append(
                    SolarEvent(
                        id=str(item.get("activityID") or f"CME-{item.get('startTime')}"),
                        source="NASA DONKI",
                        category="CME",
                        title=f"Coronal Mass Ejection · {speed} km/s" if speed else "Coronal Mass Ejection",
                        officialClassification=f"Type {first.get('type')} CME" if first.get("type") else "Coronal Mass Ejection",
                        severityScale=f"{speed} km/s" if speed else "Observed CME",
                        severityRank=rank,
                        startTimeUtc=str(item.get("startTime") or now_iso),
                        sourceLocation=str(item["sourceLocation"]) if item.get("sourceLocation") else None,
                        measuredSpeedKms=speed,
                        summaryNote=str(item.get("note") or "Coronal mass ejection cataloged in NASA DONKI.")[:320],
                        sourceUrl=str(item.get("link") or "https://kauai.ccmc.gsfc.nasa.gov/DONKI/"),
                        provenance="OBSERVED",
                        isFallback=False,
                    )
                )

        if isinstance(gst_raw, list):
            nasa_ok = True
            for item in gst_raw[-10:]:
                kps = item.get("allKpIndex") or []
                max_kp = max((float(k.get("kpIndex", 0)) for k in kps if isinstance(k, dict)), default=0.0)
                g_lbl, g_rank = kp_to_g_scale(max_kp)
                collected.append(
                    SolarEvent(
                        id=str(item.get("gstID") or f"GST-{item.get('startTime')}"),
                        source="NASA DONKI",
                        category="GST",
                        title=f"Geomagnetic Storm · Kp {max_kp:.1f}",
                        officialClassification=f"{g_lbl} Geomagnetic Storm",
                        severityScale=g_lbl,
                        severityRank=g_rank,
                        startTimeUtc=str(item.get("startTime") or now_iso),
                        kpIndex=max_kp,
                        summaryNote=f"Geomagnetic storm interval observed with peak planetary Kp index {max_kp:.1f}.",
                        sourceUrl=_sanitize_http_url(item.get("link"), "https://kauai.ccmc.gsfc.nasa.gov/DONKI/"),
                        provenance="OBSERVED",
                        isFallback=False,
                    )
                )

        if isinstance(alerts_raw, list):
            for alert in alerts_raw[:4]:
                if not isinstance(alert, dict):
                    continue
                msg = str(alert.get("message") or "")
                iso = str(alert.get("issue_datetime") or now_iso)
                collected.append(
                    SolarEvent(
                        id=f"SWPC-{alert.get('product_id', 'ALT')}-{iso}",
                        source="NOAA SWPC",
                        category="ALERT",
                        title=f"NOAA SWPC Bulletin ({alert.get('product_id', 'SWPC')})",
                        officialClassification=f"Product {alert.get('product_id', 'SWPC')}",
                        severityScale="Official Bulletin",
                        severityRank=2,
                        startTimeUtc=iso,
                        summaryNote=" ".join(msg.split())[:320] or "NOAA SWPC space weather bulletin.",
                        sourceUrl="https://www.swpc.noaa.gov/products/alerts-watches-and-warnings",
                        provenance="FORECAST",
                        isFallback=False,
                    )
                )

        final_events = collected if nasa_ok else (collected + fallback.events if collected else fallback.events)
        final_events.sort(key=lambda e: e.startTimeUtc, reverse=True)
        final_events = final_events[:24]
        if nasa_ok and collected:
            datasets["nasaDonki"] = _build_health("nasaDonki", "NASA DONKI", "Solar Events (FLR/CME/GST)", "events", final_events[0].startTimeUtc, now_iso, now, "ok", "OBSERVED", "valid", len(final_events))
            live_count += 1

        freshness = "live" if live_count == 6 else "partial" if live_count > 0 else "fallback"

        snapshot = SpaceWeatherSnapshot(
            fetchedAtUtc=now_iso,
            dataFreshnessStatus=freshness,  # type: ignore[arg-type]
            datasets=datasets,
            scales=scales,
            latestSolarWind=wind_series[-1] if wind_series else None,
            solarWindSeries=wind_series,
            kpSeries=kp_series,
            latestGoesXray=goes_xray_series[-1] if goes_xray_series else None,
            goesXraySeries=goes_xray_series,
            latestGoesProton=goes_proton_series[-1] if goes_proton_series else None,
            goesProtonSeries=goes_proton_series,
            events=final_events,
            analytics=compute_analytics(final_events, kp_series, now_iso),
        )
        _cached_snapshot = snapshot
        _cached_at = time.monotonic()
        return snapshot
