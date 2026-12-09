"""Efficient multi-model Gemini + OpenAI-compatible free-tier AI router for FastAPI (Team 04)."""
import ipaddress
import json
import os
import re
import time
from datetime import datetime, timezone
from typing import Any, Callable, Dict, List, Optional
from urllib.parse import urlparse

import httpx
from pydantic import BaseModel

from models import (
    ExplanationResponse,
    SolarEvent,
    SpaceWeatherSnapshot,
    TechImpactDomain,
    TechnologyImpacts,
)

DEFAULT_GEMINI_MODEL = "gemini-4-hydrogen"
FREE_GEMINI_CASCADE = (
    "gemini-4-hydrogen",
    "gemini-3.1-flash-lite",
    "gemini-2.5-flash",
    "gemini-2.5-flash-lite",
)
ALLOWED_GEMINI_MODELS = (
    *FREE_GEMINI_CASCADE,
    "gemini-4-neon",
    "gemini-4-argon",
    "gemini-4-carbon",
    "gemini-2.5-pro",
)
DEPRECATED_GEMINI_RE = re.compile(r"^(models/)?gemini-(1\.0|1\.5|2\.0)(-|$)|^(models/)?gemini-pro(-vision)?$", re.I)

OPENAI_FREE_PROVIDERS = (
    {
        "id": "groq",
        "label": "Groq Free LPU",
        "endpoint": "https://api.groq.com/openai/v1/chat/completions",
        "env_key": "GROQ_API_KEY",
        "models": (
            "llama-3.3-70b-versatile",
            "llama-3.1-8b-instant",
            "openai/gpt-oss-120b",
            "openai/gpt-oss-20b",
            "qwen/qwen3.8-27b",
        ),
    },
    {
        "id": "cerebras",
        "label": "Cerebras Free",
        "endpoint": "https://api.cerebras.ai/v1/chat/completions",
        "env_key": "CEREBRAS_API_KEY",
        "models": ("llama-3.3-70b", "llama3.1-8b"),
    },
    {
        "id": "openrouter",
        "label": "OpenRouter Free",
        "endpoint": "https://openrouter.ai/api/v1/chat/completions",
        "env_key": "OPENROUTER_API_KEY",
        "models": (
            "openrouter/free",
            "meta-llama/llama-3.3-70b-instruct:free",
            "qwen/qwen-2.5-72b-instruct:free",
            "mistralai/mistral-small-3.1-24b-instruct:free",
        ),
    },
    {
        "id": "github-models",
        "label": "GitHub Models Free",
        "endpoint": "https://models.inference.ai.azure.com/chat/completions",
        "env_key": "GITHUB_MODELS_TOKEN",
        "models": ("gpt-4o-mini", "Meta-Llama-3.1-70B-Instruct"),
    },
    {
        "id": "openai",
        "label": "OpenAI Compatible",
        "endpoint": "https://api.openai.com/v1/chat/completions",
        "env_key": "OPENAI_API_KEY",
        "models": ("gpt-4o-mini",),
    },
)

_CACHE_TTL_SEC = 300.0
_MAX_CACHE_ENTRIES = 100
_explanation_cache: Dict[str, tuple[float, ExplanationResponse]] = {}
_cooldown_until: Dict[str, float] = {}


def clear_ai_router_state() -> None:
    _explanation_cache.clear()
    _cooldown_until.clear()


def _is_cooling_down(key: str) -> bool:
    until = _cooldown_until.get(key)
    if not until:
        return False
    if time.monotonic() >= until:
        _cooldown_until.pop(key, None)
        return False
    return True


def _set_cooldown(key: str, seconds: float) -> None:
    _cooldown_until[key] = time.monotonic() + seconds


def resolve_gemini_model() -> str:
    configured = os.getenv("GEMINI_MODEL", DEFAULT_GEMINI_MODEL).strip()
    if DEPRECATED_GEMINI_RE.match(configured):
        return DEFAULT_GEMINI_MODEL
    return configured if configured in ALLOWED_GEMINI_MODELS else DEFAULT_GEMINI_MODEL


def build_gemini_candidates(primary_model: str) -> List[str]:
    ordered: List[str] = [primary_model, *FREE_GEMINI_CASCADE]
    seen: List[str] = []
    for m in ordered:
        if m not in seen:
            seen.append(m)
    return seen


