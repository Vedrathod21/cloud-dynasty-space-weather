import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Bell, BellRing, RefreshCw, Sparkles, WifiOff } from 'lucide-react';
import { SUN_EARTH_DIAGRAM_SVG } from './data/brandAssets';
import { AuroraParticleField } from './components/AuroraParticleField';
import { InteractiveSunEarthExplorer } from './components/InteractiveSunEarthExplorer';
import { LiveSkyWeatherPanel } from './components/LiveSkyWeatherPanel';
import { SolarVisualObservatory } from './components/SolarVisualObservatory';
import { VisitorGuideDeck } from './components/VisitorGuideDeck';
import { ObservatoryCharts } from './components/ObservatoryCharts';
import { DatasetHealthPanel } from './components/DatasetHealthPanel';
import { EventTimeline } from './components/EventTimeline';
import { AiExplainerPanel } from './components/AiExplainerPanel';
import { LightRealmEducation } from './components/LightRealmEducation';
import type {
  AiProviderPreference,
  ExplanationResponse,
  ScaleStatus,
  SolarEvent,
  SpaceWeatherSnapshot,
} from './types/spaceWeather';

const SUN_EARTH_DIAGRAM_URI = `data:image/svg+xml;utf8,${encodeURIComponent(SUN_EARTH_DIAGRAM_SVG)}`;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function scaleToneClasses(level: number, provenance: string): string {
  if (provenance === 'UNAVAILABLE') return 'text-[#929CAB]';
  if (level >= 4) return 'text-rose-300';
  if (level >= 2) return 'text-[#C8A96B]';
  if (level === 1) return 'text-[#AAB7C8]';
  return 'text-[#D9E0E8]';
}

