import React, { useMemo, useState } from 'react';
import type {
  GoesProtonSample,
  GoesXraySample,
  KpIndexSample,
  SolarWindSample,
  SpaceWeatherAnalytics,
} from '../types/spaceWeather';

interface ObservatoryChartsProps {
  solarWindSeries: SolarWindSample[];
  kpSeries: KpIndexSample[];
  kpForecastSeries?: KpIndexSample[];
  goesXraySeries: GoesXraySample[];
  goesProtonSeries: GoesProtonSample[];
  analytics: SpaceWeatherAnalytics;
  useLocalTime: boolean;
}

function formatShortTime(iso: string, useLocalTime: boolean): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(11, 16);
  return useLocalTime
    ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
    : d.toISOString().slice(11, 16) + 'Z';
}

export const ObservatoryCharts: React.FC<ObservatoryChartsProps> = ({
  solarWindSeries,
  kpSeries,
  kpForecastSeries = [],
  goesXraySeries,
  goesProtonSeries,
  analytics,
  useLocalTime,
}) => {
  const [hoveredWindIdx, setHoveredWindIdx] = useState<number | null>(null);
  const [hoveredKpIdx, setHoveredKpIdx] = useState<number | null>(null);
  const [hoveredForecastIdx, setHoveredForecastIdx] = useState<number | null>(null);
  const [hoveredXrayIdx, setHoveredXrayIdx] = useState<number | null>(null);

  const windGeometry = useMemo(() => {
    const width = 620;
    const height = 220;
    const padL = 46;
    const padR = 46;
    const padT = 18;
    const padB = 34;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;

    if (solarWindSeries.length === 0) {
      return { width, height, padL, padR, padT, padB, plotW, plotH, speedPath: '', bzPath: '', points: [] };
    }

    const speeds = solarWindSeries.map((s) => s.speedKms);
    const minSpeed = Math.max(200, Math.floor((Math.min(...speeds) - 40) / 50) * 50);
    const maxSpeed = Math.max(minSpeed + 200, Math.ceil((Math.max(...speeds) + 40) / 50) * 50);

    const bzVals = solarWindSeries.map((s) => s.bzNt);
    const maxAbsBz = Math.max(10, Math.ceil(Math.max(...bzVals.map((v) => Math.abs(v))) / 5) * 5);

    const points = solarWindSeries.map((sample, idx) => {
      const x =
        solarWindSeries.length === 1
          ? padL + plotW / 2
          : padL + (idx / (solarWindSeries.length - 1)) * plotW;
      const speedY = padT + plotH - ((sample.speedKms - minSpeed) / (maxSpeed - minSpeed)) * plotH;
      const bzY = padT + plotH / 2 - (sample.bzNt / maxAbsBz) * (plotH / 2);
      return { x, speedY, bzY, sample };
    });

    const speedPath = points
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.speedY.toFixed(1)}`)
      .join(' ');
    const bzPath = points
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.bzY.toFixed(1)}`)
      .join(' ');

    return {
      width,
      height,
      padL,
      padR,
      padT,
      padB,
      plotW,
      plotH,
      minSpeed,
      maxSpeed,
      maxAbsBz,
      speedPath,
      bzPath,
      points,
    };
  }, [solarWindSeries]);

  const xrayGeometry = useMemo(() => {
    const width = 620;
    const height = 160;
    const padL = 54;
    const padR = 20;
    const padT = 16;
    const padB = 28;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;

    if (goesXraySeries.length === 0) {
      return { width, height, padL, padR, padT, padB, plotW, plotH, path: '', points: [] };
    }

    // Log10 flux scale clamped between 1e-9 (A0.1) and 1e-3 (X10)
    const minLog = -9;
    const maxLog = -3;

    const points = goesXraySeries.map((sample, idx) => {
      const x =
        goesXraySeries.length === 1
          ? padL + plotW / 2
          : padL + (idx / (goesXraySeries.length - 1)) * plotW;
      const logVal = Math.min(maxLog, Math.max(minLog, Math.log10(Math.max(1e-9, sample.fluxWm2))));
      const y = padT + plotH - ((logVal - minLog) / (maxLog - minLog)) * plotH;
      return { x, y, sample };
    });

    const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
    return { width, height, padL, padR, padT, padB, plotW, plotH, path, points };
  }, [goesXraySeries]);

  const activeWind =
    hoveredWindIdx !== null && windGeometry.points[hoveredWindIdx]
      ? windGeometry.points[hoveredWindIdx]
      : windGeometry.points[windGeometry.points.length - 1] ?? null;

  const activeKp =
    hoveredKpIdx !== null && kpSeries[hoveredKpIdx]
      ? kpSeries[hoveredKpIdx]
      : kpSeries[kpSeries.length - 1] ?? null;

  const activeXray =
    hoveredXrayIdx !== null && xrayGeometry.points[hoveredXrayIdx]
      ? xrayGeometry.points[hoveredXrayIdx]
      : xrayGeometry.points[xrayGeometry.points.length - 1] ?? null;

  const activeForecastKp =
    hoveredForecastIdx !== null && kpForecastSeries[hoveredForecastIdx]
      ? kpForecastSeries[hoveredForecastIdx]
      : kpForecastSeries[0] ?? null;

  const maxFlareCount = Math.max(1, ...analytics.flareClassCounts.map((c) => c.count));
  const maxKpBinCount = Math.max(1, ...analytics.kpDistribution.map((b) => b.count));

  const latestProton = goesProtonSeries[goesProtonSeries.length - 1] ?? null;

  const findNearestPointIdx = (
    e: React.PointerEvent<SVGSVGElement>,
    width: number,
    padL: number,
    plotW: number,
    count: number
  ): number | null => {
    if (count <= 0) return null;
    if (count === 1) return 0;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return null;
    const svgX = ((e.clientX - rect.left) / rect.width) * width;
    const ratio = Math.max(0, Math.min(1, (svgX - padL) / plotW));
    return Math.round(ratio * (count - 1));
  };

  return (
    <section aria-labelledby="analytics-heading" className="py-16 border-t border-[#252F3D]">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
        <div>
          <p className="font-cd-mono text-xs tracking-[0.18em] text-[#C8A96B] mb-2">
            02 · HELIOSPHERIC TELEMETRY &amp; ANALYTICS
          </p>
          <h2 id="analytics-heading" className="font-cd-heading text-3xl md:text-4xl font-semibold text-[#F4F3EF] cd-headline-balance">
            Solar Wind, GOES Flux &amp; Geomagnetic Response
          </h2>
        </div>
        <p className="text-sm text-[#929CAB] max-w-md">
          Continuous L1 plasma speed, IMF Bz, GOES-18 X-ray/proton flux, and rolling 24-hour UTC planetary Kp indices from NOAA SWPC.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Dual-Axis Solar Wind & IMF Bz Chart */}
        <div className="lg:col-span-7 rounded-[14px] border border-[#252F3D] bg-[#080F1D] p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
            <div>
              <h3 className="text-base font-semibold text-[#F4F3EF]">L1 Solar Wind Speed &amp; IMF Bz</h3>
              <p className="text-xs text-[#929CAB] mt-0.5">
                Solid gold: Bulk speed (km/s) · Dashed platinum: North–south Bz (nT)
              </p>
            </div>
            {activeWind ? (
              <div className="font-cd-mono text-xs text-[#D9E0E8] text-right">
                <span>{formatShortTime(activeWind.sample.timestampUtc, useLocalTime)}</span>
                <span className="mx-2 text-[#929CAB]">·</span>
                <span className="text-[#C8A96B]">{activeWind.sample.speedKms} km/s</span>
                <span className="mx-2 text-[#929CAB]">·</span>
                <span>Bz {activeWind.sample.bzNt > 0 ? `+${activeWind.sample.bzNt}` : activeWind.sample.bzNt} nT</span>
                <span className="mx-2 text-[#929CAB]">·</span>
                <span>{activeWind.sample.provenance}</span>
              </div>
            ) : (
              <span className="font-cd-mono text-xs text-rose-300">UNAVAILABLE</span>
            )}
          </div>

          {windGeometry.points.length === 0 ? (
            <div className="h-52 flex items-center justify-center border border-dashed border-[#252F3D] rounded-[10px] text-xs text-[#929CAB]">
              Live L1 solar wind telemetry is temporarily unavailable. Sample fabrication is disabled.
            </div>
          ) : (
            <div className="relative overflow-x-auto">
              <svg
                viewBox={`0 0 ${windGeometry.width} ${windGeometry.height}`}
                className="w-full h-auto cursor-crosshair select-none touch-none"
                role="img"
                aria-label="Solar wind speed and IMF Bz time series chart"
                onPointerDown={(e) => {
                  const idx = findNearestPointIdx(
                    e,
                    windGeometry.width,
                    windGeometry.padL,
                    windGeometry.plotW,
                    windGeometry.points.length
                  );
                  if (idx !== null) setHoveredWindIdx(idx);
                }}
                onPointerMove={(e) => {
                  const idx = findNearestPointIdx(
                    e,
                    windGeometry.width,
                    windGeometry.padL,
                    windGeometry.plotW,
                    windGeometry.points.length
                  );
                  if (idx !== null) setHoveredWindIdx(idx);
                }}
                onPointerLeave={() => setHoveredWindIdx(null)}
              >
                {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                  const y = windGeometry.padT + t * windGeometry.plotH;
                  return (
                    <line
                      key={t}
                      x1={windGeometry.padL}
                      x2={windGeometry.width - windGeometry.padR}
                      y1={y}
                      y2={y}
                      stroke="#252F3D"
                      strokeDasharray={t === 0.5 ? '3 3' : undefined}
                      strokeWidth="1"
                    />
                  );
                })}

                <text x="6" y={windGeometry.padT + 4} fill="#C8A96B" fontSize="10" fontFamily="IBM Plex Mono, monospace">
                  {windGeometry.maxSpeed ?? 700}
                </text>
                <text
                  x="6"
                  y={windGeometry.padT + windGeometry.plotH}
                  fill="#C8A96B"
                  fontSize="10"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {windGeometry.minSpeed ?? 300}
                </text>

                <text
                  x={windGeometry.width - 38}
                  y={windGeometry.padT + 4}
                  fill="#AAB7C8"
                  fontSize="10"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  +{windGeometry.maxAbsBz ?? 10}nT
                </text>
                <text
                  x={windGeometry.width - 38}
                  y={windGeometry.padT + windGeometry.plotH / 2 + 3}
                  fill="#929CAB"
                  fontSize="10"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  0 nT
                </text>
                <text
                  x={windGeometry.width - 38}
                  y={windGeometry.padT + windGeometry.plotH}
                  fill="#AAB7C8"
                  fontSize="10"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  -{windGeometry.maxAbsBz ?? 10}nT
                </text>

                {windGeometry.bzPath && (
                  <path
                    d={windGeometry.bzPath}
                    fill="none"
                    stroke="#AAB7C8"
                    strokeWidth="1.5"
                    strokeDasharray="4 3"
                  />
                )}
                {windGeometry.speedPath && (
                  <path d={windGeometry.speedPath} fill="none" stroke="#C8A96B" strokeWidth="2.2" />
                )}

                {windGeometry.points.map((pt, idx) => (
                  <g key={pt.sample.timestampUtc + idx}>
                    {hoveredWindIdx === idx && (
                      <>
                        <line
                          x1={pt.x}
                          x2={pt.x}
                          y1={windGeometry.padT}
                          y2={windGeometry.padT + windGeometry.plotH}
                          stroke="#F4F3EF"
                          strokeOpacity="0.25"
                          strokeWidth="1"
                        />
                        <circle cx={pt.x} cy={pt.speedY} r="4" fill="#C8A96B" stroke="#030509" strokeWidth="1.5" />
                        <circle cx={pt.x} cy={pt.bzY} r="3.5" fill="#AAB7C8" stroke="#030509" strokeWidth="1.5" />
                      </>
                    )}
                    <rect
                      x={pt.x - 14}
                      y={windGeometry.padT}
                      width="28"
                      height={windGeometry.plotH}
                      fill="transparent"
                      tabIndex={0}
                      aria-label={`Solar wind ${pt.sample.speedKms} km/s, Bz ${pt.sample.bzNt} nT at ${formatShortTime(pt.sample.timestampUtc, useLocalTime)}`}
                      onFocus={() => setHoveredWindIdx(idx)}
                      onClick={() => setHoveredWindIdx(idx)}
                    />
                  </g>
                ))}

                {windGeometry.points.length > 0 && (
                  <>
                    <text
                      x={windGeometry.padL}
                      y={windGeometry.height - 8}
                      fill="#929CAB"
                      fontSize="10"
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      {formatShortTime(windGeometry.points[0].sample.timestampUtc, useLocalTime)}
                    </text>
                    <text
                      x={windGeometry.width - windGeometry.padR}
                      y={windGeometry.height - 8}
                      textAnchor="end"
                      fill="#929CAB"
                      fontSize="10"
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      {formatShortTime(
                        windGeometry.points[windGeometry.points.length - 1].sample.timestampUtc,
                        useLocalTime
                      )}
                    </text>
                  </>
                )}
              </svg>
            </div>
          )}
        </div>

        {/* Right: Planetary Kp Index Chart */}
        <div className="lg:col-span-5 rounded-[14px] border border-[#252F3D] bg-[#080F1D] p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-4 mb-4">
              <div>
                <h3 className="text-base font-semibold text-[#F4F3EF]">Planetary Kp Index</h3>
                <p className="text-xs text-[#929CAB] mt-0.5">Kp ≥ 5 marks NOAA G1 geomagnetic storm threshold</p>
              </div>
              {activeKp ? (
                <div className="font-cd-mono text-xs text-right">
                  <span className="text-[#F4F3EF]">Kp {activeKp.kpValue.toFixed(2)}</span>
                  <span className="mx-1.5 text-[#929CAB]">·</span>
                  <span className="text-[#AAB7C8]">{activeKp.gScale}</span>
                </div>
              ) : (
                <span className="font-cd-mono text-xs text-rose-300">UNAVAILABLE</span>
              )}
            </div>

            {kpSeries.length === 0 ? (
              <div className="h-44 flex items-center justify-center border border-dashed border-[#252F3D] rounded-[10px] text-xs text-[#929CAB]">
                Planetary Kp magnetometer feed temporarily unavailable.
              </div>
            ) : (
              <>
                <div className="relative h-44 flex items-end gap-1.5 pt-6 pb-2 border-b border-[#252F3D]">
                  <div
                    className="absolute left-0 right-0 border-t border-dashed border-[#C8A96B]/60 pointer-events-none"
                    style={{ bottom: `${(5 / 9) * 100}%` }}
                  >
                    <span className="font-cd-mono text-[10px] text-[#C8A96B] bg-[#080F1D] pr-1.5 -mt-2.5 inline-block">
                      G1 (Kp 5)
                    </span>
                  </div>

                  {kpSeries.map((kp, idx) => {
                    const heightPct = Math.max(6, Math.min(100, (kp.kpValue / 9) * 100));
                    const barColor =
                      kp.kpValue >= 7
                        ? 'bg-[#6550A0]'
                        : kp.kpValue >= 5
                          ? 'bg-[#C8A96B]'
                          : kp.kpValue >= 4
                            ? 'bg-[#315D91]'
                            : 'bg-[#AAB7C8]/55';
                    return (
                      <button
                        key={kp.timestampUtc + idx}
                        type="button"
                        onMouseEnter={() => setHoveredKpIdx(idx)}
                        onFocus={() => setHoveredKpIdx(idx)}
                        onClick={() => setHoveredKpIdx(idx)}
                        onMouseLeave={() => setHoveredKpIdx(null)}
                        className="flex-1 h-full flex items-end group focus:outline-none"
                        aria-label={`Kp ${kp.kpValue} at ${formatShortTime(kp.timestampUtc, useLocalTime)}`}
                      >
                        <div
                          className={`w-full rounded-t-[4px] transition-opacity ${barColor} ${
                            hoveredKpIdx === idx ? 'opacity-100 ring-1 ring-[#F4F3EF]' : 'opacity-85 group-hover:opacity-100'
                          }`}
                          style={{ height: `${heightPct}%` }}
                        />
                      </button>
                    );
                  })}
                </div>
                <div className="flex justify-between font-cd-mono text-[10px] text-[#929CAB] mt-2">
                  <span>{kpSeries[0] ? formatShortTime(kpSeries[0].timestampUtc, useLocalTime) : '—'}</span>
                  <span>3-Hour Magnetometer Intervals</span>
                  <span>
                    {kpSeries[kpSeries.length - 1]
                      ? formatShortTime(kpSeries[kpSeries.length - 1].timestampUtc, useLocalTime)
                      : '—'}
                  </span>
                </div>
              </>
            )}
          </div>

          {/* Rolling 24h UTC KPIs (Team 05) */}
          <div className="grid grid-cols-3 gap-4 pt-5 mt-5 border-t border-[#252F3D]">
            <div>
              <p className="text-[11px] text-[#929CAB]">24h UTC Kp Max</p>
              <p className="font-cd-mono text-lg font-semibold text-[#F4F3EF] mt-0.5">
                {analytics.maxKp24h !== null ? analytics.maxKp24h.toFixed(2) : '—'}
              </p>
              <p className="font-cd-mono text-[10px] text-[#929CAB]">{analytics.kp24hSampleCount} intervals</p>
            </div>
            <div>
              <p className="text-[11px] text-[#929CAB]">Avg CME Speed</p>
              <p className="font-cd-mono text-lg font-semibold text-[#F4F3EF] mt-0.5">
                {analytics.averageCmeSpeedKms !== null ? `${analytics.averageCmeSpeedKms} km/s` : '—'}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[#929CAB]">Flare Count (M/X)</p>
              <p className="font-cd-mono text-lg font-semibold text-[#C8A96B] mt-0.5">
                {analytics.flareClassCounts
                  .filter((c) => c.classLabel === 'M' || c.classLabel === 'X')
                  .reduce((sum, c) => sum + c.count, 0)}
              </p>
            </div>
          </div>
          <p className="text-[11px] text-[#929CAB] mt-3 leading-relaxed">{analytics.methodologyNote}</p>
        </div>

        {/* Bottom Row: GOES-18 Primary X-Ray (0.1-0.8nm) & Energetic Protons (>=10 MeV) */}
        <div className="lg:col-span-8 rounded-[14px] border border-[#252F3D] bg-[#080F1D] p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-3">
            <div>
              <h3 className="text-base font-semibold text-[#F4F3EF]">GOES Primary X-Ray Flux (0.1–0.8 nm)</h3>
              <p className="text-xs text-[#929CAB] mt-0.5">
                Logarithmic solar X-ray irradiance (W/m²) · M1 (10⁻⁵) marks R1 Radio Blackout threshold
              </p>
            </div>
            {activeXray ? (
              <div className="font-cd-mono text-xs text-[#D9E0E8]">
                <span className="text-[#C8A96B]">{activeXray.sample.flareClass}</span>
                <span className="mx-2 text-[#929CAB]">·</span>
                <span>{activeXray.sample.fluxWm2.toExponential(2)} W/m²</span>
                <span className="mx-2 text-[#929CAB]">·</span>
                <span>{formatShortTime(activeXray.sample.timestampUtc, useLocalTime)}</span>
              </div>
            ) : (
              <span className="font-cd-mono text-xs text-rose-300">UNAVAILABLE</span>
            )}
          </div>

          {xrayGeometry.points.length === 0 ? (
            <div className="h-36 flex items-center justify-center border border-dashed border-[#252F3D] rounded-[10px] text-xs text-[#929CAB]">
              GOES X-ray flux channel unavailable.
            </div>
          ) : (
            <div className="relative overflow-x-auto">
              <svg
                viewBox={`0 0 ${xrayGeometry.width} ${xrayGeometry.height}`}
                className="w-full h-auto cursor-crosshair select-none touch-none"
                role="img"
                aria-label="GOES primary X-ray flux logarithmic chart"
                onPointerDown={(e) => {
                  const idx = findNearestPointIdx(
                    e,
                    xrayGeometry.width,
                    xrayGeometry.padL,
                    xrayGeometry.plotW,
                    xrayGeometry.points.length
                  );
                  if (idx !== null) setHoveredXrayIdx(idx);
                }}
                onPointerMove={(e) => {
                  const idx = findNearestPointIdx(
                    e,
                    xrayGeometry.width,
                    xrayGeometry.padL,
                    xrayGeometry.plotW,
                    xrayGeometry.points.length
                  );
                  if (idx !== null) setHoveredXrayIdx(idx);
                }}
                onPointerLeave={() => setHoveredXrayIdx(null)}
              >
                {/* M1 threshold line at -5 on [-9, -3] scale */}
                {(() => {
                  const m1Y = xrayGeometry.padT + xrayGeometry.plotH - ((-5 - -9) / 6) * xrayGeometry.plotH;
                  return (
                    <>
                      <line
                        x1={xrayGeometry.padL}
                        x2={xrayGeometry.width - xrayGeometry.padR}
                        y1={m1Y}
                        y2={m1Y}
                        stroke="#C8A96B"
                        strokeOpacity="0.45"
                        strokeDasharray="4 4"
                      />
                      <text x="6" y={m1Y + 3} fill="#C8A96B" fontSize="10" fontFamily="IBM Plex Mono, monospace">
                        M1 (R1)
                      </text>
                    </>
                  );
                })()}
                <text x="6" y={xrayGeometry.padT + 6} fill="#929CAB" fontSize="10" fontFamily="IBM Plex Mono, monospace">
                  X10
                </text>
                <text
                  x="6"
                  y={xrayGeometry.padT + xrayGeometry.plotH}
                  fill="#929CAB"
                  fontSize="10"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  A0.1
                </text>
                <path d={xrayGeometry.path} fill="none" stroke="#315D91" strokeWidth="2.2" />
                {xrayGeometry.points.map((pt, idx) => (
                  <g key={pt.sample.timestampUtc + idx}>
                    {hoveredXrayIdx === idx && (
                      <circle cx={pt.x} cy={pt.y} r="4" fill="#F4F3EF" stroke="#315D91" strokeWidth="1.5" />
                    )}
                    <rect
                      x={pt.x - 12}
                      y={xrayGeometry.padT}
                      width="24"
                      height={xrayGeometry.plotH}
                      fill="transparent"
                      tabIndex={0}
                      aria-label={`GOES X-ray ${pt.sample.flareClass} (${pt.sample.fluxWm2.toExponential(2)} W/m²) at ${formatShortTime(pt.sample.timestampUtc, useLocalTime)}`}
                      onFocus={() => setHoveredXrayIdx(idx)}
                      onClick={() => setHoveredXrayIdx(idx)}
                    />
                  </g>
                ))}
              </svg>
            </div>
          )}
        </div>

        {/* GOES Energetic Proton Card */}
        <div className="lg:col-span-4 rounded-[14px] border border-[#252F3D] bg-[#080F1D] p-6 flex flex-col justify-between">
          <div>
            <p className="font-cd-mono text-xs text-[#929CAB]">GOES ENERGETIC PROTONS (≥10 MeV)</p>
            <p className="font-cd-mono text-3xl font-semibold text-[#F4F3EF] mt-3">
              {latestProton ? `${latestProton.fluxPfu.toFixed(3)} pfu` : 'Unavailable'}
            </p>
            <p className="font-cd-mono text-xs text-[#C8A96B] mt-1">
              {latestProton
                ? `Derived S-Scale: S${latestProton.sScaleLevel} · ${latestProton.provenance}`
                : 'Provenance: UNAVAILABLE'}
            </p>
          </div>
          <div className="pt-4 mt-4 border-t border-[#252F3D] space-y-1.5 text-xs text-[#929CAB]">
            <p>Threshold: ≥10 pfu initiates NOAA S1 (Minor) Solar Radiation Storm.</p>
            <p className="font-cd-mono text-[11px]">
              {latestProton
                ? `${latestProton.source} · ${formatShortTime(latestProton.timestampUtc, useLocalTime)}`
                : 'Awaiting GOES proton stream'}
            </p>
          </div>
        </div>

        {/* Official NOAA 3-Day Kp Forecast (Distinct from Observed Data) */}
        <div className="lg:col-span-6 rounded-[14px] border border-[#252F3D] bg-[#080F1D] p-6 flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-start justify-between gap-4 mb-4">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-semibold text-[#F4F3EF]">NOAA 3-Day Kp Forecast</h3>
                  <span className="font-cd-mono text-[11px] text-[#38BDF8]">FORECAST</span>
                </div>
                <p className="text-xs text-[#929CAB] mt-0.5">
                  Official SWPC 3-hour predicted geomagnetic outlook (kept separate from observed indices)
                </p>
              </div>
              {activeForecastKp ? (
                <div className="font-cd-mono text-xs text-right">
                  <span className="text-[#38BDF8]">Kp {activeForecastKp.kpValue.toFixed(2)}</span>
                  <span className="mx-1.5 text-[#929CAB]">·</span>
                  <span className="text-[#AAB7C8]">{activeForecastKp.gScale}</span>
                </div>
              ) : (
                <span className="font-cd-mono text-xs text-[#929CAB]">UNAVAILABLE</span>
              )}
            </div>

            {kpForecastSeries.length === 0 ? (
              <div className="h-36 flex items-center justify-center border border-dashed border-[#252F3D] rounded-[10px] text-xs text-[#929CAB]">
                Official 3-day NOAA Kp forecast is temporarily unavailable.
              </div>
            ) : (
              <>
                <div className="relative h-36 flex items-end gap-1 pt-5 pb-2 border-b border-[#252F3D]">
                  <div
                    className="absolute left-0 right-0 border-t border-dashed border-[#C8A96B]/55 pointer-events-none"
                    style={{ bottom: `${(5 / 9) * 100}%` }}
                  >
                    <span className="font-cd-mono text-[10px] text-[#C8A96B] bg-[#080F1D] pr-1.5 -mt-2.5 inline-block">
                      G1 (Kp 5)
                    </span>
                  </div>
                  {kpForecastSeries.map((kp, idx) => {
                    const heightPct = Math.max(6, Math.min(100, (kp.kpValue / 9) * 100));
                    const barColor =
                      kp.kpValue >= 5
                        ? 'bg-[#C8A96B]'
                        : kp.kpValue >= 4
                          ? 'bg-[#38BDF8]'
                          : 'bg-[#315D91]/75';
                    return (
                      <button
                        key={kp.timestampUtc + idx}
                        type="button"
                        onMouseEnter={() => setHoveredForecastIdx(idx)}
                        onFocus={() => setHoveredForecastIdx(idx)}
                        onClick={() => setHoveredForecastIdx(idx)}
                        onMouseLeave={() => setHoveredForecastIdx(null)}
                        className="flex-1 h-full flex items-end group focus:outline-none"
                        aria-label={`Forecast Kp ${kp.kpValue} for ${formatShortTime(kp.timestampUtc, useLocalTime)}`}
                      >
                        <div
                          className={`w-full rounded-t-[3px] transition-opacity ${barColor} ${
                            hoveredForecastIdx === idx ? 'opacity-100 ring-1 ring-[#F4F3EF]' : 'opacity-80 group-hover:opacity-100'
                          }`}
                          style={{ height: `${heightPct}%` }}
                        />
                      </button>
                    );
                  })}
                </div>
                <div className="flex justify-between font-cd-mono text-[10px] text-[#929CAB] mt-2">
                  <span>{formatShortTime(kpForecastSeries[0].timestampUtc, useLocalTime)}</span>
                  <span>
                    {activeForecastKp
                      ? `Selected Window: ${activeForecastKp.timestampUtc.slice(5, 16).replace('T', ' ')} UTC`
                      : '72-Hour NOAA SWPC Outlook'}
                  </span>
                  <span>{formatShortTime(kpForecastSeries[kpForecastSeries.length - 1].timestampUtc, useLocalTime)}</span>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Recent Activity Comparison: Flare Class & Kp Severity Distribution */}
        <div className="lg:col-span-6 rounded-[14px] border border-[#252F3D] bg-[#080F1D] p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-4 mb-4">
              <div>
                <h3 className="text-base font-semibold text-[#F4F3EF]">Event &amp; Severity Comparison</h3>
                <p className="text-xs text-[#929CAB] mt-0.5">
                  Comparing observed solar flare classes and Kp intervals across the retrieved window
                </p>
              </div>
              <span className="font-cd-mono text-[11px] text-[#C8A96B]">{analytics.provenance}</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div className="space-y-2.5">
                <p className="font-cd-mono text-[11px] text-[#AAB7C8]">SOLAR FLARES BY CLASS ({analytics.totalEventsWindow} EVENTS)</p>
                {analytics.flareClassCounts.map((item) => {
                  const pct = Math.round((item.count / maxFlareCount) * 100);
                  return (
                    <div key={item.classLabel} className="space-y-1">
                      <div className="flex justify-between font-cd-mono text-xs">
                        <span className="text-[#D9E0E8]">Class {item.classLabel}</span>
                        <span className="text-[#C8A96B]">{item.count}</span>
                      </div>
                      <div className="h-2 rounded-full bg-[#030509] border border-[#252F3D] overflow-hidden">
                        <div
                          className="h-full bg-[#C8A96B] transition-[width] duration-300"
                          style={{ width: `${item.count > 0 ? Math.max(8, pct) : 0}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-2.5">
                <p className="font-cd-mono text-[11px] text-[#AAB7C8]">OBSERVED KP INTERVAL MIX</p>
                {analytics.kpDistribution.map((bin) => {
                  const pct = Math.round((bin.count / maxKpBinCount) * 100);
                  return (
                    <div key={bin.rangeLabel} className="space-y-1">
                      <div className="flex justify-between font-cd-mono text-xs">
                        <span className="text-[#D9E0E8] truncate pr-2">{bin.rangeLabel}</span>
                        <span className="text-[#38BDF8] shrink-0">{bin.count}</span>
                      </div>
                      <div className="h-2 rounded-full bg-[#030509] border border-[#252F3D] overflow-hidden">
                        <div
                          className="h-full bg-[#38BDF8] transition-[width] duration-300"
                          style={{ width: `${bin.count > 0 ? Math.max(8, pct) : 0}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <p className="text-[11px] text-[#929CAB] mt-4 pt-3 border-t border-[#252F3D]">
            {analytics.peakCmeSpeedKms !== null
              ? `Peak cataloged CME speed in window: ${analytics.peakCmeSpeedKms} km/s (Avg ${analytics.averageCmeSpeedKms ?? '—'} km/s).`
              : 'No cataloged CME speed records in current window.'}
          </p>
        </div>
      </div>
    </section>
  );
};
