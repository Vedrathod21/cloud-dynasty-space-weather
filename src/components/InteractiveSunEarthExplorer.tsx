import React, { useState } from 'react';
import { Activity, ArrowRight, Compass, Globe, Radio, Satellite, Sparkles, Sun } from 'lucide-react';
import type { SpaceWeatherSnapshot } from '../types/spaceWeather';

type CouplingNodeId = 'sun' | 'l1' | 'magnetopause' | 'aurora' | 'tech';

interface InteractiveSunEarthExplorerProps {
  snapshot: SpaceWeatherSnapshot | null;
  audienceLevel: 'beginner' | 'intermediate' | 'advanced';
  onAskCuriosity: (question: string) => void;
}

interface NodeMeta {
  id: CouplingNodeId;
  step: string;
  title: string;
  shortTag: string;
  distanceLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  explanations: Record<'beginner' | 'intermediate' | 'advanced', string>;
  curiosityQuestion: string;
}

const NODES: NodeMeta[] = [
  {
    id: 'sun',
    step: '01',
    title: 'Solar Active Region',
    shortTag: 'Photons & Plasma Launch',
    distanceLabel: '0 AU (Sun)',
    icon: Sun,
    explanations: {
      beginner:
        'Magnetic loops on the Sun twist and snap, releasing bursts of X-ray light (solar flares) and giant clouds of plasma (CMEs). Light arrives in ~8 minutes; plasma takes 1 to 3 days.',
      intermediate:
        'Active regions release GOES 0.1–0.8 nm X-ray flares (mapped to R1–R5 radio blackout scales) and coronal mass ejections whose radial speed determines transit time toward Earth.',
      advanced:
        'Coronal magnetic reconnection accelerates electrons/ions and launches flux-rope CMEs. Soft X-ray irradiance drives prompt sunlit D-region ionization while WSA-Enlil kinematics govern 1 AU arrival.',
    },
    curiosityQuestion: 'How do current solar flare X-ray levels and CME activity compare right now, and which arrives faster at Earth?',
  },
  {
    id: 'l1',
    step: '02',
    title: 'L1 Upstream Sentinels',
    shortTag: 'DSCOVR & ACE (~1.5M km)',
    distanceLabel: '~1.5M km upstream',
    icon: Satellite,
    explanations: {
      beginner:
        'Spacecraft parked 1.5 million kilometers toward the Sun measure the solar wind speed and magnetic direction about 15 to 60 minutes before that wind reaches Earth.',
      intermediate:
        'L1 plasma instruments report bulk speed (km/s), proton density (p/cm³), and Interplanetary Magnetic Field Bz (nT). Negative Bz signals stronger magnetospheric coupling.',
      advanced:
        'In-situ Faraday cup and fluxgate magnetometer telemetry at L1 provides short-lead solar wind dynamic pressure (n·v²) and GSM IMF Bz used in Newell coupling approximations.',
    },
    curiosityQuestion: 'What do the latest L1 solar wind speed and IMF Bz readings tell us about energy transfer over the next hour?',
  },
  {
    id: 'magnetopause',
    step: '03',
    title: 'Dayside Magnetopause',
    shortTag: 'Magnetic Reconnection',
    distanceLabel: '~65,000 km altitude',
    icon: Compass,
    explanations: {
      beginner:
        'Earth’s magnetic shield deflects most solar wind. When the solar wind’s magnetic field points south (negative Bz), it briefly opens the shield and lets energy flow inside.',
      intermediate:
        'Anti-parallel southward IMF Bz reconnects with Earth’s northward dayside magnetic field, driving magnetospheric convection and feeding ring current & substorm activity.',
      advanced:
        'Dungey-cycle dayside reconnection transfers solar-wind Poynting flux into the magnetotail; cross-polar-cap potential rises with southward IMF magnitude and solar-wind electric field (-v·Bz).',
    },
    curiosityQuestion: 'Why does southward (negative) Bz open Earth’s magnetopause more strongly than northward Bz?',
  },
  {
    id: 'aurora',
    step: '04',
    title: 'Polar Auroral Oval',
    shortTag: 'Kp & Atmospheric Glow',
    distanceLabel: '100–300 km thermosphere',
    icon: Sparkles,
    explanations: {
      beginner:
        'Guided along magnetic field lines toward the poles, energetic particles collide with oxygen and nitrogen gases high in the sky, creating green, cyan, and violet auroras.',
      intermediate:
        'Higher Planetary Kp values (G1–G5) indicate an expanding auroral oval that moves closer to mid-latitudes, though local cloud cover and daylight still determine sky visibility.',
      advanced:
        'Field-aligned Birkeland currents deposit accelerated electrons into the E/F-region thermosphere, exciting atomic oxygen (557.7 nm green, 630.0 nm red) and N₂⁺ violet bands.',
    },
    curiosityQuestion: 'With the current Planetary Kp index, how far toward mid-latitudes can the auroral oval expand?',
  },
  {
    id: 'tech',
    step: '05',
    title: 'Ionosphere & Ground Tech',
    shortTag: 'HF Radio, GNSS & Grid',
    distanceLabel: 'Surface to LEO/MEO',
    icon: Radio,
    explanations: {
      beginner:
        'Strong storms can disturb long-range airplane/ship radio, make GPS less precise, add drag on satellites, and ask power utilities to monitor high-latitude transformers—without harming people on the ground.',
      intermediate:
        'NOAA R-scales track sunlit HF D-layer absorption, S-scales track polar proton absorption & satellite single-event upsets, and G-scales track auroral electrojet geomagnetically induced currents.',
      advanced:
        'Ionospheric TEC gradients and scintillation degrade single-frequency GNSS positioning, thermospheric heating raises LEO drag, and dB/dt induces quasi-DC GICs in long high-latitude transmission corridors.',
    },
    curiosityQuestion: 'Which specific technologies (HF radio, GPS, satellites, power grids) are sensitive to today’s observed NOAA R, S, and G levels?',
  },
];

