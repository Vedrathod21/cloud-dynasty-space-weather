import React, { useState } from 'react';
import { ExternalLink, Eye, Globe2, ImageOff, RefreshCw, Sun } from 'lucide-react';

type ImageryChannel = 'suvi-195' | 'suvi-304' | 'aurora-north' | 'aurora-south';

interface ChannelMeta {
  id: ImageryChannel;
  label: string;
  title: string;
  wavelengthOrModel: string;
  provenance: 'OBSERVED' | 'FORECAST';
  sourceName: string;
  sourceUrl: string;
  guideText: string;
  visitorTip: string;
  curiosityQuestion: string;
}

const CHANNELS: ChannelMeta[] = [
  {
    id: 'suvi-195',
    label: 'SUVI 195 Å Corona',
    title: 'GOES Solar Ultraviolet Imager — 195 Å Coronal Plasma',
    wavelengthOrModel: 'Extreme Ultraviolet (~1.5M K corona)',
    provenance: 'OBSERVED',
    sourceName: 'NOAA SWPC GOES SUVI',
    sourceUrl: 'https://www.swpc.noaa.gov/products/goes-solar-ultraviolet-imager-suvi',
    guideText:
      'Dark patches are Coronal Holes where open magnetic field lines let fast solar wind escape toward Earth. Bright glowing arcs trace active sunspot regions capable of solar flares.',
    visitorTip: 'Look for dark regions near the Sun’s equator—those often send faster solar wind streams toward Earth 2–4 days later.',
    curiosityQuestion: 'Explain what dark coronal holes and bright active loops in GOES SUVI 195 Å solar imagery tell forecasters.',
  },
  {
    id: 'suvi-304',
    label: 'SUVI 304 Å Filaments',
    title: 'GOES Solar Ultraviolet Imager — 304 Å Chromosphere',
    wavelengthOrModel: 'He II Emission (~50,000 K)',
    provenance: 'OBSERVED',
    sourceName: 'NOAA SWPC GOES SUVI',
    sourceUrl: 'https://www.swpc.noaa.gov/products/goes-solar-ultraviolet-imager-suvi',
    guideText:
      'Captures cooler solar chromosphere loops, prominences along the solar limb, and dense magnetic filaments that can erupt as Coronal Mass Ejections (CMEs).',
    visitorTip: 'Filament loops projecting off the Sun’s edge show cooler plasma suspended by magnetic fields above the surface.',
    curiosityQuestion: 'How do solar filaments and prominences seen in 304 Å EUV light relate to Coronal Mass Ejections?',
  },
  {
    id: 'aurora-north',
    label: 'Ovation Aurora North',
    title: 'NOAA Ovation Auroral Oval Forecast — Northern Hemisphere',
    wavelengthOrModel: 'OVATION Prime Short-Term Model',
    provenance: 'FORECAST',
    sourceName: 'NOAA SWPC Aurora Dashboard',
    sourceUrl: 'https://www.swpc.noaa.gov/products/aurora-30-minute-forecast',
    guideText:
      'Maps modeled auroral precipitation energy driven by recent L1 solar wind measurements (~30–90 minute lead time). Green bands show typical probability; yellow/red indicate intense arcs.',
    visitorTip: 'Even when a bright oval passes overhead, clear dark night skies (check Live Sky & Aurora above) are required to see it.',
    curiosityQuestion: 'How does the NOAA Ovation aurora forecast use L1 solar wind data to estimate short-term auroral oval intensity?',
  },
  {
    id: 'aurora-south',
    label: 'Ovation Aurora South',
    title: 'NOAA Ovation Auroral Oval Forecast — Southern Hemisphere',
    wavelengthOrModel: 'OVATION Prime Short-Term Model',
    provenance: 'FORECAST',
    sourceName: 'NOAA SWPC Aurora Dashboard',
    sourceUrl: 'https://www.swpc.noaa.gov/products/aurora-30-minute-forecast',
    guideText:
      'Mirrors geomagnetic particle precipitation over Antarctica, southern Australia, New Zealand, and high southern latitudes (Aurora Australis).',
    visitorTip: 'Geomagnetic storms drive conjugate auroras simultaneously in both the Northern and Southern polar ovals.',
    curiosityQuestion: 'Why do Aurora Borealis and Aurora Australis intensify together during geomagnetic storms?',
  },
];