export default function App() {
  const [snapshot, setSnapshot] = useState<SpaceWeatherSnapshot | null>(null);
  const [loadingTelemetry, setLoadingTelemetry] = useState(true);
  const [telemetryError, setTelemetryError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isOffline, setIsOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const savedPrefs = useMemo(() => {
    try {
      const raw = typeof window !== 'undefined' ? window.localStorage.getItem('cd_workspace_prefs_v1') : null;
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          pollIntervalMs:
            parsed.pollIntervalMs === 0 ||
            parsed.pollIntervalMs === 60_000 ||
            parsed.pollIntervalMs === 300_000 ||
            parsed.pollIntervalMs === 900_000
              ? Number(parsed.pollIntervalMs)
              : 300_000,
          useLocalTime: Boolean(parsed.useLocalTime),
          audienceLevel:
            parsed.audienceLevel === 'intermediate' || parsed.audienceLevel === 'advanced'
              ? (parsed.audienceLevel as 'intermediate' | 'advanced')
              : ('beginner' as const),
          providerPreference:
            parsed.providerPreference === 'gemini' || parsed.providerPreference === 'openai-free'
              ? (parsed.providerPreference as AiProviderPreference)
              : ('auto' as const),
        };
      }
    } catch {
      // ignore storage errors
    }
    return {
      pollIntervalMs: 300_000,
      useLocalTime: false,
      audienceLevel: 'beginner' as const,
      providerPreference: 'auto' as const,
    };
  }, []);

  const [pollIntervalMs, setPollIntervalMs] = useState<number>(savedPrefs.pollIntervalMs);

  const [useLocalTime, setUseLocalTime] = useState<boolean>(savedPrefs.useLocalTime);
  const [selectedEvent, setSelectedEvent] = useState<SolarEvent | null>(null);

  const [audienceLevel, setAudienceLevel] = useState<'beginner' | 'intermediate' | 'advanced'>(savedPrefs.audienceLevel);
  const [providerPreference, setProviderPreference] = useState<AiProviderPreference>(savedPrefs.providerPreference);
  const [explanation, setExplanation] = useState<ExplanationResponse | null>(null);
  const [loadingExplanation, setLoadingExplanation] = useState(false);
  const [explanationError, setExplanationError] = useState<string | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        'cd_workspace_prefs_v1',
        JSON.stringify({ pollIntervalMs, useLocalTime, audienceLevel, providerPreference })
      );
    } catch {
      // ignore storage errors
    }
  }, [pollIntervalMs, useLocalTime, audienceLevel, providerPreference]);

  const [heroView, setHeroView] = useState<'explorer' | 'schematic'>('explorer');
  const [auroraFxEnabled, setAuroraFxEnabled] = useState<boolean>(() => {
    try {
      const saved = typeof window !== 'undefined' ? window.localStorage.getItem('cd_aurora_fx_v1') : null;
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem('cd_aurora_fx_v1', String(auroraFxEnabled));
    } catch {
      // ignore storage errors
    }
  }, [auroraFxEnabled]);

  // Optional Enhancement: User Alert Level Notification Preferences (R / S / G thresholds)
  const [showAlertPrefs, setShowAlertPrefs] = useState(false);
  const [alertPrefs, setAlertPrefs] = useState<{
    rMin: number;
    sMin: number;
    gMin: number;
    desktopEnabled: boolean;
  }>(() => {
    try {
      const saved = typeof window !== 'undefined' ? window.localStorage.getItem('cd_alert_prefs_v1') : null;
      if (saved) {
        const parsed = JSON.parse(saved);
        return {
          rMin: Number(parsed.rMin ?? 1) || 0,
          sMin: Number(parsed.sMin ?? 1) || 0,
          gMin: Number(parsed.gMin ?? 1) || 0,
          desktopEnabled: Boolean(parsed.desktopEnabled),
        };
      }
    } catch {
      // ignore storage errors
    }
    return { rMin: 1, sMin: 1, gMin: 1, desktopEnabled: false };
  });
  const lastNotifiedKeyRef = useRef<string>('');

  useEffect(() => {
    try {
      window.localStorage.setItem('cd_alert_prefs_v1', JSON.stringify(alertPrefs));
    } catch {
      // ignore storage errors
    }
  }, [alertPrefs]);

  const snapshotRef = useRef<SpaceWeatherSnapshot | null>(null);
  const inFlightRef = useRef(false);
  const telemetryAbortRef = useRef<AbortController | null>(null);
  const explainAbortRef = useRef<AbortController | null>(null);
  const scrollBarRef = useRef<HTMLDivElement | null>(null);
  const hasAutoExplainedRef = useRef(false);

  useEffect(() => {
    let rafId = 0;
    const updateBar = () => {
      rafId = 0;
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      const ratio = docHeight > 0 ? Math.min(1, Math.max(0, window.scrollY / docHeight)) : 0;
      if (scrollBarRef.current) {
        scrollBarRef.current.style.transform = `scaleX(${ratio})`;
      }
    };
    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(updateBar);
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  useEffect(() => {
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const requestExplanation = useCallback(
    async (params: {
      eventId?: string;
      question?: string;
      audienceLevel: 'beginner' | 'intermediate' | 'advanced';
      providerPreference?: AiProviderPreference;
    }) => {
      explainAbortRef.current?.abort();
      const controller = new AbortController();
      explainAbortRef.current = controller;

      setLoadingExplanation(true);
      setExplanationError(null);
      try {
        const res = await fetch('/api/explain', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(params),
          signal: controller.signal,
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Failed to generate explanation');
        }
        setExplanation(data as ExplanationResponse);
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setExplanationError(err instanceof Error ? err.message : 'Unable to retrieve briefing');
      } finally {
        if (explainAbortRef.current === controller) {
          setLoadingExplanation(false);
        }
      }
    },
    []
  );

  const fetchTelemetry = useCallback(
    async (refresh = false) => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setIsOffline(true);
        setTelemetryError('Browser offline. Preserving last valid observation snapshot.');
        return;
      }
      if (inFlightRef.current) return;

      telemetryAbortRef.current?.abort();
      const controller = new AbortController();
      telemetryAbortRef.current = controller;
      inFlightRef.current = true;

      if (refresh) setIsRefreshing(true);
      else if (!snapshotRef.current) setLoadingTelemetry(true);
      setTelemetryError(null);

      try {
        const res = await fetch(`/api/space-weather${refresh ? '?refresh=true' : ''}`, {
          signal: controller.signal,
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Failed to load space weather telemetry');
        }
        const snap = data as SpaceWeatherSnapshot;
        snapshotRef.current = snap;
        setSnapshot(snap);
        const leadEvent = snap.events[0] ?? null;
        setSelectedEvent((prev) => {
          if (!prev) return leadEvent;
          const refreshedMatch = snap.events.find((e) => e.id === prev.id);
          if (refreshedMatch) return refreshedMatch;
          if (prev.isFallback && leadEvent && !leadEvent.isFallback) return leadEvent;
          return prev;
        });

        if (!hasAutoExplainedRef.current) {
          hasAutoExplainedRef.current = true;
          requestExplanation({
            eventId: leadEvent?.id,
            audienceLevel,
            providerPreference,
          });
        }
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setTelemetryError(
          (err instanceof Error ? err.message : 'Telemetry fetch error') +
            (snapshotRef.current ? ' (Showing last valid snapshot)' : '')
        );
      } finally {
        inFlightRef.current = false;
        setLoadingTelemetry(false);
        setIsRefreshing(false);
      }
    },
    // audienceLevel intentionally omitted so switching levels does not re-create interval fetchers
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [requestExplanation]
  );

  useEffect(() => {
    fetchTelemetry(false);

    return () => {
      telemetryAbortRef.current?.abort();
      explainAbortRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Safe configurable automatic polling
  useEffect(() => {
    if (pollIntervalMs <= 0 || isOffline) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) {
        fetchTelemetry(true);
      }
    }, pollIntervalMs);
    return () => window.clearInterval(timer);
  }, [pollIntervalMs, isOffline, fetchTelemetry]);

  const handleSelectAndExplain = (event: SolarEvent) => {
    setSelectedEvent(event);
    requestExplanation({
      eventId: event.id,
      audienceLevel,
      providerPreference,
    });
    const el = document.getElementById('briefing');
    if (el) el.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  };

  const handleCuriosityPrompt = useCallback(
    (question: string) => {
      requestExplanation({
        eventId: selectedEvent?.id,
        question,
        audienceLevel,
        providerPreference,
      });
      const el = document.getElementById('briefing');
      if (el) el.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    },
    [requestExplanation, selectedEvent?.id, audienceLevel, providerPreference]
  );

  const firstScreenBrief = useMemo(() => {
    if (!snapshot) {
      return {
        whatHappened: 'Connecting to live NOAA SWPC and NASA DONKI telemetry feeds.',
        whatHappenedMeta: 'Awaiting telemetry',
        howStrong: 'Checking NOAA R (radio), S (radiation), and G (geomagnetic) scales.',
        howStrongMeta: 'Awaiting scales',
        whatAffected: 'Impacts on HF radio, GNSS/GPS, satellites, aurora reach, and power monitoring will summarize once telemetry loads.',
        whatAffectedMeta: 'Surface life remains shielded',
      };
    }

    const leadEvent = snapshot.events[0] ?? null;
    const whatHappened = leadEvent
      ? `${leadEvent.title} (${leadEvent.officialClassification})`
      : 'Quiet solar-terrestrial background; no major flares or geomagnetic storm bulletins active.';
    const whatHappenedMeta = leadEvent
      ? `${leadEvent.source} · ${leadEvent.startTimeUtc.slice(0, 16).replace('T', ' ')} UTC`
      : `Checked ${snapshot.fetchedAtUtc.slice(11, 16)} UTC`;

    const { r, s, g } = snapshot.scales;
    const peakKp = snapshot.analytics.maxKp24h !== null ? `24h peak Kp ${snapshot.analytics.maxKp24h.toFixed(1)}` : 'Kp unavailable';
    const forecastPeak =
      snapshot.kpForecastSeries && snapshot.kpForecastSeries.length > 0
        ? Math.max(...snapshot.kpForecastSeries.map((k) => k.kpValue))
        : null;
    const howStrong = `${r.label} · ${s.label} · ${g.label}`;
    const howStrongMeta =
      forecastPeak !== null
        ? `${peakKp} · 3-day NOAA outlook peak Kp ${forecastPeak.toFixed(1)}`
        : peakKp;

    const maxScale = Math.max(r.level, s.level, g.level);
    const whatAffected =
      maxScale === 0
        ? 'HF radio, GNSS/GPS, satellites, and power grids remain at nominal background sensitivity; auroras stay near polar ovals.'
        : [
            r.level >= 1 ? 'Sunlit HF radio fading possible' : null,
            s.level >= 1 ? 'Polar HF & satellite particle caution' : null,
            g.level >= 1 ? 'High-latitude aurora expansion, minor GNSS scintillation & power monitoring' : null,
          ]
            .filter(Boolean)
            .join('; ') + '.';
    const whatAffectedMeta = 'Surface life stays shielded by Earth’s atmosphere and magnetic field';

    return {
      whatHappened,
      whatHappenedMeta,
      howStrong,
      howStrongMeta,
      whatAffected,
      whatAffectedMeta,
    };
  }, [snapshot]);

  const scaleList: ScaleStatus[] = snapshot
    ? [snapshot.scales.r, snapshot.scales.s, snapshot.scales.g]
    : [];

  const activeThresholdMatches = useMemo(() => {
    if (!snapshot) return [];
    return [
      alertPrefs.rMin > 0 && snapshot.scales.r.level >= alertPrefs.rMin
        ? `R${snapshot.scales.r.level} Radio Blackout (threshold R${alertPrefs.rMin}+)`
        : null,
      alertPrefs.sMin > 0 && snapshot.scales.s.level >= alertPrefs.sMin
        ? `S${snapshot.scales.s.level} Radiation Storm (threshold S${alertPrefs.sMin}+)`
        : null,
      alertPrefs.gMin > 0 && snapshot.scales.g.level >= alertPrefs.gMin
        ? `G${snapshot.scales.g.level} Geomagnetic Storm (threshold G${alertPrefs.gMin}+)`
        : null,
    ].filter((x): x is string => Boolean(x));
  }, [snapshot, alertPrefs.rMin, alertPrefs.sMin, alertPrefs.gMin]);

  useEffect(() => {
    if (!alertPrefs.desktopEnabled || activeThresholdMatches.length === 0) return;
    const key = `${snapshot?.fetchedAtUtc ?? ''}:${activeThresholdMatches.join('|')}`;
    if (lastNotifiedKeyRef.current === key) return;
    lastNotifiedKeyRef.current = key;
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      new Notification('Cloud Dynasty Space Weather Alert Threshold Reached', {
        body: `${activeThresholdMatches.join(', ')}. Review official NOAA scales & sector guidance inside the observatory.`,
      });
    }
  }, [alertPrefs.desktopEnabled, activeThresholdMatches, snapshot?.fetchedAtUtc]);

  const handleToggleDesktopAlerts = async () => {
    if (alertPrefs.desktopEnabled) {
      setAlertPrefs((prev) => ({ ...prev, desktopEnabled: false }));
      return;
    }
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      const perm = await Notification.requestPermission().catch(() => 'denied');
      if (perm !== 'granted') return;
    }
    setAlertPrefs((prev) => ({ ...prev, desktopEnabled: true }));
  };

  return (
    <div className={`min-h-screen bg-[#030509] text-[#F4F3EF] flex flex-col relative ${auroraFxEnabled ? '' : 'cd-fx-reduced'}`}>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:rounded-[8px] focus:bg-[#101827] focus:text-[#F4F3EF] focus:border focus:border-[#C8A96B]"
      >
        Skip to main content
      </a>
      <AuroraParticleField
        enabled={auroraFxEnabled}
        solarWindSpeed={snapshot?.latestSolarWind?.speedKms ?? null}
        bzNt={snapshot?.latestSolarWind?.bzNt ?? null}
        gLevel={snapshot?.scales.g.level ?? null}
      />
      {/* Top Bar Contract: 3 exact zones separated by gap-8 */}
      <header className="sticky top-0 z-40 cd-glass-surface">
        <div className="max-w-[1440px] mx-auto px-6 md:px-10 h-16 flex items-center justify-between gap-8">
          <a
            href="#entrance"
            className="font-cd-heading text-xl md:text-2xl font-semibold tracking-[0.06em] text-[#F4F3EF] whitespace-nowrap shrink-0"
          >
            Cloud Dynasty
          </a>

          <nav aria-label="Primary Navigation" className="hidden md:flex items-center gap-7 text-sm text-[#D9E0E8]">
            <a
              href="#entrance"
              className="hover:text-[#F4F3EF] border-b border-transparent hover:border-[#AAB7C8] py-1 transition-colors whitespace-nowrap shrink-0"
            >
              Observatory
            </a>
            <a
              href="#sky-weather"
              className="hover:text-[#F4F3EF] border-b border-transparent hover:border-[#AAB7C8] py-1 transition-colors whitespace-nowrap shrink-0"
            >
              Sky &amp; Imagery
            </a>
            <a
              href="#telemetry"
              className="hover:text-[#F4F3EF] border-b border-transparent hover:border-[#AAB7C8] py-1 transition-colors whitespace-nowrap shrink-0"
            >
              Telemetry
            </a>
            <a
              href="#events"
              className="hover:text-[#F4F3EF] border-b border-transparent hover:border-[#AAB7C8] py-1 transition-colors whitespace-nowrap shrink-0"
            >
              Events
            </a>
            <a
              href="#light-realm"
              className="hover:text-[#F4F3EF] border-b border-transparent hover:border-[#AAB7C8] py-1 transition-colors whitespace-nowrap shrink-0"
            >
              Learn
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <a
              href="#briefing"
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-[10px] cd-btn-metallic text-[#F4F3EF] whitespace-nowrap shrink-0"
            >
              AI Briefing
              <ArrowUpRight className="w-3.5 h-3.5 text-[#C8A96B]" />
            </a>
          </div>
        </div>
        <div className="h-[2px] w-full bg-[#252F3D]/50">
          <div
            ref={scrollBarRef}
            className="h-full bg-gradient-to-r from-[#315D91] via-[#C8A96B] to-[#F4F3EF] transition-transform duration-150 origin-left"
            style={{ transform: 'scaleX(0)' }}
          />
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="flex-1 relative z-10">
        {/* 01 · THE ENTRANCE */}
        <section id="entrance" className="max-w-[1440px] mx-auto px-6 md:px-10 pt-12 pb-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-between space-y-6">
              <div>
                <p className="font-cd-mono text-xs tracking-[0.2em] text-[#C8A96B] mb-4">
                  01 · THE ENTRANCE · SPACE WEATHER INTELLIGENCE
                </p>
                <h1 className="font-cd-heading text-4xl sm:text-5xl lg:text-[3.5rem] font-semibold leading-[1.06] text-[#F4F3EF] cd-headline-balance">
                  We were never made to fit the sky.
                </h1>
                <p className="font-cd-heading italic text-xl md:text-2xl text-[#D9E0E8] mt-3">
                  Live Solar Telemetry, Official Forecasts &amp; Clear Science.
                </p>
                <p className="text-sm md:text-base text-[#A3ADBB] mt-5 leading-relaxed max-w-xl">
                  Explore real-time NASA DONKI and NOAA SWPC observations, local sky conditions, and plain-language scientific explanations with every card tagged as Observed, Official forecast, or Our explanation.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-2">
                <a
                  href="#events"
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-[10px] cd-btn-metallic text-[#F4F3EF] whitespace-nowrap"
                >
                  Inspect Solar Events
                  <ArrowUpRight className="w-3.5 h-3.5 text-[#C8A96B]" />
                </a>
                <a
                  href="#sky-weather"
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-medium rounded-[10px] border border-[#252F3D] text-[#D9E0E8] hover:border-[#C8A96B] hover:text-[#F4F3EF] transition-colors whitespace-nowrap"
                >
                  Live Sky &amp; Aurora
                </a>
                <a
                  href="#light-realm"
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-medium rounded-[10px] border border-[#252F3D] text-[#D9E0E8] hover:border-[#AAB7C8] hover:text-[#F4F3EF] transition-colors whitespace-nowrap"
                >
                  Enter Light Realm Studio
                </a>
              </div>
            </div>

            <div className="lg:col-span-6 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-3">
                <span className="font-cd-mono text-[11px] text-[#929CAB]">
                  SUN–EARTH VISUALIZER
                </span>
                <div
                  role="tablist"
                  aria-label="Hero solar visualizer view"
                  className="flex items-center gap-1 p-1 rounded-[9px] bg-[#080F1D] border border-[#252F3D]"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={heroView === 'explorer'}
                    onClick={() => setHeroView('explorer')}
                    className={`px-3 py-1 text-xs font-medium rounded-[6px] transition-colors ${
                      heroView === 'explorer' ? 'bg-[#101827] text-[#C8A96B]' : 'text-[#929CAB] hover:text-[#F4F3EF]'
                    }`}
                  >
                    Interactive Explorer
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={heroView === 'schematic'}
                    onClick={() => setHeroView('schematic')}
                    className={`px-3 py-1 text-xs font-medium rounded-[6px] transition-colors ${
                      heroView === 'schematic' ? 'bg-[#101827] text-[#C8A96B]' : 'text-[#929CAB] hover:text-[#F4F3EF]'
                    }`}
                  >
                    Coupling Diagram
                  </button>
                </div>
              </div>

              {heroView === 'explorer' ? (
                <InteractiveSunEarthExplorer
                  snapshot={snapshot}
                  audienceLevel={audienceLevel}
                  onAskCuriosity={handleCuriosityPrompt}
                />
              ) : (
                <div className="rounded-[14px] border border-[#252F3D] bg-[#080F1D] p-4 flex flex-col justify-between cd-glow-surface flex-1">
                  <img
                    src={SUN_EARTH_DIAGRAM_URI}
                    alt="Sun-Earth Magnetosphere and L1 Solar Wind Monitor Diagram"
                    className="w-full h-auto rounded-[10px]"
                    referrerPolicy="no-referrer"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 px-1 font-cd-mono text-[11px] text-[#929CAB]">
                    <span>SUN–EARTH COUPLING SCHEMATIC</span>
                    <span>L1 TELEMETRY ~1.5M KM UPSTREAM</span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Workspace Control, Polling & Freshness Bar */}
          <div className="mt-10 pt-6 border-t border-[#252F3D] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div
              role="status"
              aria-live="polite"
              className="font-cd-mono text-xs text-[#929CAB] flex flex-wrap items-center gap-x-2.5 gap-y-1"
            >
              <span>
                Overall Feed Status:{' '}
                <strong className="text-[#C8A96B] font-medium uppercase">
                  {snapshot?.dataFreshnessStatus ?? 'loading'}
                </strong>
              </span>
              {snapshot && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    Last Fetch:{' '}
                    {useLocalTime
                      ? new Date(snapshot.fetchedAtUtc).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                          hour12: false,
                        })
                      : snapshot.fetchedAtUtc.slice(11, 19) + ' UTC'}
                  </span>
                </>
              )}
              {isOffline && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 text-rose-300">
                    <WifiOff className="w-3.5 h-3.5" /> Offline Mode
                  </span>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {/* Auto-refresh selector */}
              <div className="flex items-center gap-2">
                <label htmlFor="poll-interval" className="font-cd-mono text-xs text-[#929CAB]">
                  Auto-Refresh:
                </label>
                <select
                  id="poll-interval"
                  value={pollIntervalMs}
                  onChange={(e) => setPollIntervalMs(Number(e.target.value))}
                  className="px-2.5 py-1.5 text-xs font-cd-mono rounded-[8px] bg-[#080F1D] border border-[#252F3D] text-[#F4F3EF] focus:border-[#C8A96B]"
                >
                  <option value={0}>Off</option>
                  <option value={60000}>1m</option>
                  <option value={300000}>5m</option>
                  <option value={900000}>15m</option>
                </select>
              </div>

              <div
                role="tablist"
                aria-label="Timestamp display timezone"
                className="flex items-center gap-1 p-1 rounded-[9px] bg-[#080F1D] border border-[#252F3D]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={!useLocalTime}
                  onClick={() => setUseLocalTime(false)}
                  className={`px-2.5 py-1 text-xs font-cd-mono rounded-[6px] transition-colors ${
                    !useLocalTime ? 'bg-[#101827] text-[#F4F3EF]' : 'text-[#929CAB] hover:text-[#F4F3EF]'
                  }`}
                >
                  UTC
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={useLocalTime}
                  onClick={() => setUseLocalTime(true)}
                  className={`px-2.5 py-1 text-xs font-cd-mono rounded-[6px] transition-colors ${
                    useLocalTime ? 'bg-[#101827] text-[#F4F3EF]' : 'text-[#929CAB] hover:text-[#F4F3EF]'
                  }`}
                >
                  Local
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShowAlertPrefs((v) => !v)}
                aria-expanded={showAlertPrefs}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-[9px] border transition-colors ${
                  activeThresholdMatches.length > 0
                    ? 'border-[#C8A96B] bg-[#101827] text-[#C8A96B]'
                    : 'border-[#252F3D] bg-[#080F1D] text-[#D9E0E8] hover:border-[#C8A96B]/60'
                }`}
              >
                {activeThresholdMatches.length > 0 ? (
                  <BellRing className="w-3.5 h-3.5 text-[#C8A96B]" />
                ) : (
                  <Bell className="w-3.5 h-3.5 text-[#C8A96B]" />
                )}
                Alert Preferences
              </button>

              <button
                type="button"
                onClick={() => setAuroraFxEnabled((v) => !v)}
                aria-pressed={auroraFxEnabled}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-[9px] border transition-colors ${
                  auroraFxEnabled
                    ? 'border-[#C8A96B]/60 bg-[#101827] text-[#C8A96B]'
                    : 'border-[#252F3D] bg-[#080F1D] text-[#929CAB] hover:text-[#F4F3EF]'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                Aurora FX: {auroraFxEnabled ? 'On' : 'Off'}
              </button>

              <button
                type="button"
                onClick={() => fetchTelemetry(true)}
                disabled={isRefreshing || isOffline}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-[9px] border border-[#252F3D] bg-[#080F1D] text-[#D9E0E8] hover:border-[#C8A96B]/60 transition-colors disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                Refresh Feeds
              </button>
            </div>
          </div>

          {showAlertPrefs && (
            <div className="mt-4 rounded-[12px] border border-[#252F3D] bg-[#080F1D] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-cd-mono text-xs text-[#C8A96B]">NOTIFICATION PREFERENCES · NOAA THRESHOLDS</p>
                  <p className="text-xs text-[#929CAB] mt-0.5">
                    Select minimum official scale levels to highlight advisories without predicting local outages.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleToggleDesktopAlerts}
                  className={`px-3 py-1.5 text-xs font-cd-mono rounded-[8px] border transition-colors ${
                    alertPrefs.desktopEnabled
                      ? 'border-[#C8A96B] bg-[#101827] text-[#C8A96B]'
                      : 'border-[#252F3D] bg-[#030509] text-[#D9E0E8] hover:border-[#AAB7C8]'
                  }`}
                >
                  Browser Notifications: {alertPrefs.desktopEnabled ? 'ON' : 'OFF'}
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  { key: 'rMin' as const, label: 'R-Scale (HF Radio)', prefix: 'R' },
                  { key: 'sMin' as const, label: 'S-Scale (Radiation)', prefix: 'S' },
                  { key: 'gMin' as const, label: 'G-Scale (Geomagnetic)', prefix: 'G' },
                ].map((item) => (
                  <div key={item.key} className="rounded-[10px] border border-[#252F3D] bg-[#030509] p-3">
                    <label htmlFor={`alert-${item.key}`} className="block font-cd-mono text-[11px] text-[#AAB7C8] mb-1.5">
                      {item.label}
                    </label>
                    <select
                      id={`alert-${item.key}`}
                      value={alertPrefs[item.key]}
                      onChange={(e) =>
                        setAlertPrefs((prev) => ({ ...prev, [item.key]: Number(e.target.value) }))
                      }
                      className="w-full px-2.5 py-1.5 text-xs font-cd-mono rounded-[7px] bg-[#080F1D] border border-[#252F3D] text-[#F4F3EF] focus:border-[#C8A96B]"
                    >
                      <option value={0}>Alerts Off</option>
                      {[1, 2, 3, 4, 5].map((lvl) => (
                        <option key={lvl} value={lvl}>
                          {item.prefix}{lvl}+ or Higher
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
              <p className="font-cd-mono text-[11px] text-[#929CAB]">
                {activeThresholdMatches.length > 0
                  ? `Active Matches: ${activeThresholdMatches.join(' · ')}`
                  : 'Status: All watched NOAA scales are currently below your selected notification thresholds.'}
              </p>
            </div>
          )}

          {activeThresholdMatches.length > 0 && (
            <div role="status" className="mt-4 rounded-[12px] border border-[#C8A96B]/60 bg-[#101827] px-4 py-3 text-xs text-[#F4F3EF] flex flex-wrap items-center justify-between gap-2">
              <span>
                <strong className="text-[#C8A96B]">Threshold Notice:</strong> {activeThresholdMatches.join(' · ')}
              </span>
              <a href="#briefing" className="font-cd-mono text-[#C8A96B] hover:underline">
                View Impact Briefing →
              </a>
            </div>
          )}

          {telemetryError && (
            <div
              role="alert"
              className="mt-4 rounded-[12px] border border-rose-500/40 bg-rose-950/30 p-4 text-sm text-rose-200 flex flex-wrap items-center justify-between gap-3"
            >
              <span>{telemetryError}</span>
              <button
                type="button"
                onClick={() => fetchTelemetry(true)}
                disabled={isRefreshing || isOffline}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-[8px] border border-rose-400/50 bg-rose-900/40 text-rose-100 hover:bg-rose-800/50 transition-colors whitespace-nowrap disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                Retry Feeds
              </button>
            </div>
          )}

          {snapshot && snapshot.dataFreshnessStatus === 'fallback' && (
            <div role="status" className="mt-4 rounded-[12px] border border-[#C8A96B]/40 bg-[#101827] p-4 text-xs text-[#D9E0E8]">
              Live upstream space-weather feeds are currently unreachable. Historical reference items are explicitly marked <strong className="text-[#C8A96B]">SAMPLE</strong> and unavailable sensors are marked <strong className="text-[#C8A96B]">UNAVAILABLE</strong>.
            </div>
          )}

          {/* First-Screen 3-Question Summary: What happened, How strong it is, What it could affect */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-6" aria-label="At-a-glance space weather brief">
            <div className="rounded-[14px] border border-[#252F3D] bg-[#080F1D] p-5 flex flex-col justify-between cd-glow-surface">
              <div>
                <div className="flex items-center justify-between gap-2 font-cd-mono text-[11px]">
                  <span className="text-[#C8A96B] uppercase tracking-[0.12em]">1. What happened</span>
                  <span className="text-[#86EFAC]">Observed</span>
                </div>
                <p className="text-sm font-semibold text-[#F4F3EF] mt-2 leading-snug">
                  {firstScreenBrief.whatHappened}
                </p>
              </div>
              <p className="font-cd-mono text-[11px] text-[#A3ADBB] mt-3">
                {firstScreenBrief.whatHappenedMeta}
              </p>
            </div>

            <div className="rounded-[14px] border border-[#252F3D] bg-[#080F1D] p-5 flex flex-col justify-between cd-glow-surface">
              <div>
                <div className="flex items-center justify-between gap-2 font-cd-mono text-[11px]">
                  <span className="text-[#C8A96B] uppercase tracking-[0.12em]">2. How strong it is</span>
                  <span className="text-[#38BDF8]">Official forecast</span>
                </div>
                <p className="font-cd-mono text-sm font-semibold text-[#F4F3EF] mt-2 leading-snug">
                  {firstScreenBrief.howStrong}
                </p>
              </div>
              <p className="font-cd-mono text-[11px] text-[#A3ADBB] mt-3">
                {firstScreenBrief.howStrongMeta}
              </p>
            </div>

            <div className="rounded-[14px] border border-[#252F3D] bg-[#080F1D] p-5 flex flex-col justify-between cd-glow-surface">
              <div>
                <div className="flex items-center justify-between gap-2 font-cd-mono text-[11px]">
                  <span className="text-[#C8A96B] uppercase tracking-[0.12em]">3. What it could affect</span>
                  <span className="text-[#C8A96B]">Our explanation</span>
                </div>
                <p className="text-sm text-[#D9E0E8] mt-2 leading-snug">
                  {firstScreenBrief.whatAffected}
                </p>
              </div>
              <p className="font-cd-mono text-[11px] text-[#A3ADBB] mt-3">
                {firstScreenBrief.whatAffectedMeta}
              </p>
            </div>
          </div>

          {/* Visitor Deterministic Brief, Role Lenses & Real Observation Exports */}
          <VisitorGuideDeck
            snapshot={snapshot}
            onJumpToSection={(sectionId) => {
              const el = document.getElementById(sectionId);
              if (el) el.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
            }}
            onSelectAudienceDepth={setAudienceLevel}
          />

          {/* Full-Width 4-Column NOAA Scale & L1 Solar Wind KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-6">
            {loadingTelemetry && !snapshot
              ? Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-36 rounded-[14px] bg-[#080F1D] border border-[#252F3D] animate-pulse" />
                ))
              : (
                <>
                  {scaleList.map((scale) => (
                    <div
                      key={scale.category}
                      className="rounded-[14px] border border-[#252F3D] bg-[#080F1D] p-5 flex flex-col justify-between cd-glow-surface"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 font-cd-mono text-xs text-[#A3ADBB]">
                          <span>NOAA {scale.category}-SCALE</span>
                          <span className="text-[#86EFAC]">
                            {scale.provenance === 'UNAVAILABLE' ? 'Observed · Unavailable' : 'Observed'}
                          </span>
                        </div>
                        <p
                          className={`font-cd-mono text-2xl font-semibold mt-2 ${scaleToneClasses(
                            scale.level,
                            scale.provenance
                          )}`}
                        >
                          {scale.label}
                        </p>
                      </div>
                      <p className="text-xs text-[#A3ADBB] mt-3 leading-relaxed">{scale.minorEffects}</p>
                    </div>
                  ))}

                  {snapshot && (
                    <div className="rounded-[14px] border border-[#252F3D] bg-[#080F1D] p-5 flex flex-col justify-between cd-glow-surface">
                      <div>
                        <div className="flex items-center justify-between gap-2 font-cd-mono text-xs text-[#A3ADBB]">
                          <span>L1 SOLAR WIND</span>
                          <span className="text-[#86EFAC]">
                            {snapshot.latestSolarWind ? 'Observed' : 'Observed · Unavailable'}
                          </span>
                        </div>
                        {snapshot.latestSolarWind ? (
                          <div className="flex items-baseline gap-2 mt-2">
                            <span className="font-cd-mono text-2xl font-semibold text-[#F4F3EF]">
                              {snapshot.latestSolarWind.speedKms}
                            </span>
                            <span className="font-cd-mono text-xs text-[#A3ADBB]">km/s</span>
                            <span className="text-[#A3ADBB] mx-1">·</span>
                            <span className="font-cd-mono text-base font-semibold text-[#C8A96B]">
                              Bz{' '}
                              {snapshot.latestSolarWind.bzNt > 0
                                ? `+${snapshot.latestSolarWind.bzNt}`
                                : snapshot.latestSolarWind.bzNt}{' '}
                              nT
                            </span>
                          </div>
                        ) : (
                          <p className="font-cd-mono text-xl text-[#A3ADBB] mt-2">Unavailable</p>
                        )}
                      </div>
                      <p className="font-cd-mono text-xs text-[#A3ADBB] mt-3">
                        {snapshot.latestSolarWind
                          ? `Density ${snapshot.latestSolarWind.densityCm3} p/cm³ · Bt ${snapshot.latestSolarWind.btNt} nT`
                          : 'Awaiting DSCOVR/ACE L1 plasma feed'}
                      </p>
                    </div>
                  )}
                </>
              )}
          </div>

          {/* Live Local Weather & Aurora Observatory */}
          <LiveSkyWeatherPanel
            useLocalTime={useLocalTime}
            onExploreAuroraCuriosity={handleCuriosityPrompt}
          />

          {/* Live NOAA GOES SUVI Solar Disk & Ovation Aurora Visual Observatory */}
          <SolarVisualObservatory onAskCuriosity={handleCuriosityPrompt} />

          {/* Dataset-Level Provenance & Health Table */}
          {snapshot && (
            <DatasetHealthPanel
              datasets={snapshot.datasets}
              historySummary={snapshot.historySummary}
              useLocalTime={useLocalTime}
            />
          )}

          {/* 02 · Telemetry Charts (Solar Wind, Kp, Forecast & Event Comparison) */}
          <div id="telemetry">
            {snapshot && (
              <ObservatoryCharts
                solarWindSeries={snapshot.solarWindSeries}
                kpSeries={snapshot.kpSeries}
                kpForecastSeries={snapshot.kpForecastSeries}
                goesXraySeries={snapshot.goesXraySeries}
                goesProtonSeries={snapshot.goesProtonSeries}
                analytics={snapshot.analytics}
                useLocalTime={useLocalTime}
              />
            )}
          </div>

          {/* 03 · Recent Events Timeline */}
          <EventTimeline
            events={snapshot?.events ?? []}
            selectedEventId={selectedEvent?.id ?? null}
            onSelectAndExplain={handleSelectAndExplain}
            useLocalTime={useLocalTime}
            isLoading={loadingTelemetry && !snapshot}
          />

          {/* 04 · Responsible Gemini Scientific Briefing */}
          <AiExplainerPanel
            selectedEvent={selectedEvent}
            snapshot={snapshot}
            audienceLevel={audienceLevel}
            onAudienceLevelChange={setAudienceLevel}
            providerPreference={providerPreference}
            onProviderPreferenceChange={setProviderPreference}
            explanation={explanation}
            isLoading={loadingExplanation}
            error={explanationError}
            onGenerateExplanation={requestExplanation}
          />
        </section>

        {/* 05 · THE LIGHT REALM */}
        <LightRealmEducation
          audienceLevel={audienceLevel}
          onAudienceLevelChange={setAudienceLevel}
        />
      </main>

      {/* Monumental Cloud Dynasty Footer */}
      <footer className="relative z-10 border-t border-[#252F3D] bg-[#030509] py-14">
        <div className="max-w-[1440px] mx-auto px-6 md:px-10 flex flex-col md:flex-row md:items-end justify-between gap-8">
          <div>
            <p className="font-cd-heading text-4xl md:text-5xl font-semibold tracking-[0.08em] text-[#F4F3EF]">
              CLOUD DYNASTY
            </p>
            <p className="font-cd-mono text-xs text-[#C8A96B] mt-2">
              SPACE WEATHER OBSERVATORY · BUILT FOR CLARITY &amp; SCIENTIFIC ACCURACY
            </p>
            <p className="text-xs text-[#A3ADBB] mt-3 max-w-xl leading-relaxed">
              Observational telemetry sourced from NOAA Space Weather Prediction Center (SWPC) and NASA CCMC DONKI. Every card is labeled Observed, Official forecast, or Our explanation.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-xs text-[#A3ADBB]">
            <a href="#entrance" className="hover:text-[#F4F3EF] transition-colors">
              Observatory
            </a>
            <a href="#telemetry" className="hover:text-[#F4F3EF] transition-colors">
              Telemetry
            </a>
            <a href="#briefing" className="hover:text-[#F4F3EF] transition-colors">
              AI Briefing
            </a>
            <a href="#light-realm" className="hover:text-[#F4F3EF] transition-colors">
              Light Realm
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