export const InteractiveSunEarthExplorer: React.FC<InteractiveSunEarthExplorerProps> = ({
  snapshot,
  audienceLevel,
  onAskCuriosity,
}) => {
  const [activeNode, setActiveNode] = useState<CouplingNodeId>('l1');
  const current = NODES.find((n) => n.id === activeNode) ?? NODES[1];
  const ActiveIcon = current.icon;

  const latestWind = snapshot?.latestSolarWind;
  const latestXray = snapshot?.latestGoesXray;
  const gScale = snapshot?.scales.g;
  const rScale = snapshot?.scales.r;
  const sScale = snapshot?.scales.s;

  const liveMetricBadge = (() => {
    if (!snapshot) return { label: 'Awaiting Telemetry', provenance: 'LOADING' };
    if (activeNode === 'sun') {
      return latestXray
        ? {
            label: `GOES X-Ray ${latestXray.flareClass} (${latestXray.fluxWm2.toExponential(2)} W/m²)`,
            provenance: latestXray.provenance,
          }
        : { label: 'GOES X-Ray Unavailable', provenance: 'UNAVAILABLE' };
    }
    if (activeNode === 'l1') {
      return latestWind
        ? {
            label: `${latestWind.speedKms} km/s · Bz ${latestWind.bzNt > 0 ? `+${latestWind.bzNt}` : latestWind.bzNt} nT`,
            provenance: latestWind.provenance,
          }
        : { label: 'L1 Wind Unavailable', provenance: 'UNAVAILABLE' };
    }
    if (activeNode === 'magnetopause') {
      if (!latestWind) return { label: 'Coupling Index Unavailable', provenance: 'UNAVAILABLE' };
      const couplingState =
        latestWind.bzNt <= -5
          ? 'Southward Bz (Enhanced Coupling)'
          : latestWind.bzNt < 0
            ? 'Mildly Southward Bz'
            : 'Northward / Quiet Bz';
      return {
        label: `${couplingState} · Bt ${latestWind.btNt} nT`,
        provenance: latestWind.provenance,
      };
    }
    if (activeNode === 'aurora') {
      return gScale
        ? {
            label: `${gScale.label} · ${snapshot.analytics.maxKp24h !== null ? `24h Peak Kp ${snapshot.analytics.maxKp24h}` : 'Kp tracking'}`,
            provenance: gScale.provenance,
          }
        : { label: 'Kp Unavailable', provenance: 'UNAVAILABLE' };
    }
    return {
      label: `R${rScale?.level ?? 0} · S${sScale?.level ?? 0} · G${gScale?.level ?? 0}`,
      provenance: rScale?.provenance ?? 'UNAVAILABLE',
    };
  })();

  return (
    <div className="rounded-[14px] border border-[#252F3D] bg-[#080F1D]/92 p-5 md:p-6 flex flex-col justify-between cd-glow-surface">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#252F3D]">
          <div className="flex items-center gap-2 font-cd-mono text-xs text-[#C8A96B]">
            <Globe className="w-4 h-4" />
            <h2 className="font-cd-mono text-xs text-[#C8A96B]">INTERACTIVE SUN–EARTH COUPLING CHAIN</h2>
          </div>
          <div className="flex items-center gap-3 font-cd-mono text-[11px]">
            <span className="text-[#C8A96B]">Our explanation</span>
            <span className="text-[#A3ADBB] capitalize">Depth: {audienceLevel}</span>
          </div>
        </div>

        {/* Interactive 5-Node Chain */}
        <div
          className="grid grid-cols-2 sm:grid-cols-5 gap-2 mt-4"
          role="tablist"
          aria-label="Sun-Earth coupling stages"
        >
          {NODES.map((node, idx) => {
            const Icon = node.icon;
            const isActive = node.id === activeNode;
            return (
              <button
                key={node.id}
                id={`coupling-tab-${node.id}`}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-controls={`coupling-panel-${node.id}`}
                tabIndex={isActive ? 0 : -1}
                onClick={() => setActiveNode(node.id)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowRight') {
                    e.preventDefault();
                    const next = NODES[(idx + 1) % NODES.length];
                    setActiveNode(next.id);
                    document.getElementById(`coupling-tab-${next.id}`)?.focus();
                  } else if (e.key === 'ArrowLeft') {
                    e.preventDefault();
                    const prev = NODES[(idx - 1 + NODES.length) % NODES.length];
                    setActiveNode(prev.id);
                    document.getElementById(`coupling-tab-${prev.id}`)?.focus();
                  }
                }}
                className={`text-left rounded-[10px] border p-3 transition-colors flex flex-col justify-between gap-2 ${
                  isActive
                    ? 'border-[#C8A96B] bg-[#101827] text-[#F4F3EF]'
                    : 'border-[#252F3D] bg-[#030509] text-[#A3ADBB] hover:text-[#F4F3EF] hover:border-[#AAB7C8]/50'
                }`}
              >
                <div className="flex items-center justify-between">
                  <Icon className={`w-4 h-4 ${isActive ? 'text-[#C8A96B]' : 'text-[#AAB7C8]'}`} />
                  <span className="font-cd-mono text-[10px] text-[#A3ADBB]">{node.step}</span>
                </div>
                <span className="text-xs font-semibold leading-snug">{node.title}</span>
              </button>
            );
          })}
        </div>

        {/* Selected Node Details & Live Metric */}
        <div
          id={`coupling-panel-${current.id}`}
          role="tabpanel"
          aria-labelledby={`coupling-tab-${current.id}`}
          className="mt-4 rounded-[12px] border border-[#252F3D] bg-[#030509] p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ActiveIcon className="w-4 h-4 text-[#C8A96B]" />
              <h3 className="text-sm font-semibold text-[#F4F3EF]">
                {current.title}
              </h3>
              <span className="font-cd-mono text-[11px] text-[#A3ADBB]">· {current.distanceLabel}</span>
            </div>
            <span className="font-cd-mono text-[11px] text-[#86EFAC]">
              {liveMetricBadge.provenance === 'UNAVAILABLE' ? 'Observed · Unavailable' : 'Observed'}
            </span>
          </div>

          <div className="flex items-center gap-2 rounded-[8px] border border-[#252F3D] bg-[#080F1D] px-3 py-2 font-cd-mono text-xs text-[#D9E0E8]">
            <Activity className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
            <span>Live Reading: {liveMetricBadge.label}</span>
          </div>

          <p className="text-xs md:text-sm text-[#D9E0E8]/90 leading-relaxed">
            {current.explanations[audienceLevel]}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-4 mt-4 border-t border-[#252F3D]">
        <span className="font-cd-mono text-[11px] text-[#929CAB]">
          Select any stage to trace solar energy from Sun to ground.
        </span>
        <button
          type="button"
          onClick={() => onAskCuriosity(current.curiosityQuestion)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#C8A96B] hover:underline whitespace-nowrap"
        >
          Explore in AI Briefing
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