interface SolarVisualObservatoryProps {
  onAskCuriosity?: (prompt: string) => void;
}

export const SolarVisualObservatory: React.FC<SolarVisualObservatoryProps> = ({ onAskCuriosity }) => {
  const [activeId, setActiveId] = useState<ImageryChannel>('suvi-195');
  const [refreshNonce, setRefreshNonce] = useState<number>(0);
  const [imgFailed, setImgFailed] = useState<Record<string, boolean>>({});
  const [imgLoaded, setImgLoaded] = useState<Record<string, boolean>>({});

  const channel = CHANNELS.find((c) => c.id === activeId) ?? CHANNELS[0];
  const frameKey = `${channel.id}-${refreshNonce}`;
  const imgSrc = `/api/noaa-imagery/${channel.id}?v=${refreshNonce}`;
  const hasFailed = Boolean(imgFailed[frameKey]);
  const isLoaded = Boolean(imgLoaded[frameKey]);

  return (
    <section
      id="solar-imagery"
      aria-labelledby="solar-imagery-heading"
      className="mt-12 rounded-[14px] border border-[#252F3D] bg-[#080F1D]/92 p-6 md:p-8 cd-glow-surface"
    >
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 pb-6 border-b border-[#252F3D]">
        <div>
          <p className="font-cd-mono text-xs tracking-[0.18em] text-[#C8A96B] mb-2">
            LIVE SOLAR &amp; AURORA IMAGERY · NOAA SWPC GOES-SUVI &amp; OVATION
          </p>
          <h2 id="solar-imagery-heading" className="font-cd-heading text-2xl md:text-3xl font-semibold text-[#F4F3EF]">
            Live Solar Corona &amp; Polar Auroral Oval Maps
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="Solar and aurora imagery channels"
            className="flex flex-wrap items-center gap-1 p-1 rounded-[10px] bg-[#030509] border border-[#252F3D]"
          >
            {CHANNELS.map((item) => {
              const selected = item.id === activeId;
              return (
                <button
                  key={item.id}
                  id={`imagery-tab-${item.id}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls={`imagery-panel-${item.id}`}
                  onClick={() => setActiveId(item.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-[7px] transition-colors whitespace-nowrap shrink-0 ${
                    selected
                      ? 'bg-[#101827] text-[#C8A96B] border border-[#C8A96B]/45'
                      : 'text-[#A3ADBB] hover:text-[#F4F3EF]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => setRefreshNonce((n) => n + 1)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-[9px] border border-[#252F3D] bg-[#030509] text-[#D9E0E8] hover:border-[#C8A96B]/60 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${!isLoaded && !hasFailed ? 'animate-spin' : ''}`} />
            Reload Frame
          </button>
        </div>
      </div>

      <div
        id={`imagery-panel-${channel.id}`}
        role="tabpanel"
        aria-labelledby={`imagery-tab-${channel.id}`}
        className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-6 items-stretch"
      >
        {/* Live Image Frame with Loading Overlay & Zero-Broken-Image Fallback */}
        <div className="lg:col-span-6 rounded-[12px] border border-[#252F3D] bg-[#030509] p-4 flex flex-col justify-between">
          {hasFailed ? (
            <div className="min-h-[300px] flex flex-col items-center justify-center text-center p-6 rounded-[10px] border border-dashed border-[#252F3D] bg-[#080F1D]">
              <ImageOff className="w-8 h-8 text-[#A3ADBB] mb-3" />
              <p className="text-sm font-semibold text-[#F4F3EF]">Live NOAA Image Temporarily Unavailable</p>
              <p className="text-xs text-[#A3ADBB] mt-1.5 max-w-sm">
                Upstream NOAA SWPC imagery did not respond in time. No cached placeholder image is fabricated; retry or open the official NOAA page directly.
              </p>
              <button
                type="button"
                onClick={() => setRefreshNonce((n) => n + 1)}
                className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-[8px] border border-[#C8A96B]/50 bg-[#030509] text-[#F4F3EF] hover:border-[#C8A96B] transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5 text-[#C8A96B]" />
                Retry Frame
              </button>
            </div>
          ) : (
            <div className="relative rounded-[10px] overflow-hidden bg-black flex items-center justify-center min-h-[280px]">
              {!isLoaded && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#030509]/85 z-10">
                  <RefreshCw className="w-5 h-5 text-[#C8A96B] animate-spin" />
                  <span className="font-cd-mono text-[11px] text-[#AAB7C8]">
                    Loading live NOAA frame...
                  </span>
                </div>
              )}
              <img
                src={imgSrc}
                alt={channel.title}
                referrerPolicy="no-referrer"
                onLoad={() => setImgLoaded((prev) => ({ ...prev, [frameKey]: true }))}
                onError={() => setImgFailed((prev) => ({ ...prev, [frameKey]: true }))}
                className={`w-full max-h-[420px] object-contain transition-opacity duration-300 ${
                  isLoaded ? 'opacity-100' : 'opacity-20'
                }`}
              />
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 font-cd-mono text-[11px] text-[#A3ADBB]">
            <span>{channel.sourceName}</span>
            <span className={channel.provenance === 'OBSERVED' ? 'text-[#86EFAC]' : 'text-[#38BDF8]'}>
              {channel.provenance === 'OBSERVED' ? 'Observed' : 'Official forecast'}
            </span>
          </div>
        </div>

        {/* Visitor Scientific Reading Guide */}
        <div className="lg:col-span-6 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div>
              <div className="flex items-center gap-2 font-cd-mono text-xs text-[#C8A96B] mb-1">
                {channel.id.startsWith('suvi') ? <Sun className="w-4 h-4" /> : <Globe2 className="w-4 h-4" />}
                <span>{channel.wavelengthOrModel.toUpperCase()}</span>
              </div>
              <h3 className="font-cd-heading text-2xl font-semibold text-[#F4F3EF]">
                {channel.title}
              </h3>
            </div>

            <div className="rounded-[12px] border border-[#252F3D] bg-[#030509] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2 font-cd-mono text-[11px]">
                <span className="text-[#AAB7C8]">WHAT VISITORS ARE SEEING</span>
                <span className="text-[#C8A96B]">Our explanation</span>
              </div>
              <p className="text-sm text-[#D9E0E8] leading-relaxed">{channel.guideText}</p>
            </div>

            <div className="rounded-[12px] border border-[#252F3D] bg-[#030509] p-5 space-y-2">
              <div className="flex items-center justify-between gap-2 font-cd-mono text-[11px]">
                <span className="text-[#38BDF8]">AMATEUR ASTRONOMER &amp; STUDENT TIP</span>
                <span className="text-[#C8A96B]">Our explanation</span>
              </div>
              <p className="text-xs md:text-sm text-[#A3ADBB] leading-relaxed">{channel.visitorTip}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#252F3D]">
            <a
              href={channel.sourceUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#D9E0E8] hover:text-[#C8A96B] transition-colors"
            >
              Official NOAA SWPC Product Page
              <ExternalLink className="w-3.5 h-3.5" />
            </a>

            {onAskCuriosity && (
              <button
                type="button"
                onClick={() => onAskCuriosity(channel.curiosityQuestion)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-[9px] cd-btn-metallic text-[#F4F3EF] whitespace-nowrap"
              >
                <Eye className="w-3.5 h-3.5 text-[#C8A96B]" />
                Explain This View in Briefing
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
