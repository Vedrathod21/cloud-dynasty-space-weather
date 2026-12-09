import React, { useMemo, useState } from 'react';
import { Radio, Satellite, ShieldCheck, Compass, Zap, Send, Sparkles, Scale } from 'lucide-react';
import type { AiProviderPreference, ExplanationResponse, SolarEvent, SpaceWeatherSnapshot } from '../types/spaceWeather';

interface AiExplainerPanelProps {
  selectedEvent: SolarEvent | null;
  snapshot?: SpaceWeatherSnapshot | null;
  audienceLevel?: 'beginner' | 'intermediate' | 'advanced';
  onAudienceLevelChange?: (level: 'beginner' | 'intermediate' | 'advanced') => void;
  providerPreference?: AiProviderPreference;
  onProviderPreferenceChange?: (pref: AiProviderPreference) => void;
  explanation: ExplanationResponse | null;
  isLoading: boolean;
  error: string | null;
  onGenerateExplanation: (params: {
    eventId?: string;
    question?: string;
    audienceLevel: 'beginner' | 'intermediate' | 'advanced';
    providerPreference?: AiProviderPreference;
  }) => void;
}

export const AiExplainerPanel: React.FC<AiExplainerPanelProps> = ({
  selectedEvent,
  snapshot,
  audienceLevel: controlledAudienceLevel,
  onAudienceLevelChange,
  providerPreference: controlledProviderPref,
  onProviderPreferenceChange,
  explanation,
  isLoading,
  error,
  onGenerateExplanation,
}) => {
  const [localAudienceLevel, setLocalAudienceLevel] = useState<'beginner' | 'intermediate' | 'advanced'>('beginner');
  const [localProviderPref, setLocalProviderPref] = useState<AiProviderPreference>('auto');
  const audienceLevel = controlledAudienceLevel ?? localAudienceLevel;
  const providerPreference = controlledProviderPref ?? localProviderPref;

  const setAudienceLevel = (lvl: 'beginner' | 'intermediate' | 'advanced') => {
    setLocalAudienceLevel(lvl);
    onAudienceLevelChange?.(lvl);
  };
  const setProviderPref = (pref: AiProviderPreference) => {
    setLocalProviderPref(pref);
    onProviderPreferenceChange?.(pref);
  };
  const [question, setQuestion] = useState('');

  const curiosityPrompts = useMemo(() => {
    const wind = snapshot?.latestSolarWind;
    const xray = snapshot?.latestGoesXray;
    const gScale = snapshot?.scales.g;

    return [
      {
        label: wind
          ? `Explain ${wind.speedKms} km/s wind & Bz ${wind.bzNt > 0 ? `+${wind.bzNt}` : wind.bzNt} nT`
          : 'How L1 solar wind Bz drives storms',
        prompt: wind
          ? `Right now L1 solar wind is ${wind.speedKms} km/s with IMF Bz ${wind.bzNt} nT. What does that mean for magnetosphere coupling without exaggerating risk?`
          : 'How do L1 solar wind speed and IMF Bz orientation determine geomagnetic storm coupling?',
      },
      {
        label: xray
          ? `Why GOES ${xray.flareClass} matters for HF radio`
          : 'How solar flares affect sunlit HF radio',
        prompt: xray
          ? `GOES X-ray flux currently reads ${xray.flareClass} (${xray.fluxWm2.toExponential(2)} W/m²). Which radio bands or latitudes notice changes, and why is surface life unaffected?`
          : 'How does solar X-ray flux disturb sunlit HF radio while leaving surface life protected?',
      },
      {
        label: gScale ? `Aurora reach at ${gScale.label}` : 'What Kp means for auroras & GPS',
        prompt: gScale
          ? `With NOAA ${gScale.label} right now, what happens to the auroral oval, GPS accuracy, and high-latitude power monitoring—and what stays strictly uncertain?`
          : 'How do NOAA G-scale levels relate to aurora latitude, GPS accuracy, and power grid monitoring?',
      },
    ];
  }, [snapshot]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onGenerateExplanation({
      eventId: selectedEvent?.id,
      question: question.trim() || undefined,
      audienceLevel,
      providerPreference,
    });
  };

  const handleCuriosityClick = (prompt: string) => {
    setQuestion(prompt);
    onGenerateExplanation({
      eventId: selectedEvent?.id,
      question: prompt,
      audienceLevel,
      providerPreference,
    });
  };

  const impactCards = explanation
    ? [
        { key: 'hfRadio', title: 'HF Radio Communication', icon: Radio, data: explanation.technologyImpacts.hfRadio },
        { key: 'gpsGnss', title: 'GPS / GNSS Navigation', icon: Compass, data: explanation.technologyImpacts.gpsGnss },
        { key: 'satelliteOps', title: 'Satellite Operations', icon: Satellite, data: explanation.technologyImpacts.satelliteOps },
        { key: 'powerGrid', title: 'Electrical Power Infrastructure', icon: Zap, data: explanation.technologyImpacts.powerGrid },
      ]
    : [];

  return (
    <section id="briefing" aria-labelledby="briefing-heading" className="py-16 border-t border-[#252F3D]">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-8">
        <div>
          <p className="font-cd-mono text-xs tracking-[0.18em] text-[#C8A96B] mb-2">
            04 · THE CREATION · INTELLIGENT EXPLANATION ENGINE
          </p>
          <h2 id="briefing-heading" className="font-cd-heading text-3xl md:text-4xl font-semibold text-[#F4F3EF] cd-headline-balance">
            Responsible Scientific &amp; Impact Briefing
          </h2>
        </div>

        {/* Provider Cascade & Audience Level Switches */}
        <div className="flex flex-wrap items-center gap-3 self-start">
          <div
            role="group"
            aria-label="AI explanation engine preference"
            className="flex items-center gap-1 p-1 rounded-[10px] bg-[#080F1D] border border-[#252F3D]"
          >
            {([
              { id: 'auto', label: 'Auto Switch' },
              { id: 'gemini', label: 'Gemini Free' },
              { id: 'openai-free', label: 'OpenAI Free' },
            ] as const).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={providerPreference === opt.id}
                onClick={() => {
                  setProviderPref(opt.id);
                  onGenerateExplanation({
                    eventId: selectedEvent?.id,
                    question: question.trim() || undefined,
                    audienceLevel,
                    providerPreference: opt.id,
                  });
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-[7px] whitespace-nowrap shrink-0 transition-colors ${
                  providerPreference === opt.id
                    ? 'bg-[#101827] text-[#C8A96B] border border-[#C8A96B]/50'
                    : 'text-[#A3ADBB] hover:text-[#F4F3EF]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div
            role="group"
            aria-label="Scientific explanation depth"
            className="flex items-center gap-1 p-1 rounded-[10px] bg-[#080F1D] border border-[#252F3D]"
          >
            {(['beginner', 'intermediate', 'advanced'] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
                aria-pressed={audienceLevel === lvl}
                onClick={() => {
                  setAudienceLevel(lvl);
                  onGenerateExplanation({
                    eventId: selectedEvent?.id,
                    question: question.trim() || undefined,
                    audienceLevel: lvl,
                    providerPreference,
                  });
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-[7px] capitalize whitespace-nowrap shrink-0 transition-colors ${
                  audienceLevel === lvl
                    ? 'bg-[#101827] text-[#F4F3EF] border border-[#C8A96B]/50'
                    : 'text-[#A3ADBB] hover:text-[#F4F3EF]'
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Prompt Bar + Live Curiosity Chips */}
      <div className="rounded-[14px] border border-[#252F3D] bg-[#080F1D] p-5 mb-6 space-y-3 cd-glow-surface">
        <form
          onSubmit={handleSubmit}
          className="flex flex-col md:flex-row gap-3 items-stretch md:items-center"
        >
          <div className="flex-1 min-w-0">
            <label htmlFor="science-question" className="sr-only">
              Ask a scientific question about the selected space weather event
            </label>
            <input
              id="science-question"
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              maxLength={400}
              placeholder={
                selectedEvent
                  ? `Ask about "${selectedEvent.title}" or solar-terrestrial effects...`
                  : 'Ask how solar flares, CMEs, or Kp storms interact with Earth technology...'
              }
              className="w-full px-4 py-2.5 text-sm rounded-[10px] bg-[#030509] border border-[#252F3D] text-[#F4F3EF] placeholder:text-[#A3ADBB] focus:border-[#C8A96B]"
            />
          </div>
          <button
            type="submit"
            disabled={isLoading}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-[10px] cd-btn-metallic text-[#F4F3EF] whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5 text-[#C8A96B]" />
            {isLoading ? 'Generating Briefing...' : 'Generate Grounded Briefing'}
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="inline-flex items-center gap-1 font-cd-mono text-[11px] text-[#C8A96B] mr-1">
            <Sparkles className="w-3 h-3" /> Live Curiosity Prompts:
          </span>
          {curiosityPrompts.map((item) => (
            <button
              key={item.label}
              type="button"
              disabled={isLoading}
              onClick={() => handleCuriosityClick(item.prompt)}
              className="px-3 py-1 text-xs rounded-[8px] border border-[#252F3D] bg-[#030509] text-[#D9E0E8] hover:border-[#C8A96B]/70 hover:text-[#F4F3EF] transition-colors disabled:opacity-50"
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-[12px] border border-rose-500/40 bg-rose-950/30 p-4 text-sm text-rose-200 mb-6">
          {error}
        </div>
      )}

      {isLoading ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6" aria-busy="true">
          <div className="lg:col-span-7 h-72 rounded-[14px] bg-[#080F1D] border border-[#252F3D] animate-pulse" />
          <div className="lg:col-span-5 h-72 rounded-[14px] bg-[#080F1D] border border-[#252F3D] animate-pulse" />
        </div>
      ) : explanation ? (
        <div className="space-y-6">
          {/* Epistemic Attribution & Dual Verification Banner */}
          <div className="rounded-[12px] border border-[#252F3D] bg-[#080F1D] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs text-[#D9E0E8]">
              <ShieldCheck className="w-4 h-4 text-[#C8A96B] shrink-0" />
              <span>
                {explanation.mode === 'gemini'
                  ? `AI Interpretation · ${explanation.provider ?? 'Google Gemini'} · ${explanation.model}`
                  : explanation.mode === 'openai-free'
                    ? `AI Interpretation · ${explanation.provider ?? 'OpenAI Free'} · ${explanation.model}`
                    : `Verified Scientific Reference Fallback · ${explanation.model}`}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3 font-cd-mono text-xs text-[#929CAB]">
              {typeof explanation.latencyMs === 'number' && (
                <span>{explanation.latencyMs}ms{explanation.cacheHit ? ' (Cached)' : ''}</span>
              )}
              <span>
                Generated {new Date(explanation.generatedAtUtc).toISOString().slice(11, 19)} UTC
              </span>
            </div>
          </div>

          <div className="rounded-[12px] border border-[#252F3D] bg-[#030509] px-4 py-3 flex items-start gap-2.5 text-xs text-[#AAB7C8]">
            <Scale className="w-4 h-4 text-[#38BDF8] shrink-0 mt-0.5" />
            <span>
              <strong className="text-[#F4F3EF]">Human &amp; Deterministic Dual Verification:</strong> This platform never relies on AI alone. Official NOAA R/S/G thresholds, UTC timestamps, and source records in Sections 01–03 remain auditable independently of AI prose.
            </span>
          </div>

          {explanation.aiNotice && (
            <p className="text-xs text-[#AAB7C8] px-1">{explanation.aiNotice}</p>
          )}
          {explanation.switchTrace && explanation.switchTrace.length > 0 && (
            <p className="font-cd-mono text-[11px] text-[#929CAB] px-1">
              Routing Trace: {explanation.switchTrace.join(' → ')}
            </p>
          )}

          {/* Narrative + Mechanism vs Observed Distinction */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 rounded-[14px] border border-[#252F3D] bg-[#080F1D] p-6 space-y-5">
              <div>
                <div className="flex items-center justify-between gap-2 font-cd-mono text-xs mb-1">
                  <span className="text-[#C8A96B]">PLAIN-LANGUAGE BRIEFING</span>
                  <span className="text-[#C8A96B]">Our explanation</span>
                </div>
                <h3 className="font-cd-heading text-2xl font-semibold text-[#F4F3EF]">
                  {explanation.eventTitle}
                </h3>
                <p className="text-sm text-[#D9E0E8] mt-2 leading-relaxed">
                  {explanation.plainLanguageSummary}
                </p>
              </div>

              <div className="pt-4 border-t border-[#252F3D]">
                <p className="font-cd-mono text-xs text-[#AAB7C8] mb-1.5">SOLAR-TERRESTRIAL MECHANISM</p>
                <p className="text-sm text-[#D9E0E8]/90 leading-relaxed">
                  {explanation.scientificMechanism}
                </p>
              </div>
            </div>

            <div className="lg:col-span-5 rounded-[14px] border border-[#252F3D] bg-[#080F1D] p-6 space-y-5">
              <div>
                <div className="flex items-center justify-between gap-2 font-cd-mono text-xs mb-1.5">
                  <span className="text-[#C8A96B]">OBSERVED TELEMETRY VS. OFFICIAL FORECAST</span>
                  <span className="text-[#C8A96B]">Our explanation</span>
                </div>
                <p className="text-sm text-[#D9E0E8]/90 leading-relaxed">
                  {explanation.observedVsForecast}
                </p>
              </div>

              <div className="pt-4 border-t border-[#252F3D]">
                <p className="font-cd-mono text-xs text-[#AAB7C8] mb-1.5">UNCERTAINTY &amp; SCOPE GUARDRAILS</p>
                <p className="text-xs text-[#A3ADBB] leading-relaxed">
                  {explanation.uncertaintyAndLimits}
                </p>
                <p className="font-cd-mono text-[11px] text-[#A3ADBB] mt-3">
                  Sources: {explanation.sourcesCited.join(' · ')}
                </p>
              </div>
            </div>
          </div>

          {/* 4-Domain Technology Impact Assessment */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {impactCards.map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.key}
                  className="rounded-[14px] border border-[#252F3D] bg-[#080F1D] p-5 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <Icon className="w-4 h-4 text-[#C8A96B]" />
                      <span className="font-cd-mono text-[11px] text-[#C8A96B]">Our explanation</span>
                    </div>
                    <h4 className="text-sm font-semibold text-[#F4F3EF] mb-1">{card.title}</h4>
                    <p className="font-cd-mono text-[11px] text-[#D9E0E8] mb-2">
                      Level: {card.data.statusLevel}
                    </p>
                    <p className="text-xs text-[#D9E0E8]/85 leading-relaxed">{card.data.explanation}</p>
                  </div>
                  <p className="text-[11px] text-[#A3ADBB] mt-4 pt-3 border-t border-[#252F3D]">
                    {card.data.operationalNote}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
    </section>
  );
};
