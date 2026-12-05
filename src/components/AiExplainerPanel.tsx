import React, { useState } from 'react';
import { Radio, Satellite, ShieldCheck, Compass, Zap, Send } from 'lucide-react';
import type { AiProviderPreference, ExplanationResponse, SolarEvent } from '../types/spaceWeather';

interface AiExplainerPanelProps {
  selectedEvent: SolarEvent | null;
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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onGenerateExplanation({
      eventId: selectedEvent?.id,
      question: question.trim() || undefined,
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
          <div className="flex items-center gap-1 p-1 rounded-[10px] bg-[#080F1D] border border-[#252F3D]">
            {([
              { id: 'auto', label: 'Auto Switch' },
              { id: 'gemini', label: 'Gemini Free' },
              { id: 'openai-free', label: 'OpenAI Free' },
            ] as const).map((opt) => (
              <button
                key={opt.id}
                type="button"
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
                    : 'text-[#929CAB] hover:text-[#F4F3EF]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 rounded-[10px] bg-[#080F1D] border border-[#252F3D]">
            {(['beginner', 'intermediate', 'advanced'] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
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
                    : 'text-[#929CAB] hover:text-[#F4F3EF]'
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Prompt Bar */}
      <form
        onSubmit={handleSubmit}
        className="rounded-[14px] border border-[#252F3D] bg-[#080F1D] p-5 mb-6 flex flex-col md:flex-row gap-3 items-stretch md:items-center"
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
            className="w-full px-4 py-2.5 text-sm rounded-[10px] bg-[#030509] border border-[#252F3D] text-[#F4F3EF] placeholder:text-[#929CAB] focus:outline-none focus:border-[#C8A96B]"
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
          {/* Epistemic Attribution & Efficiency Telemetry Banner */}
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
                <p className="font-cd-mono text-xs text-[#C8A96B] mb-1">PLAIN-LANGUAGE BRIEFING</p>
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
                <p className="font-cd-mono text-xs text-[#C8A96B] mb-1.5">
                  OBSERVED TELEMETRY VS. OFFICIAL FORECAST
                </p>
                <p className="text-sm text-[#D9E0E8]/90 leading-relaxed">
                  {explanation.observedVsForecast}
                </p>
              </div>

              <div className="pt-4 border-t border-[#252F3D]">
                <p className="font-cd-mono text-xs text-[#AAB7C8] mb-1.5">UNCERTAINTY &amp; SCOPE GUARDRAILS</p>
                <p className="text-xs text-[#929CAB] leading-relaxed">
                  {explanation.uncertaintyAndLimits}
                </p>
                <p className="font-cd-mono text-[11px] text-[#929CAB] mt-3">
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
                      <span className="font-cd-mono text-xs text-[#D9E0E8]">
                        Level: {card.data.statusLevel}
                      </span>
                    </div>
                    <h4 className="text-sm font-semibold text-[#F4F3EF] mb-2">{card.title}</h4>
                    <p className="text-xs text-[#D9E0E8]/85 leading-relaxed">{card.data.explanation}</p>
                  </div>
                  <p className="text-[11px] text-[#929CAB] mt-4 pt-3 border-t border-[#252F3D]">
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
