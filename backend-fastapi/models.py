"""Pydantic v2 data models for Cloud Dynasty Space Weather Intelligence (Team 03)."""
from typing import Dict, List, Literal, Optional
from pydantic import BaseModel, Field

ProvenanceTag = Literal[
    "OBSERVED",
    "FORECAST",
    "DERIVED",
    "SIMULATED",
    "SAMPLE",
    "STALE",
    "UNAVAILABLE",
]

DatasetKey = Literal[
    "noaaScales",
    "noaaKp",
    "noaaSolarWind",
    "noaaXray",
    "noaaProton",
    "nasaDonki",
]


class DatasetHealth(BaseModel):
    source: str
    sourceUrl: str
    dataset: DatasetKey
    label: str
    observedAtUtc: Optional[str] = None
    fetchedAtUtc: str
    receivedAtUtc: str
    dataStatus: Literal["ok", "degraded", "unavailable"]
    provenance: ProvenanceTag
    units: str
    validationStatus: Literal["valid", "partial", "invalid"]
    error: Optional[str] = None
    freshnessSeconds: Optional[int] = None
    recordCount: int = 0


class ScaleStatus(BaseModel):
    category: Literal["R", "S", "G"]
    name: str
    level: int = Field(ge=0, le=5)
    label: str
    minorEffects: str
    timestampUtc: str
    source: Literal["NOAA SWPC"] = "NOAA SWPC"
    provenance: ProvenanceTag = "OBSERVED"


class SolarEvent(BaseModel):
    id: str
    source: Literal["NASA DONKI", "NOAA SWPC"]
    category: Literal["FLR", "CME", "GST", "SEP", "ALERT"]
    title: str
    officialClassification: str
    severityScale: str
    severityRank: int = Field(ge=0, le=5)
    startTimeUtc: str
    peakTimeUtc: Optional[str] = None
    sourceLocation: Optional[str] = None
    activeRegion: Optional[str] = None
    measuredSpeedKms: Optional[int] = None
    kpIndex: Optional[float] = None
    summaryNote: str
    sourceUrl: str
    provenance: ProvenanceTag = "OBSERVED"
    isFallback: bool = False


class SolarWindSample(BaseModel):
    timestampUtc: str
    speedKms: int
    densityCm3: float
    bzNt: float
    btNt: float
    provenance: ProvenanceTag = "OBSERVED"
    source: str = "NOAA SWPC L1"


class KpIndexSample(BaseModel):
    timestampUtc: str
    kpValue: float
    status: Literal["Observed", "Estimated", "Forecast", "Sample", "Simulated"]
    provenance: ProvenanceTag = "OBSERVED"
    gScale: str
    source: str = "NOAA SWPC Kp"


class GoesXraySample(BaseModel):
    timestampUtc: str
    satellite: int
    fluxWm2: float
    energyChannel: str = "0.1-0.8nm"
    flareClass: str
    rScaleLevel: int = Field(ge=0, le=5)
    provenance: ProvenanceTag = "OBSERVED"
    source: str = "NOAA SWPC GOES Primary"


class GoesProtonSample(BaseModel):
    timestampUtc: str
    satellite: int
    fluxPfu: float
    energyChannel: str = ">=10 MeV"
    sScaleLevel: int = Field(ge=0, le=5)
    provenance: ProvenanceTag = "OBSERVED"
    source: str = "NOAA SWPC GOES Primary"


class FlareCountItem(BaseModel):
    classLabel: str
    count: int


class KpBinItem(BaseModel):
    rangeLabel: str
    count: int


class SpaceWeatherAnalytics(BaseModel):
    flareClassCounts: List[FlareCountItem]
    kpDistribution: List[KpBinItem]
    averageCmeSpeedKms: Optional[int] = None
    peakCmeSpeedKms: Optional[int] = None
    maxKp24h: Optional[float] = None
    kp24hWindowStartUtc: str
    kp24hWindowEndUtc: str
    kp24hSampleCount: int
    totalEventsWindow: int
    provenance: Literal["DERIVED"] = "DERIVED"
    methodologyNote: str


class SpaceWeatherSnapshot(BaseModel):
    fetchedAtUtc: str
    dataFreshnessStatus: Literal["live", "partial", "cached", "fallback"]
    datasets: Dict[DatasetKey, DatasetHealth]
    scales: Dict[Literal["r", "s", "g"], ScaleStatus]
    latestSolarWind: Optional[SolarWindSample] = None
    solarWindSeries: List[SolarWindSample]
    kpSeries: List[KpIndexSample]
    latestGoesXray: Optional[GoesXraySample] = None
    goesXraySeries: List[GoesXraySample] = Field(default_factory=list)
    latestGoesProton: Optional[GoesProtonSample] = None
    goesProtonSeries: List[GoesProtonSample] = Field(default_factory=list)
    events: List[SolarEvent]
    analytics: SpaceWeatherAnalytics


class TechImpactDomain(BaseModel):
    statusLevel: Literal["Minimal", "Low", "Moderate", "Elevated", "High"]
    explanation: str
    operationalNote: str


class TechnologyImpacts(BaseModel):
    hfRadio: TechImpactDomain
    gpsGnss: TechImpactDomain
    satelliteOps: TechImpactDomain
    powerGrid: TechImpactDomain


class ExplanationRequest(BaseModel):
    eventId: Optional[str] = Field(default=None, max_length=140)
    question: Optional[str] = Field(default=None, max_length=400)
    audienceLevel: Literal["beginner", "intermediate", "advanced"] = "beginner"
    providerPreference: Literal["auto", "gemini", "openai-free"] = "auto"


class ExplanationResponse(BaseModel):
    mode: Literal["gemini", "openai-free", "verified-fallback"]
    provider: Optional[str] = None
    model: str
    latencyMs: Optional[int] = None
    cacheHit: Optional[bool] = None
    switchTrace: Optional[List[str]] = None
    aiNotice: Optional[str] = None
    generatedAtUtc: str
    eventTitle: str
    plainLanguageSummary: str
    scientificMechanism: str
    observedVsForecast: str
    technologyImpacts: TechnologyImpacts
    uncertaintyAndLimits: str
    sourcesCited: List[str]
