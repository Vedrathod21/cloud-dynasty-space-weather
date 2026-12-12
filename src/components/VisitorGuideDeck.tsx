import React, { useMemo, useState } from 'react';
import { BookOpen, Compass, Download, Eye, GraduationCap, Lock, Sparkles } from 'lucide-react';
import type { SpaceWeatherSnapshot } from '../types/spaceWeather';

type VisitorLens = 'explorer' | 'student' | 'educator' | 'skywatcher';

interface VisitorGuideDeckProps {
  snapshot: SpaceWeatherSnapshot | null;
  onJumpToSection: (sectionId: string) => void;
  onSelectAudienceDepth: (level: 'beginner' | 'intermediate' | 'advanced') => void;
}

function triggerTextDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const VisitorGuideDeck: React.FC<VisitorGuideDeckProps> = ({
  snapshot,
  onJumpToSection,
  onSelectAudienceDepth,
}) => {
  const [lens, setLens] = useState<VisitorLens>('explorer');
  const [showPitchDrawer, setShowPitchDrawer] = useState(false);
  const [pitchPin, setPitchPin] = useState('');
  const [pitchLoading, setPitchLoading] = useState(false);
  const [pitchStatus, setPitchStatus] = useState<{ type: 'error' | 'success'; message: string } | null>(null);

  const handleDownloadPitchDeckPdf = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pitchPin.trim() || pitchLoading) return;
    setPitchLoading(true);
    setPitchStatus(null);
    try {
      const res = await fetch('/api/pitch-deck/pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: pitchPin.trim() }),
      });
      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error || 'Access denied. Please verify your presenter PIN.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'cloud-dynasty-jury-pitch-deck.pdf';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setPitchPin('');
      setPitchStatus({
        type: 'success',
        message: 'Verified. Executive Jury Pitch Deck PDF downloaded.',
      });
    } catch (err: unknown) {
      setPitchStatus({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to unlock PDF brief.',
      });
    } finally {
      setPitchLoading(false);
    }
  };

  const plainSummary = useMemo(() => {
    if (!snapshot) {
      return 'Connecting to NOAA SWPC and NASA DONKI public feeds to assemble verified current space-weather observations.';
    }
    const { r, s, g } = snapshot.scales;
    const maxScale = Math.max(r.level, s.level, g.level);
    const tone =
      maxScale === 0
        ? 'Quiet background solar-terrestrial conditions'
        : maxScale <= 1
          ? 'Minor space-weather activity observed'
          : maxScale === 2
            ? 'Moderate space-weather disturbance active'
            : 'Strong to severe solar-terrestrial activity underway';

    const windText = snapshot.latestSolarWind
      ? `L1 solar wind is ${snapshot.latestSolarWind.speedKms} km/s with IMF Bz ${
          snapshot.latestSolarWind.bzNt > 0
            ? `+${snapshot.latestSolarWind.bzNt}`
            : snapshot.latestSolarWind.bzNt
        } nT`
      : 'L1 solar wind stream currently unavailable';

    const kpText =
      snapshot.analytics.maxKp24h !== null
        ? `24h UTC peak Kp is ${snapshot.analytics.maxKp24h.toFixed(2)}`
        : '24h Kp peak unavailable';

    return `${tone} (R${r.level} / S${s.level} / G${g.level}). ${windText}, and ${kpText}. Surface life remains fully shielded by Earth’s atmosphere and magnetosphere.`;
  }, [snapshot]);

  const handleExportWindCsv = () => {
    if (!snapshot || snapshot.solarWindSeries.length === 0) return;
    const header = 'timestamp_utc,speed_kms,density_p_cm3,bz_nt,bt_nt,provenance,source\n';
    const rows = snapshot.solarWindSeries
      .map((s) =>
        [s.timestampUtc, s.speedKms, s.densityCm3, s.bzNt, s.btNt, s.provenance, `"${s.source}"`].join(',')
      )
      .join('\n');
    triggerTextDownload(`cloud-dynasty-solar-wind-${snapshot.fetchedAtUtc.slice(0, 10)}.csv`, header + rows, 'text/csv');
  };

  const handleExportKpCsv = () => {
    if (!snapshot || snapshot.kpSeries.length === 0) return;
    const header = 'timestamp_utc,kp_value,g_scale,status,provenance,source\n';
    const allRows = [...snapshot.kpSeries, ...(snapshot.kpForecastSeries ?? [])];
    const rows = allRows
      .map((k) => [k.timestampUtc, k.kpValue, k.gScale, k.status, k.provenance, `"${k.source}"`].join(','))
      .join('\n');
    triggerTextDownload(`cloud-dynasty-kp-observed-forecast-${snapshot.fetchedAtUtc.slice(0, 10)}.csv`, header + rows, 'text/csv');
  };

  const handleExportBriefMd = () => {
    if (!snapshot) return;
    const lines = [
      `# Cloud Dynasty Space Weather Observation Log`,
      `Fetched UTC: ${snapshot.fetchedAtUtc}`,
      `Feed Freshness: ${snapshot.dataFreshnessStatus}`,
      ``,
      `## Official NOAA Scales`,
      `- R-Scale (Radio Blackouts): ${snapshot.scales.r.label} (${snapshot.scales.r.provenance})`,
      `- S-Scale (Radiation Storms): ${snapshot.scales.s.label} (${snapshot.scales.s.provenance})`,
      `- G-Scale (Geomagnetic Storms): ${snapshot.scales.g.label} (${snapshot.scales.g.provenance})`,
      ``,
      `## Plain-Language Summary`,
      plainSummary,
      ``,
      `## Recent Cataloged Events (${snapshot.events.length})`,
      ...snapshot.events.slice(0, 8).map(
        (ev) => `- [${ev.provenance}] ${ev.startTimeUtc} — ${ev.title} (${ev.source}: ${ev.sourceUrl})`
      ),
      ``,
      `Note: Observational telemetry, official NOAA forecasts, and educational explanations are strictly separated.`,
    ];
    triggerTextDownload(`cloud-dynasty-classroom-brief-${snapshot.fetchedAtUtc.slice(0, 10)}.md`, lines.join('\n'), 'text/markdown');
  };

  const lensDetails: Record<
    VisitorLens,
    { title: string; tip: string; ctaLabel: string; target: string; depth?: 'beginner' | 'intermediate' | 'advanced' }
  > = {
    explorer: {
      title: 'Curious Explorer Path',
      tip: 'Start with the interactive Sun–Earth chain above, check live corona imagery below, or click any curiosity chip in the Briefing studio.',
      ctaLabel: 'Explore Live Corona & Aurora Maps',
      target: 'solar-imagery',
    },
    student: {
      title: 'Student Learning Mode',
      tip: 'Test your intuition in the Light Realm adaptive mastery tracker, try the What-If storm scale sandbox, and sync explanations to your level.',
      ctaLabel: 'Open Adaptive Study Studio',
      target: 'light-realm',
      depth: 'beginner',
    },
    educator: {
      title: 'Educator & Classroom Kit',
      tip: 'Export live observed CSV datasets or a formatted Markdown observation brief directly from current NOAA & NASA records for lab worksheets.',
      ctaLabel: 'Open Classroom Quiz & Logic Lab',
      target: 'light-realm',
      depth: 'intermediate',
    },
    skywatcher: {
      title: 'Amateur Astronomer & Aurora Chaser',
      tip: 'Check local cloud cover + geomagnetic latitude in Live Sky & Aurora, then inspect NOAA Ovation Northern/Southern oval forecasts.',
      ctaLabel: 'Check Local Sky & Clouds',
      target: 'sky-weather',
    },
  };

  const activeLens = lensDetails[lens];

  return (
    <div className="mt-6 rounded-[14px] border border-[#252F3D] bg-[#080F1D]/90 p-5 md:p-6 space-y-5 cd-glow-surface">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[#252F3D]">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 font-cd-mono text-[11px]">
            <span className="text-[#C8A96B] tracking-[0.16em]">
              RIGHT NOW IN SPACE WEATHER · VISITOR PATH
            </span>
            <span aria-hidden="true" className="text-[#A3ADBB]">·</span>
            <span className="text-[#C8A96B]">Our explanation</span>
          </div>
          <p className="text-sm md:text-base text-[#F4F3EF] leading-relaxed max-w-4xl">
            {plainSummary}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 rounded-[10px] bg-[#030509] border border-[#252F3D] self-start shrink-0" role="group" aria-label="Choose visitor perspective">
          {([
            { id: 'explorer', label: 'Explorer', icon: Compass },
            { id: 'student', label: 'Student', icon: BookOpen },
            { id: 'educator', label: 'Educator', icon: GraduationCap },
            { id: 'skywatcher', label: 'Skywatcher', icon: Eye },
          ] as const).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={lens === item.id}
                onClick={() => {
                  setLens(item.id);
                  const d = lensDetails[item.id].depth;
                  if (d) onSelectAudienceDepth(d);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-[7px] transition-colors whitespace-nowrap shrink-0 ${
                  lens === item.id
                    ? 'bg-[#101827] text-[#C8A96B] border border-[#C8A96B]/45'
                    : 'text-[#A3ADBB] hover:text-[#F4F3EF]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-[#F4F3EF]">{activeLens.title}</p>
          <p className="text-xs text-[#929CAB] leading-relaxed">{activeLens.tip}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {lens === 'educator' && snapshot && (
            <>
              <button
                type="button"
                onClick={handleExportWindCsv}
                disabled={snapshot.solarWindSeries.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-[8px] border border-[#252F3D] bg-[#030509] text-[#D9E0E8] hover:border-[#C8A96B] transition-colors disabled:opacity-40 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-[#C8A96B]" />
                Solar Wind CSV
              </button>
              <button
                type="button"
                onClick={handleExportKpCsv}
                disabled={snapshot.kpSeries.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-[8px] border border-[#252F3D] bg-[#030509] text-[#D9E0E8] hover:border-[#C8A96B] transition-colors disabled:opacity-40 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-[#38BDF8]" />
                Kp Observed + Forecast CSV
              </button>
              <button
                type="button"
                onClick={handleExportBriefMd}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-[8px] border border-[#252F3D] bg-[#030509] text-[#D9E0E8] hover:border-[#C8A96B] transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-[#34D399]" />
                Classroom Brief (.md)
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setShowPitchDrawer((v) => !v)}
            aria-expanded={showPitchDrawer}
            aria-controls="presenter-pdf-drawer"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-[9px] border border-[#252F3D] bg-[#030509] text-[#D9E0E8] hover:border-[#C8A96B] transition-colors whitespace-nowrap"
          >
            <Lock className="w-3.5 h-3.5 text-[#C8A96B]" />
            Presenter Brief PDF
          </button>

          <button
            type="button"
            onClick={() => onJumpToSection(activeLens.target)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-[9px] cd-btn-metallic text-[#F4F3EF] whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#C8A96B]" />
            {activeLens.ctaLabel}
          </button>
        </div>
      </div>

      {showPitchDrawer && (
        <div
          id="presenter-pdf-drawer"
          className="pt-4 border-t border-[#252F3D] flex flex-col md:flex-row md:items-center justify-between gap-4"
        >
          <div className="space-y-1">
            <p className="font-cd-mono text-[11px] text-[#C8A96B]">
              PIN-PROTECTED EXECUTIVE PRESENTATION &amp; JURY BRIEF PDF
            </p>
            <p className="text-xs text-[#A3ADBB] leading-relaxed">
              Verified presenters can unlock the full Cloud Dynasty speaking script, demo choreography, Q&amp;A briefing, and scorecard PDF directly from the server.
            </p>
          </div>

          <form onSubmit={handleDownloadPitchDeckPdf} className="flex flex-wrap items-center gap-2 shrink-0">
            <label htmlFor="pitch-deck-pin-input" className="sr-only">
              Presenter access PIN
            </label>
            <input
              id="pitch-deck-pin-input"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={32}
              value={pitchPin}
              onChange={(e) => setPitchPin(e.target.value)}
              placeholder="Enter access PIN"
              className="w-40 px-3 py-1.5 text-xs font-cd-mono rounded-[8px] bg-[#030509] border border-[#252F3D] text-[#F4F3EF] placeholder:text-[#929CAB] focus:border-[#C8A96B]"
            />
            <button
              type="submit"
              disabled={pitchLoading || !pitchPin.trim()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-[8px] border border-[#C8A96B]/60 bg-[#101827] text-[#F4F3EF] hover:border-[#C8A96B] transition-colors disabled:opacity-45 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-[#C8A96B]" />
              {pitchLoading ? 'Verifying...' : 'Unlock & Download PDF'}
            </button>
          </form>

          {pitchStatus && (
            <p
              role={pitchStatus.type === 'error' ? 'alert' : 'status'}
              aria-live="polite"
              className={`text-xs font-cd-mono ${
                pitchStatus.type === 'error' ? 'text-rose-300' : 'text-[#86EFAC]'
              }`}
            >
              {pitchStatus.message}
            </p>
          )}
        </div>
      )}
    </div>
  );
};
