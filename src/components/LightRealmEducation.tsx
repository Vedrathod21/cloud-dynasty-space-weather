import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, CheckCircle2, Compass, Cpu, GraduationCap, RotateCcw, Sun } from 'lucide-react';
import { CLASSROOM_QUIZ, SPACE_WEATHER_GLOSSARY } from '../data/educationalContent';

interface LightRealmEducationProps {
  audienceLevel?: 'beginner' | 'intermediate' | 'advanced';
  onAudienceLevelChange?: (level: 'beginner' | 'intermediate' | 'advanced') => void;
}

const PROGRESS_STORAGE_KEY = 'cd_learner_progress_v1';

export const LightRealmEducation: React.FC<LightRealmEducationProps> = ({
  audienceLevel = 'beginner',
  onAudienceLevelChange,
}) => {
  const [glossaryLevel, setGlossaryLevel] = useState<'All' | 'Beginner' | 'Intermediate' | 'Advanced'>('All');
  const [highlightedTerm, setHighlightedTerm] = useState<string | null>(null);
  const [cmeSpeedKms, setCmeSpeedKms] = useState<number>(850);
  const [bzPolarity, setBzPolarity] = useState<'Southward (-12 nT)' | 'Neutral (0 nT)' | 'Northward (+8 nT)'>(
    'Southward (-12 nT)'
  );
  const [simR, setSimR] = useState<number>(2);
  const [simS, setSimS] = useState<number>(1);
  const [simKp, setSimKp] = useState<number>(6);
  const simG = simKp >= 9 ? 5 : simKp >= 8 ? 4 : simKp >= 7 ? 3 : simKp >= 6 ? 2 : simKp >= 5 ? 1 : 0;
  const simOvalLat = (66.5 - 2.4 * simKp).toFixed(1);

  // Team 13 Combinational / Sequential FSM & TMR Majority Voter Simulator state
  const [gateInputs, setGateInputs] = useState({
    rGe1: true,
    sGe1: false,
    gGe2: false,
    bzSouth: true,
    telemetryObserved: true,
  });
  const [tmrBits, setTmrBits] = useState<[0 | 1, 0 | 1, 0 | 1]>([1, 1, 0]);

  const yHold = !gateInputs.telemetryObserved;
  const yHf = gateInputs.rGe1 && gateInputs.telemetryObserved;
  const ySep = gateInputs.sGe1 && gateInputs.telemetryObserved;
  const yGic = (gateInputs.gGe2 || gateInputs.bzSouth) && gateInputs.telemetryObserved;
  const ySafe = gateInputs.rGe1 && gateInputs.sGe1 && gateInputs.bzSouth && gateInputs.telemetryObserved;
  const fsmRegister = yHold
    ? "3'b100 · S4_TELEMETRY_HOLD"
    : ySafe
      ? "3'b011 · S3_SEVERE_SAFEGUARD"
      : yGic
        ? "3'b010 · S2_STORM_ACTIVE"
        : yHf || ySep
          ? "3'b001 · S1_SOLAR_ELEVATED"
          : "3'b000 · S0_NOMINAL_WATCH";

  const [tmrA, tmrB, tmrC] = tmrBits;
  const tmrVoted = ((tmrA & tmrB) | (tmrB & tmrC) | (tmrA & tmrC)) as 0 | 1;
  const tmrFault = !(tmrA === tmrB && tmrB === tmrC);

  // Persistent Quiz & Adaptive Mastery State
  const [answers, setAnswers] = useState<Record<string, number>>(() => {
    try {
      const raw = typeof window !== 'undefined' ? window.localStorage.getItem(PROGRESS_STORAGE_KEY) : null;
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed as Record<string, number>;
      }
    } catch {
      // ignore storage errors
    }
    return {};
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(answers));
    } catch {
      // ignore storage errors
    }
  }, [answers]);

  // Approximate Sun-Earth ballistic transit time (1 AU ≈ 149,597,870 km)
  const transitHours = Math.round(149597870 / (cmeSpeedKms * 3600));
  const couplingNote =
    bzPolarity === 'Southward (-12 nT)'
      ? 'Southward IMF opposes Earth’s northward magnetopause field, enabling efficient magnetic reconnection and auroral oval expansion.'
      : bzPolarity === 'Neutral (0 nT)'
        ? 'Weak vertical magnetic component; plasma pressure compresses the dayside magnetopause with modest substorm activity.'
        : 'Northward IMF aligns parallel to Earth’s dayside magnetic field, reducing reconnection efficiency despite plasma arrival.';

  const filteredGlossary = SPACE_WEATHER_GLOSSARY.filter(
    (entry) => glossaryLevel === 'All' || entry.level === glossaryLevel
  );

  const answeredCount = Object.keys(answers).length;
  const correctCount = CLASSROOM_QUIZ.filter((q) => answers[q.id] === q.correctIndex).length;
  const masteryPct = Math.round((correctCount / CLASSROOM_QUIZ.length) * 100);

  const adaptiveAdvice = useMemo(() => {
    const incorrectOrUnanswered = CLASSROOM_QUIZ.filter((q) => answers[q.id] !== q.correctIndex);
    const nextQuestion = incorrectOrUnanswered[0] ?? null;

    let recommendedDepth: 'beginner' | 'intermediate' | 'advanced' = 'beginner';
    if (correctCount >= 5) recommendedDepth = 'advanced';
    else if (correctCount >= 3) recommendedDepth = 'intermediate';

    const recommendedGlossaryFilter: 'Beginner' | 'Intermediate' | 'Advanced' =
      nextQuestion?.difficulty ??
      (recommendedDepth === 'advanced'
        ? 'Advanced'
        : recommendedDepth === 'intermediate'
          ? 'Intermediate'
          : 'Beginner');

    return {
      recommendedDepth,
      recommendedGlossaryFilter,
      nextConcept: nextQuestion ? nextQuestion.concept : 'All Core Concepts Mastered',
      nextTerm: nextQuestion ? nextQuestion.glossaryTerm : 'Geomagnetically Induced Currents',
    };
  }, [answers, correctCount]);

  return (
    <section
      id="light-realm"
      aria-labelledby="light-realm-heading"
      className="bg-[#F4F3EF] text-[#080F1D] py-20 border-y border-[#D9E0E8]"
    >
      <div className="max-w-[1440px] mx-auto px-6 md:px-10">
        {/* Signature Light Realm Header */}
        <div className="max-w-3xl mb-10">
          <p className="font-cd-mono text-xs tracking-[0.2em] text-[#315D91] font-semibold mb-3">
            05 · THE VISION · A DIFFERENT DIMENSION
          </p>
          <h2
            id="light-realm-heading"
            className="font-cd-heading text-4xl md:text-5xl font-semibold text-[#030509] leading-[1.1] cd-headline-balance"
          >
            Not everything extraordinary lives in darkness. Some things are born in light.
          </h2>
          <p className="text-base text-[#252F3D] mt-4 leading-relaxed">
            A dedicated Light Realm studio designed for students, educators, and astronomy communities—translating heliophysics into intuitive clarity without losing scientific precision.
          </p>
        </div>

        {/* Adaptive Learner Mastery & Next-Step Advisor */}
        <div className="rounded-[14px] border border-[#CBD5E1] bg-white p-6 md:p-7 mb-10">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-[#315D91] font-cd-mono text-xs font-semibold">
                <GraduationCap className="w-4 h-4" />
                <span>ADAPTIVE LEARNER TRACKER · LOCAL PROGRESS</span>
                <span aria-hidden="true">·</span>
                <span className="text-[#1E40AF]">Our explanation</span>
              </div>
              <h3 className="font-cd-heading text-2xl font-semibold text-[#030509]">
                Mastery: {correctCount} / {CLASSROOM_QUIZ.length} Concepts ({masteryPct}%)
              </h3>
              <p className="text-xs md:text-sm text-[#475569] max-w-2xl">
                {answeredCount === 0
                  ? 'Answer the knowledge checks below to track mastered concepts and unlock tailored explanation depth recommendations.'
                  : correctCount === CLASSROOM_QUIZ.length
                    ? 'Every concept verified. Switch the Scientific Briefing engine to Advanced depth to explore physical coupling equations and grid dB/dt mechanics.'
                    : `Recommended next focus: "${adaptiveAdvice.nextConcept}" — review "${adaptiveAdvice.nextTerm}" in the glossary below.`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setGlossaryLevel(adaptiveAdvice.recommendedGlossaryFilter);
                  setHighlightedTerm(adaptiveAdvice.nextTerm);
                  const el = document.getElementById('glossary-panel');
                  const reduce =
                    typeof window !== 'undefined' &&
                    typeof window.matchMedia === 'function' &&
                    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                  if (el) el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' });
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-[9px] border border-[#315D91] bg-[#F0F5FA] text-[#080F1D] hover:bg-[#E2ECF7] transition-colors whitespace-nowrap"
              >
                <Compass className="w-3.5 h-3.5 text-[#315D91]" />
                Jump to Next Concept
              </button>

              {onAudienceLevelChange && (
                <button
                  type="button"
                  onClick={() => onAudienceLevelChange(adaptiveAdvice.recommendedDepth)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-[9px] bg-[#080F1D] text-[#F4F3EF] hover:bg-[#101827] transition-colors whitespace-nowrap"
                >
                  Sync Briefing Depth:{' '}
                  <span className="capitalize text-[#C8A96B]">
                    {adaptiveAdvice.recommendedDepth}
                  </span>
                  {audienceLevel === adaptiveAdvice.recommendedDepth ? ' (Active)' : ''}
                </button>
              )}
            </div>
          </div>

          <div className="mt-4 h-2 w-full rounded-full bg-[#E2E8F0] overflow-hidden">
            <div
              className="h-full bg-[#315D91] transition-[width] duration-300"
              style={{ width: `${masteryPct}%` }}
            />
          </div>
        </div>

        {/* Interactive Sun-Earth Transit Classroom Simulator */}
        <div className="rounded-[14px] border border-[#CBD5E1] bg-white p-6 md:p-8 mb-12">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 pb-6 border-b border-[#E2E8F0]">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-[#315D91] font-cd-mono text-xs font-semibold mb-1">
                <Sun className="w-4 h-4" />
                <span>CLASSROOM INTERACTIVE · BALLISTIC TRANSIT MODEL</span>
                <span aria-hidden="true">·</span>
                <span className="text-[#1E40AF]">Our explanation</span>
              </div>
              <h3 className="font-cd-heading text-2xl font-semibold text-[#030509]">
                Explore How Solar Speed &amp; Magnetic Orientation Shape Arrival
              </h3>
            </div>
            <p className="text-xs text-[#475569] max-w-sm">
              Educational physics demonstration (1 AU ÷ radial speed). Real CME arrival forecasts depend on drag models such as WSA-Enlil.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-6 items-center">
            <div className="lg:col-span-6 space-y-6">
              <div>
                <div className="flex justify-between text-sm font-medium text-[#080F1D] mb-2">
                  <label htmlFor="cme-speed-slider">CME Ejection Speed</label>
                  <span className="font-cd-mono font-semibold text-[#315D91]">{cmeSpeedKms} km/s</span>
                </div>
                <input
                  id="cme-speed-slider"
                  type="range"
                  min={350}
                  max={2200}
                  step={50}
                  value={cmeSpeedKms}
                  onChange={(e) => setCmeSpeedKms(Number(e.target.value))}
                  className="w-full accent-[#315D91] cursor-pointer"
                />
                <div className="flex justify-between font-cd-mono text-[11px] text-[#475569] mt-1">
                  <span>350 km/s (Slow)</span>
                  <span>1,000 km/s (Fast)</span>
                  <span>2,200 km/s (Extreme)</span>
                </div>
              </div>

              <div>
                <p className="text-sm font-medium text-[#080F1D] mb-2">Embedded Interplanetary Magnetic Field (Bz)</p>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Embedded interplanetary magnetic field orientation">
                  {(['Southward (-12 nT)', 'Neutral (0 nT)', 'Northward (+8 nT)'] as const).map((option) => (
                    <button
                      key={option}
                      type="button"
                      aria-pressed={bzPolarity === option}
                      onClick={() => setBzPolarity(option)}
                      className={`px-3.5 py-2 text-xs font-medium rounded-[8px] border transition-colors whitespace-nowrap ${
                        bzPolarity === option
                          ? 'bg-[#080F1D] text-[#F4F3EF] border-[#080F1D]'
                          : 'bg-[#F8FAFC] text-[#334155] border-[#CBD5E1] hover:border-[#315D91]'
                      }`}
                    >
                      {option}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="lg:col-span-6 rounded-[12px] bg-[#F8FAFC] border border-[#E2E8F0] p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="font-cd-mono text-[11px] text-[#475569]">FLARE PHOTON TRANSIT</p>
                  <p className="font-cd-mono text-2xl font-semibold text-[#030509] mt-1">~8.3 min</p>
                </div>
                <div>
                  <p className="font-cd-mono text-[11px] text-[#475569]">EST. BALLISTIC CME TRANSIT</p>
                  <p className="font-cd-mono text-2xl font-semibold text-[#315D91] mt-1">~{transitHours} hrs</p>
                </div>
              </div>
              <div className="pt-3 border-t border-[#E2E8F0]">
                <p className="font-cd-mono text-[11px] text-[#475569] mb-1">MAGNETOSPHERE COUPLING PRINCIPLE</p>
                <p className="text-sm text-[#1E293B] leading-relaxed">{couplingNote}</p>
              </div>
            </div>
          </div>

          {/* Interactive What-If Storm Sandbox (Strictly Labeled SIMULATED) */}
          <div className="mt-8 pt-6 border-t border-[#E2E8F0]">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-5">
              <div>
                <p className="font-cd-mono text-[11px] text-[#1E40AF] font-semibold">
                  OUR EXPLANATION · SIMULATED EDUCATIONAL SANDBOX (NOT LIVE TELEMETRY)
                </p>
                <h4 className="font-cd-heading text-xl font-semibold text-[#030509]">
                  What-If NOAA Scale &amp; Technology Advisory Simulator
                </h4>
              </div>
              <div className="flex flex-wrap gap-2">
                {([
                  { label: 'Quiet Sun', r: 0, s: 0, kp: 2 },
                  { label: 'M5 Flare (R2)', r: 2, s: 0, kp: 3 },
                  { label: 'Strong G3 Storm', r: 2, s: 1, kp: 7 },
                  { label: 'Extreme G5 Benchmark', r: 4, s: 3, kp: 9 },
                ] as const).map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setSimR(preset.r);
                      setSimS(preset.s);
                      setSimKp(preset.kp);
                    }}
                    className={`px-3 py-1.5 text-xs font-medium rounded-[8px] border transition-colors ${
                      simR === preset.r && simS === preset.s && simKp === preset.kp
                        ? 'bg-[#080F1D] text-[#F4F3EF] border-[#080F1D]'
                        : 'bg-[#F8FAFC] text-[#334155] border-[#CBD5E1] hover:border-[#315D91]'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-4 rounded-[12px] bg-[#F8FAFC] border border-[#E2E8F0] p-4">
                <div>
                  <div className="flex justify-between text-xs font-medium text-[#080F1D] mb-1">
                    <label htmlFor="sim-r">Simulated R-Scale (Flare)</label>
                    <span className="font-cd-mono text-[#315D91]">R{simR}</span>
                  </div>
                  <input
                    id="sim-r"
                    type="range"
                    min={0}
                    max={5}
                    step={1}
                    value={simR}
                    onChange={(e) => setSimR(Number(e.target.value))}
                    className="w-full accent-[#315D91] cursor-pointer"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-xs font-medium text-[#080F1D] mb-1">
                    <label htmlFor="sim-s">Simulated S-Scale (Protons)</label>
                    <span className="font-cd-mono text-[#315D91]">S{simS}</span>
                  </div>
                  <input
                    id="sim-s"
                    type="range"
                    min={0}
                    max={5}
                    step={1}
                    value={simS}
                    onChange={(e) => setSimS(Number(e.target.value))}
                    className="w-full accent-[#315D91] cursor-pointer"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-xs font-medium text-[#080F1D] mb-1">
                    <label htmlFor="sim-kp">Simulated Planetary Kp</label>
                    <span className="font-cd-mono text-[#315D91]">
                      Kp {simKp} (G{simG})
                    </span>
                  </div>
                  <input
                    id="sim-kp"
                    type="range"
                    min={0}
                    max={9}
                    step={1}
                    value={simKp}
                    onChange={(e) => setSimKp(Number(e.target.value))}
                    className="w-full accent-[#315D91] cursor-pointer"
                  />
                </div>
              </div>

              <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                  <p className="font-cd-mono text-[11px] text-[#475569]">SIMULATED AURORAL REACH</p>
                  <p className="font-cd-mono text-lg font-semibold text-[#030509] mt-1">
                    ~{simOvalLat}° Geomag Lat
                  </p>
                  <p className="text-xs text-[#475569] mt-1">
                    {simKp >= 7
                      ? 'Oval expands deeply into mid-latitudes when dark & cloud-free.'
                      : simKp >= 5
                        ? 'Visible across northern tier & sub-polar dark skies.'
                        : 'Confined mainly near polar auroral ovals.'}
                  </p>
                </div>
                <div className="rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                  <p className="font-cd-mono text-[11px] text-[#475569]">SIMULATED HF RADIO &amp; AVIATION</p>
                  <p className="text-xs text-[#1E293B] mt-1.5 leading-relaxed">
                    {simR >= 3
                      ? 'Wide sunlit-side HF radio blackout possible for ~1h; polar HF degraded if S-scale ≥ 1.'
                      : simR >= 1 || simS >= 1
                        ? 'Minor sunlit D-layer or polar-cap HF signal absorption possible.'
                        : 'Nominal HF propagation expected across sunlit and polar corridors.'}
                  </p>
                </div>
                <div className="rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                  <p className="font-cd-mono text-[11px] text-[#475569]">SIMULATED SATELLITE &amp; GNSS</p>
                  <p className="text-xs text-[#1E293B] mt-1.5 leading-relaxed">
                    {simS >= 3 || simG >= 3
                      ? 'Elevated LEO drag, spacecraft surface charging, and single-frequency GNSS scintillation possible.'
                      : simS >= 1 || simG >= 1
                        ? 'Minor attitude/drag adjustments and mild high-latitude GNSS noise possible.'
                        : 'Nominal orbital environment and standard GNSS ionospheric error.'}
                  </p>
                </div>
                <div className="rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                  <p className="font-cd-mono text-[11px] text-[#475569]">SIMULATED POWER &amp; GROUND SAFETY</p>
                  <p className="text-xs text-[#1E293B] mt-1.5 leading-relaxed">
                    {simG >= 4
                      ? 'High-latitude utilities actively manage GICs & voltage control; people on the ground remain shielded.'
                      : simG >= 2
                        ? 'High-latitude transformer voltage alarms possible; no guaranteed local city outages.'
                        : 'Quiet geomagnetic conditions; surface infrastructure and public health unaffected.'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Spacecraft Avionics Digital Logic & TMR Majority Voter Simulator */}
        <div className="rounded-[14px] border border-[#CBD5E1] bg-white p-6 md:p-8 mb-12">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-[#E2E8F0]">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-[#315D91] font-cd-mono text-xs font-semibold mb-1">
                <Cpu className="w-4 h-4" />
                <span>SPACECRAFT AVIONICS · DIGITAL LOGIC, FSM &amp; TMR GATE LAB</span>
                <span aria-hidden="true">·</span>
                <span className="text-[#1E40AF]">Our explanation</span>
              </div>
              <h3 className="font-cd-heading text-2xl font-semibold text-[#030509]">
                Formal Boolean Alert Gates &amp; Triple Modular Redundancy Voter
              </h3>
            </div>
            <p className="font-cd-mono text-xs text-[#315D91]">
              RTL State Register: {fsmRegister}
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-6">
            <div className="lg:col-span-7 space-y-4">
              <p className="text-xs font-semibold text-[#080F1D]">
                Combinational Sensor Inputs (matching <code className="font-cd-mono">space_weather_alert_fsm.v</code>)
              </p>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Combinational sensor inputs">
                {([
                  { key: 'rGe1', label: 'R1+ Flare (r_ge_1)' },
                  { key: 'sGe1', label: 'S1+ Proton (s_ge_1)' },
                  { key: 'gGe2', label: 'G2+ Kp>=6 (g_ge_2)' },
                  { key: 'bzSouth', label: 'Southward Bz<=-5 (bz_south)' },
                  { key: 'telemetryObserved', label: 'Telemetry Observed (obs)' },
                ] as const).map((item) => {
                  const active = gateInputs[item.key];
                  return (
                    <button
                      key={item.key}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        setGateInputs((prev) => ({ ...prev, [item.key]: !prev[item.key] }))
                      }
                      className={`px-3 py-2 text-xs font-cd-mono rounded-[8px] border transition-colors ${
                        active
                          ? 'bg-[#080F1D] text-[#F4F3EF] border-[#080F1D]'
                          : 'bg-[#F8FAFC] text-[#475569] border-[#CBD5E1] hover:border-[#315D91]'
                      }`}
                    >
                      {item.label}: {active ? '1' : '0'}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-2">
                {[
                  { name: 'Y_HF', eq: 'R1·OBS', val: yHf },
                  { name: 'Y_SEP', eq: 'S1·OBS', val: ySep },
                  { name: 'Y_GIC', eq: '(G2+BZS)·OBS', val: yGic },
                  { name: 'Y_SAFE', eq: '(R1·S1·BZS)·OBS', val: ySafe },
                  { name: 'Y_HOLD', eq: '~OBS', val: yHold },
                ].map((g) => (
                  <div
                    key={g.name}
                    className={`rounded-[10px] border p-3 ${
                      g.val ? 'border-[#315D91] bg-[#F0F5FA]' : 'border-[#E2E8F0] bg-[#F8FAFC]'
                    }`}
                  >
                    <p className="font-cd-mono text-xs font-semibold text-[#030509]">{g.name}</p>
                    <p className="font-cd-mono text-[10px] text-[#475569]">{g.eq}</p>
                    <p className={`font-cd-mono text-sm font-semibold mt-1 ${g.val ? 'text-[#315D91]' : 'text-[#475569]'}`}>
                      {g.val ? 'HIGH (1)' : 'LOW (0)'}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 rounded-[12px] bg-[#F8FAFC] border border-[#E2E8F0] p-5 space-y-4">
              <div>
                <p className="font-cd-mono text-[11px] text-[#475569]">SPACECRAFT SEU PROTECTION · TMR MAJORITY GATE</p>
                <p className="text-xs text-[#334155] mt-1">
                  Toggle bit flips across redundant FPGA latches (<code className="font-cd-mono">Y = A·B + B·C + A·C</code>):
                </p>
              </div>
              <div className="flex gap-2">
                {(['Channel A', 'Channel B', 'Channel C'] as const).map((label, idx) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() =>
                      setTmrBits((prev) => {
                        const next = [...prev] as [0 | 1, 0 | 1, 0 | 1];
                        next[idx] = next[idx] === 1 ? 0 : 1;
                        return next;
                      })
                    }
                    className={`flex-1 py-2 px-3 rounded-[8px] font-cd-mono text-xs border transition-colors ${
                      tmrBits[idx] === 1
                        ? 'bg-[#080F1D] text-[#F4F3EF] border-[#080F1D]'
                        : 'bg-white text-[#334155] border-[#CBD5E1]'
                    }`}
                  >
                    {label}: {tmrBits[idx]}
                  </button>
                ))}
              </div>
              <div className="pt-3 border-t border-[#E2E8F0] flex items-center justify-between text-xs">
                <span className="font-cd-mono text-[#030509]">
                  Voted Output Y: <strong className="text-[#315D91]">{tmrVoted}</strong>
                </span>
                <span className="font-cd-mono text-[#475569]">
                  {tmrFault ? 'SEU Discrepancy Masked' : 'All 3 Latches Agree'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Two-column Glossary + Interactive Quiz */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Glossary */}
          <div id="glossary-panel" className="lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
              <div className="flex items-center gap-2.5">
                <BookOpen className="w-4 h-4 text-[#315D91]" />
                <h3 className="font-cd-heading text-2xl font-semibold text-[#030509]">
                  Verified Space Weather Glossary
                </h3>
                <span className="font-cd-mono text-[11px] text-[#1E40AF]">Our explanation</span>
              </div>
              <div
                className="flex items-center gap-1 p-1 rounded-[9px] bg-[#E2E8F0]/70"
                role="tablist"
                aria-label="Filter glossary by difficulty level"
              >
                {(['All', 'Beginner', 'Intermediate', 'Advanced'] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    role="tab"
                    aria-selected={glossaryLevel === lvl}
                    onClick={() => {
                      setGlossaryLevel(lvl);
                      setHighlightedTerm(null);
                    }}
                    className={`px-3 py-1 text-xs font-medium rounded-[6px] whitespace-nowrap transition-colors ${
                      glossaryLevel === lvl
                        ? 'bg-white text-[#030509] shadow-xs'
                        : 'text-[#475569] hover:text-[#030509]'
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-[#CBD5E1] rounded-[14px] border border-[#CBD5E1] bg-white overflow-hidden">
              {filteredGlossary.map((entry) => {
                const isHighlighted = highlightedTerm === entry.term;
                return (
                  <div
                    key={entry.term}
                    className={`p-5 transition-colors ${isHighlighted ? 'bg-[#F0F5FA]' : 'bg-white'}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                      <h4 className="text-base font-semibold text-[#030509]">
                        {entry.term}
                        {isHighlighted && (
                          <span className="ml-2 font-cd-mono text-[11px] font-medium text-[#315D91]">
                            · Recommended Next
                          </span>
                        )}
                      </h4>
                      <span className="font-cd-mono text-xs text-[#315D91]">
                        {entry.symbol} · {entry.level}
                      </span>
                    </div>
                    <p className="text-sm text-[#334155] leading-relaxed">{entry.definition}</p>
                    <p className="text-xs text-[#475569] mt-2 leading-relaxed">
                      <strong className="text-[#080F1D]">Earth Interaction:</strong> {entry.earthInteraction}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Classroom Quiz */}
          <div className="lg:col-span-5">
            <div className="flex items-center justify-between gap-4 mb-5">
              <div className="flex items-center gap-2.5">
                <h3 className="font-cd-heading text-2xl font-semibold text-[#030509]">Classroom Knowledge Check</h3>
                <span className="font-cd-mono text-[11px] text-[#1E40AF]">Our explanation</span>
              </div>
              {answeredCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setAnswers({});
                    setHighlightedTerm(null);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#315D91] hover:underline"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset ({correctCount}/{CLASSROOM_QUIZ.length})
                </button>
              )}
            </div>

            <div className="space-y-4">
              {CLASSROOM_QUIZ.map((q, qIdx) => {
                const chosen = answers[q.id];
                const isAnswered = chosen !== undefined;
                const isCorrect = chosen === q.correctIndex;

                return (
                  <div key={q.id} className="rounded-[14px] border border-[#CBD5E1] bg-white p-5">
                    <div className="flex items-center justify-between gap-2 font-cd-mono text-[11px] text-[#475569] mb-1">
                      <span>QUESTION 0{qIdx + 1} · {q.concept.toUpperCase()}</span>
                      <span className="text-[#315D91]">{q.difficulty}</span>
                    </div>
                    <p className="text-sm font-semibold text-[#030509] mb-3 leading-snug">{q.question}</p>
                    <div className="space-y-2">
                      {q.options.map((opt, optIdx) => {
                        const selected = chosen === optIdx;
                        const rightOpt = optIdx === q.correctIndex;
                        let cls = 'border-[#CBD5E1] bg-[#F8FAFC] text-[#1E293B] hover:border-[#315D91]';
                        if (isAnswered) {
                          if (rightOpt) {
                            cls = 'border-emerald-600 bg-emerald-50 text-emerald-950 font-medium';
                          } else if (selected) {
                            cls = 'border-rose-500 bg-rose-50 text-rose-950';
                          } else {
                            cls = 'border-[#E2E8F0] bg-white text-[#475569]';
                          }
                        }
                        return (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: optIdx }))}
                            className={`w-full text-left px-3.5 py-2 text-xs rounded-[8px] border transition-colors ${cls}`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>

                    {isAnswered && (
                      <div className="mt-3 pt-3 border-t border-[#E2E8F0] text-xs text-[#334155] flex items-start gap-2">
                        <CheckCircle2
                          className={`w-4 h-4 shrink-0 mt-0.5 ${isCorrect ? 'text-emerald-700' : 'text-[#315D91]'}`}
                        />
                        <span>{q.explanation}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