def validate_safe_openai_endpoint(raw_url: Optional[str], default_url: str) -> str:
    if not raw_url or not raw_url.strip():
        return default_url
    try:
        parsed = urlparse(raw_url.strip())
        if parsed.scheme != "https" or not parsed.hostname:
            return default_url
        host = parsed.hostname.lower()
        if host in ("localhost", "0.0.0.0", "127.0.0.1", "::1"):
            return default_url
        try:
            ip_obj = ipaddress.ip_address(host)
            if ip_obj.is_private or ip_obj.is_loopback or ip_obj.is_link_local or ip_obj.is_reserved:
                return default_url
        except ValueError:
            pass
        return parsed.geturl()
    except Exception:
        return default_url


def _extract_json_text(raw: str) -> str:
    text = raw.strip()
    match = re.search(r"```(?:json)?\s*([\s\S]*?)```", text, re.I)
    if match:
        text = match.group(1).strip()
    start = text.find("{")
    end = text.rfind("}")
    if start != -1 and end > start:
        return text[start : end + 1]
    return text


class GeminiOutputSchema(BaseModel):
    eventTitle: str
    plainLanguageSummary: str
    scientificMechanism: str
    observedVsForecast: str
    technologyImpacts: TechnologyImpacts
    uncertaintyAndLimits: str
    sourcesCited: List[str]


def build_verified_fallback(
    event: Optional[SolarEvent],
    snapshot: SpaceWeatherSnapshot,
    question: Optional[str],
    ai_notice: str,
    latency_ms: Optional[int] = None,
    switch_trace: Optional[List[str]] = None,
) -> ExplanationResponse:
    now_iso = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    title = event.title if event else f"Current Conditions (R{snapshot.scales['r'].level} · S{snapshot.scales['s'].level} · G{snapshot.scales['g'].level})"
    rank = event.severityRank if event else max(s.level for s in snapshot.scales.values())
    level = "High" if rank >= 4 else "Elevated" if rank == 3 else "Moderate" if rank == 2 else "Low" if rank == 1 else "Minimal"
    wind_text = (
        f"L1 speed {snapshot.latestSolarWind.speedKms} km/s, Bz {snapshot.latestSolarWind.bzNt} nT ({snapshot.latestSolarWind.provenance})."
        if snapshot.latestSolarWind
        else "L1 solar wind telemetry currently UNAVAILABLE."
    )
    degraded = [f"{d.label} ({d.provenance})" for d in snapshot.datasets.values() if d.provenance != "OBSERVED"]
    caveat = f" Degraded/unavailable datasets: {', '.join(degraded)}." if degraded else ""

    return ExplanationResponse(
        mode="verified-fallback",
        provider="NOAA/NASA Knowledge Base",
        model="NOAA/NASA Verified Knowledge Base",
        latencyMs=latency_ms,
        cacheHit=False,
        switchTrace=switch_trace,
        aiNotice=ai_notice,
        generatedAtUtc=now_iso,
        eventTitle=title,
        plainLanguageSummary=(
            f"{event.officialClassification} [{event.provenance}] recorded by {event.source} at {event.startTimeUtc}. {event.summaryNote}"
            if event
            else f"Current NOAA scales stand at R{snapshot.scales['r'].level}, S{snapshot.scales['s'].level}, G{snapshot.scales['g'].level}."
        ),
        scientificMechanism=(
            "Solar flares emit X-ray and EUV photons arriving in ~8 minutes, while Coronal Mass Ejections carry magnetized plasma "
            "over 15–72 hours that can couple into Earth's magnetosphere when IMF Bz turns southward."
        ),
        observedVsForecast=(
            f"Record ({event.provenance}): {event.source} at {event.startTimeUtc}. Official Scale: {event.severityScale}.{caveat}"
            if event
            else f"{wind_text}{caveat}"
        ),
        technologyImpacts=TechnologyImpacts(
            hfRadio=TechImpactDomain(
                statusLevel=level if (event and event.category == "FLR") else "Minimal",
                explanation="Sunlit-side ionospheric D-layer ionization absorbs 3–30 MHz HF skywave signals during flares.",
                operationalNote=snapshot.scales["r"].minorEffects,
            ),
            gpsGnss=TechImpactDomain(
                statusLevel="Moderate" if rank >= 2 else "Minimal",
                explanation="Ionospheric electron density gradients can introduce phase scintillation and range error.",
                operationalNote="Multi-frequency receivers mitigate most ionospheric range delays.",
            ),
            satelliteOps=TechImpactDomain(
                statusLevel=level if (event and event.category in ("CME", "GST")) else "Minimal",
                explanation="Thermospheric heating raises LEO drag while energetic particles elevate surface charging risk.",
                operationalNote="Operators track NOAA S and G scales for attitude and drag-compensation maneuvers.",
            ),
            powerGrid=TechImpactDomain(
                statusLevel=level if (event and event.category == "GST") else "Minimal",
                explanation="Rapid geomagnetic dB/dt variations induce GICs along long high-latitude transmission lines.",
                operationalNote=snapshot.scales["g"].minorEffects,
            ),
        ),
        uncertaintyAndLimits=(
            "Local impacts depend on geomagnetic latitude and grid protections; no local outages or surface human health effects are predicted."
            f"{caveat}"
        ),
        sourcesCited=[
            "NOAA Space Weather Prediction Center — Space Weather Scales",
            "NASA CCMC DONKI — Space Weather Database Of Notifications, Knowledge, Information",
        ],
    )


