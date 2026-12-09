"""Pytest verification suite for the FastAPI space-weather backend."""
from datetime import datetime, timedelta, timezone
from fastapi.testclient import TestClient
from main import app
from scientific_engine import classify_proton_flux, classify_xray_flux, compute_rolling_24h_kp_max
from swpc_donki_client import build_fallback_snapshot, compute_analytics

client = TestClient(app)


def test_health_endpoint():
    res = client.get("/api/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "nominal"
    assert "timestampUtc" in body


def test_fallback_provenance_and_analytics():
    snap = build_fallback_snapshot("pytest check")
    assert snap.dataFreshnessStatus == "fallback"
    assert len(snap.datasets) == 6
    assert all(d.sourceUrl.startswith("https://") for d in snap.datasets.values())
    assert snap.kpSeries[0].provenance == "SAMPLE"
    assert snap.kpSeries[0].status == "Sample"
    analytics = compute_analytics(snap.events, snap.kpSeries, snap.fetchedAtUtc)
    assert analytics.totalEventsWindow == len(snap.events)
    # SAMPLE Kp records must NOT produce a fabricated maxKp24h
    assert analytics.maxKp24h is None
    assert analytics.kp24hSampleCount == 0


def test_scientific_engine_rolling_24h_kp():
    ref = datetime(2026, 5, 10, 12, 0, 0, tzinfo=timezone.utc)
    ref_iso = ref.isoformat().replace("+00:00", "Z")
    series = [
        {"timestampUtc": (ref - timedelta(hours=24)).isoformat().replace("+00:00", "Z"), "kpValue": 8.0, "provenance": "OBSERVED"},
        {"timestampUtc": (ref - timedelta(hours=23)).isoformat().replace("+00:00", "Z"), "kpValue": 5.33, "provenance": "OBSERVED"},
        {"timestampUtc": (ref - timedelta(hours=2)).isoformat().replace("+00:00", "Z"), "kpValue": 7.0, "provenance": "SAMPLE"},
    ]
    res = compute_rolling_24h_kp_max(series, ref_iso)
    assert res["maxKp24h"] == 5.33
    assert res["sampleCount"] == 1
    assert classify_xray_flux(2.0e-3)["rScaleLevel"] == 5
    assert classify_proton_flux(1.0e5)["sScaleLevel"] == 5


def test_explain_endpoint_fallback_contract():
    res = client.post("/api/explain", json={"audienceLevel": "beginner", "question": "What is a solar flare?"})
    assert res.status_code == 200
    body = res.json()
    assert body["mode"] in ("gemini", "openai-free", "verified-fallback")
    assert set(body["technologyImpacts"].keys()) == {"hfRadio", "gpsGnss", "satelliteOps", "powerGrid"}


def test_fastapi_ai_auto_switching_cache_and_ssrf(monkeypatch):
    import asyncio
    from gemini_explainer import (
        clear_ai_router_state,
        generate_explanation,
        validate_safe_openai_endpoint,
    )

    clear_ai_router_state()
    snap = build_fallback_snapshot("router-test")
    sample_payload = {
        "eventTitle": "Solar Flare X1.0",
        "plainLanguageSummary": "Observed X1.0 solar flare caused minor sunlit HF radio attenuation.",
        "scientificMechanism": "Solar X-ray photons temporarily increased D-layer ionospheric ionization.",
        "observedVsForecast": "Sample dataset active; no fabricated predictions.",
        "technologyImpacts": {
            "hfRadio": {"statusLevel": "Moderate", "explanation": "Sunlit HF fadeout.", "operationalNote": "R3 paths."},
            "gpsGnss": {"statusLevel": "Low", "explanation": "Minor range error.", "operationalNote": "Dual-band nominal."},
            "satelliteOps": {"statusLevel": "Minimal", "explanation": "Nominal LEO drag.", "operationalNote": "Nominal."},
            "powerGrid": {"statusLevel": "Minimal", "explanation": "Nominal.", "operationalNote": "Nominal."},
        },
        "uncertaintyAndLimits": "Does not predict local power blackouts or surface health effects.",
        "sourcesCited": ["NOAA SWPC", "NASA DONKI"],
    }

    attempts = []

    async def fake_gemini(model_name, _prompt):
        attempts.append(model_name)
        if model_name == "gemini-4-hydrogen":
            raise RuntimeError("429 RESOURCE_EXHAUSTED")
        return sample_payload

    out1 = asyncio.run(
        generate_explanation(
            event=None,
            snapshot=snap,
            question="FastAPI router check",
            audience_level="beginner",
            provider_preference="gemini",
            gemini_runner=fake_gemini,
        )
    )
    assert out1.mode == "gemini"
    assert out1.model == "gemini-3.1-flash-lite"
    assert attempts == ["gemini-4-hydrogen", "gemini-3.1-flash-lite"]
    assert out1.cacheHit is False

    out2 = asyncio.run(
        generate_explanation(
            event=None,
            snapshot=snap,
            question="FastAPI router check",
            audience_level="beginner",
            provider_preference="gemini",
        )
    )
    assert out2.cacheHit is True
    assert out2.model == "gemini-3.1-flash-lite"

    clear_ai_router_state()
    monkeypatch.setenv("GROQ_API_KEY", "test-groq-placeholder")

    async def fail_gemini(_model, _prompt):
        raise RuntimeError("403 PERMISSION_DENIED")

    async def fake_openai(provider_id, _endpoint, _model, _prompt):
        assert provider_id == "groq"
        return sample_payload

    out3 = asyncio.run(
        generate_explanation(
            event=None,
            snapshot=snap,
            question="Cross provider check",
            audience_level="intermediate",
            provider_preference="auto",
            gemini_runner=fail_gemini,
            openai_runner=fake_openai,
        )
    )
    assert out3.mode == "openai-free"
    assert out3.provider == "Groq Free LPU"

    default_url = "https://api.openai.com/v1/chat/completions"
    assert validate_safe_openai_endpoint("http://127.0.0.1:8000", default_url) == default_url
    assert validate_safe_openai_endpoint("https://169.254.169.254/meta", default_url) == default_url
    assert (
        validate_safe_openai_endpoint("https://api.groq.com/openai/v1/chat/completions", default_url)
        == "https://api.groq.com/openai/v1/chat/completions"
    )
    clear_ai_router_state()


def test_fastapi_logic_design_formal_verification():
    from logic_design_engine import (
        CombinationalInputVector,
        evaluate_combinational_gates,
        evaluate_tmr_voter,
    )

    for mask in range(32):
        r = bool(mask & 1)
        s = bool(mask & 2)
        g = bool(mask & 4)
        bz = bool(mask & 8)
        obs = bool(mask & 16)
        out = evaluate_combinational_gates(
            CombinationalInputVector(rGe1=r, sGe1=s, gGe2=g, bzSouth=bz, telemetryObserved=obs)
        )
        assert out.telemetryHoldGate == (not obs)
        assert out.hfRadioFadeGate == (r and obs)
        assert out.polarRadiationGate == (s and obs)
        assert out.gicGridWatchGate == ((g or bz) and obs)
        assert out.spacecraftSafeguardGate == (r and s and bz and obs)

    for mask in range(8):
        a, b, c = (mask & 1) > 0, (mask & 2) > 0, (mask & 4) > 0
        res = evaluate_tmr_voter(int(a), int(b), int(c))
        assert res.votedOutput == (1 if (a + b + c) >= 2 else 0)

    logic_res = client.get("/api/logic/evaluate")
    assert logic_res.status_code == 200
    body = logic_res.json()
    assert body["outputs"]["rtlStateBits"] in ("000", "001", "010", "011", "100")
