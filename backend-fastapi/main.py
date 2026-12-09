"""Cloud Dynasty Space Weather Intelligence — FastAPI Service (Team 03)."""
import os
from datetime import datetime, timezone
from fastapi import FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware

from gemini_explainer import generate_explanation
from logic_design_engine import evaluate_snapshot_logic
from models import ExplanationRequest, ExplanationResponse, SpaceWeatherSnapshot
from swpc_donki_client import get_space_weather_snapshot

app = FastAPI(
    title="Cloud Dynasty Space Weather Intelligence API",
    version="1.0.0",
    description="Unified FastAPI backend for NASA DONKI & NOAA SWPC telemetry, analytics, and grounded Gemini explanations.",
    docs_url="/docs",
)

_cors_origins = ["http://localhost:3000", "http://127.0.0.1:3000"]
for _extra in (os.getenv("ALLOWED_ORIGINS") or "").split(","):
    if _extra.strip():
        _cors_origins.append(_extra.strip())
for _vercel_host_var in ("VERCEL_URL", "VERCEL_PROJECT_PRODUCTION_URL"):
    _host = (os.getenv(_vercel_host_var) or "").strip()
    if _host:
        _cors_origins.append(f"https://{_host}")

app.add_middleware(
    CORSMiddleware,
    allow_origins=list(dict.fromkeys(_cors_origins)),
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)


@app.get("/api/health")
async def health():
    return {
        "status": "nominal",
        "service": "cloud-dynasty-space-weather-fastapi",
        "timestampUtc": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
    }


@app.get("/api/space-weather", response_model=SpaceWeatherSnapshot)
async def space_weather(refresh: bool = Query(default=False)):
    return await get_space_weather_snapshot(force_refresh=refresh)


@app.post("/api/explain", response_model=ExplanationResponse)
async def explain(payload: ExplanationRequest):
    snapshot = await get_space_weather_snapshot(force_refresh=False)
    matched = next((e for e in snapshot.events if e.id == payload.eventId), None) if payload.eventId else None
    if matched is None and snapshot.events:
        matched = snapshot.events[0]
    return await generate_explanation(
        event=matched,
        snapshot=snapshot,
        question=payload.question,
        audience_level=payload.audienceLevel,
        provider_preference=payload.providerPreference,
    )


@app.get("/api/logic/evaluate")
async def logic_evaluate():
    snapshot = await get_space_weather_snapshot(force_refresh=False)
    return evaluate_snapshot_logic(snapshot)