async def generate_explanation(
    event: Optional[SolarEvent],
    snapshot: SpaceWeatherSnapshot,
    question: Optional[str],
    audience_level: str,
    provider_preference: str = "auto",
    gemini_runner: Optional[Callable[[str, str], Any]] = None,
    openai_runner: Optional[Callable[[str, str, str, str], Any]] = None,
) -> ExplanationResponse:
    started = time.monotonic()
    cache_key = json.dumps(
        [
            provider_preference,
            audience_level,
            event.id if event else None,
            question.strip().lower() if question else None,
            snapshot.fetchedAtUtc,
        ]
    )
    cached = _explanation_cache.get(cache_key)
    if cached and cached[0] > time.monotonic():
        hit = cached[1].model_copy(update={"cacheHit": True, "latencyMs": max(0, int((time.monotonic() - started) * 1000))})
        return hit

    compact_prompt = json.dumps(
        {
            "audienceLevel": audience_level,
            "question": question,
            "event": {
                "id": event.id,
                "source": event.source,
                "category": event.category,
                "classification": event.officialClassification,
                "scale": event.severityScale,
                "startUtc": event.startTimeUtc,
                "speedKms": event.measuredSpeedKms,
                "kp": event.kpIndex,
                "provenance": event.provenance,
            }
            if event
            else None,
            "scales": {k: f"{v.label} ({v.provenance})" for k, v in snapshot.scales.items()},
            "wind": {
                "kms": snapshot.latestSolarWind.speedKms,
                "bz": snapshot.latestSolarWind.bzNt,
                "provenance": snapshot.latestSolarWind.provenance,
            }
            if snapshot.latestSolarWind
            else None,
            "xray": {
                "class": snapshot.latestGoesXray.flareClass,
                "wm2": snapshot.latestGoesXray.fluxWm2,
                "provenance": snapshot.latestGoesXray.provenance,
            }
            if snapshot.latestGoesXray
            else None,
            "proton": {
                "pfu": snapshot.latestGoesProton.fluxPfu,
                "provenance": snapshot.latestGoesProton.provenance,
            }
            if snapshot.latestGoesProton
            else None,
            "datasets": {k: f"{v.provenance}:{v.dataStatus}" for k, v in snapshot.datasets.items()},
        }
    )

    switch_trace: List[str] = []
    errors: List[str] = []

    # 1. Free-tier Gemini auto-switching cascade
    api_key = (os.getenv("GEMINI_SECRET_KEY") or os.getenv("GEMINI_API_KEY") or "").strip()
    allow_gemini = provider_preference in ("auto", "gemini")
    has_gemini_key = bool(api_key and not api_key.startswith("MY_"))

    if allow_gemini and (has_gemini_key or gemini_runner) and not _is_cooling_down("provider:gemini"):
        primary = resolve_gemini_model()
        candidates = build_gemini_candidates(primary)
        for candidate_model in candidates:
            target_key = f"gemini:{candidate_model}"
            if _is_cooling_down(target_key):
                switch_trace.append(f"{target_key} -> skipped (cooldown)")
                continue
            try:
                if gemini_runner:
                    parsed = await gemini_runner(candidate_model, compact_prompt)
                else:
                    from google import genai
                    from google.genai import types

                    client = genai.Client(api_key=api_key, http_options={"timeout": 9000})
                    response = client.models.generate_content(
                        model=candidate_model,
                        contents=(
                            f"Explain this verified space-weather context for a {audience_level} audience without inventing data, "
                            f"preserving provenance tags and never predicting local power outages or human health effects:\n{compact_prompt}"
                        ),
                        config=types.GenerateContentConfig(
                            system_instruction="Never invent measurements. Separate observed telemetry, official NOAA scales, and scientific uncertainty.",
                            response_mime_type="application/json",
                            response_schema=GeminiOutputSchema,
                        ),
                    )
                    parsed = json.loads(_extract_json_text(response.text or "{}"))

                validated_schema = GeminiOutputSchema.model_validate(parsed).model_dump()
                switch_trace.append(f"{target_key} -> 200 OK")
                validated_schema.update(
                    {
                        "mode": "gemini",
                        "provider": "Google Gemini",
                        "model": candidate_model,
                        "latencyMs": max(0, int((time.monotonic() - started) * 1000)),
                        "cacheHit": False,
                        "switchTrace": switch_trace,
                        "generatedAtUtc": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
                    }
                )
                result = ExplanationResponse.model_validate(validated_schema)
                if len(_explanation_cache) >= _MAX_CACHE_ENTRIES:
                    _explanation_cache.pop(next(iter(_explanation_cache)))
                _explanation_cache[cache_key] = (time.monotonic() + _CACHE_TTL_SEC, result)
                return result
            except Exception as exc:
                msg = str(exc)
                errors.append(f"{candidate_model}: {msg}")
                if re.search(r"API_KEY_INVALID|PERMISSION_DENIED|\b(401|403)\b", msg, re.I):
                    _set_cooldown("provider:gemini", 300.0)
                    switch_trace.append(f"{target_key} -> auth error (switched provider)")
                    break
                if re.search(r"RESOURCE_EXHAUSTED|\b429\b", msg, re.I):
                    _set_cooldown(target_key, 60.0)
                    switch_trace.append(f"{target_key} -> 429 quota (switched model)")
                    continue
                if re.search(r"NOT_FOUND|\b404\b", msg, re.I):
                    _set_cooldown(target_key, 300.0)
                    switch_trace.append(f"{target_key} -> 404 (switched model)")
                    continue
                switch_trace.append(f"{target_key} -> transient error (switched model)")
    elif allow_gemini and not has_gemini_key and not gemini_runner:
        switch_trace.append("gemini -> skipped (GEMINI_SECRET_KEY unset)")

    # 2. Global OpenAI-compatible free-tier providers cascade
    allow_openai = provider_preference in ("auto", "openai-free")
    if allow_openai:
        any_openai_key = False
        async with httpx.AsyncClient(timeout=9.0) as client:
            for provider in OPENAI_FREE_PROVIDERS:
                key = os.getenv(provider["env_key"], "").strip()
                if not key or key.startswith("MY_"):
                    continue
                any_openai_key = True
                provider_id = str(provider["id"])
                if _is_cooling_down(f"provider:{provider_id}"):
                    switch_trace.append(f"{provider_id} -> skipped (cooldown)")
                    continue

                endpoint = (
                    validate_safe_openai_endpoint(os.getenv("OPENAI_BASE_URL"), str(provider["endpoint"]))
                    if provider_id == "openai"
                    else str(provider["endpoint"])
                )
                models = (
                    (os.getenv("OPENAI_MODEL", "").strip(), *provider["models"])
                    if provider_id == "openai" and os.getenv("OPENAI_MODEL", "").strip()
                    else provider["models"]
                )
                for model_name in models:
                    target_key = f"{provider_id}:{model_name}"
                    if _is_cooling_down(target_key):
                        switch_trace.append(f"{target_key} -> skipped (cooldown)")
                        continue
                    try:
                        if openai_runner:
                            parsed = await openai_runner(provider_id, endpoint, model_name, compact_prompt)
                        else:
                            resp = await client.post(
                                endpoint,
                                headers={
                                    "Content-Type": "application/json",
                                    "Authorization": f"Bearer {key}",
                                },
                                json={
                                    "model": model_name,
                                    "messages": [
                                        {
                                            "role": "system",
                                            "content": "Never invent measurements. Return ONLY valid JSON with eventTitle, plainLanguageSummary, scientificMechanism, observedVsForecast, technologyImpacts {hfRadio, gpsGnss, satelliteOps, powerGrid}, uncertaintyAndLimits, sourcesCited.",
                                        },
                                        {
                                            "role": "user",
                                            "content": f"Generate a grounded {audience_level}-level JSON briefing:\n{compact_prompt}",
                                        },
                                    ],
                                    "temperature": 0.2,
                                    "response_format": {"type": "json_object"},
                                },
                            )
                            if resp.status_code == 400:
                                resp = await client.post(
                                    endpoint,
                                    headers={
                                        "Content-Type": "application/json",
                                        "Authorization": f"Bearer {key}",
                                    },
                                    json={
                                        "model": model_name,
                                        "messages": [
                                            {
                                                "role": "system",
                                                "content": "Never invent measurements. Return ONLY valid JSON matching the schema.",
                                            },
                                            {
                                                "role": "user",
                                                "content": f"Generate a grounded {audience_level}-level JSON briefing:\n{compact_prompt}",
                                            },
                                        ],
                                        "temperature": 0.2,
                                    },
                                )
                            if resp.status_code >= 400:
                                raise httpx.HTTPStatusError(
                                    f"HTTP {resp.status_code}", request=resp.request, response=resp
                                )
                            content = resp.json()["choices"][0]["message"]["content"]
                            parsed = json.loads(_extract_json_text(content))

                        validated_schema = GeminiOutputSchema.model_validate(parsed).model_dump()
                        switch_trace.append(f"{target_key} -> 200 OK")
                        validated_schema.update(
                            {
                                "mode": "openai-free",
                                "provider": str(provider["label"]),
                                "model": model_name,
                                "latencyMs": max(0, int((time.monotonic() - started) * 1000)),
                                "cacheHit": False,
                                "switchTrace": switch_trace,
                                "generatedAtUtc": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
                            }
                        )
                        result = ExplanationResponse.model_validate(validated_schema)
                        if len(_explanation_cache) >= _MAX_CACHE_ENTRIES:
                            _explanation_cache.pop(next(iter(_explanation_cache)))
                        _explanation_cache[cache_key] = (time.monotonic() + _CACHE_TTL_SEC, result)
                        return result
                    except httpx.HTTPStatusError as http_exc:
                        code = http_exc.response.status_code
                        errors.append(f"{target_key}: HTTP {code}")
                        if code in (401, 403):
                            _set_cooldown(f"provider:{provider_id}", 300.0)
                            switch_trace.append(f"{target_key} -> auth {code} (switched provider)")
                            break
                        if code == 429:
                            _set_cooldown(target_key, 60.0)
                            switch_trace.append(f"{target_key} -> 429 quota (switched model)")
                            continue
                        if code == 404:
                            _set_cooldown(target_key, 300.0)
                            switch_trace.append(f"{target_key} -> 404 (switched model)")
                            continue
                        switch_trace.append(f"{target_key} -> HTTP {code} (switched)")
                    except Exception as exc:
                        errors.append(f"{target_key}: {exc}")
                        switch_trace.append(f"{target_key} -> error (switched)")
        if not any_openai_key and not openai_runner:
            switch_trace.append("openai-free -> skipped (no GROQ/CEREBRAS/OPENROUTER/GITHUB/OPENAI key set)")

    notice = (
        f"Configured AI models exhausted/unavailable ({errors[0]}); returning verified NASA/NOAA scientific fallback."
        if errors
        else "No AI provider key configured; returning verified NASA/NOAA scientific fallback."
    )
    return build_verified_fallback(
        event,
        snapshot,
        question,
        notice,
        latency_ms=max(0, int((time.monotonic() - started) * 1000)),
        switch_trace=switch_trace,
    )
