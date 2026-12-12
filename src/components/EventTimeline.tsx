import React, { useMemo, useState } from 'react';
import { ExternalLink, Search, Sparkles } from 'lucide-react';
import type { EventCategory, SolarEvent } from '../types/spaceWeather';

interface EventTimelineProps {
  events: SolarEvent[];
  selectedEventId: string | null;
  onSelectAndExplain: (event: SolarEvent) => void;
  useLocalTime: boolean;
  isLoading: boolean;
}

function formatTimestamp(iso: string, useLocalTime: boolean): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  if (useLocalTime) {
    return d.toLocaleString([], {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  }
  return d.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
}

export const EventTimeline: React.FC<EventTimelineProps> = ({
  events,
  selectedEventId,
  onSelectAndExplain,
  useLocalTime,
  isLoading,
}) => {
  const [filter, setFilter] = useState<'ALL' | EventCategory>('ALL');
  const [query, setQuery] = useState('');

  const filteredEvents = useMemo(() => {
    const q = query.trim().toLowerCase();
    return events.filter((ev) => {
      if (filter !== 'ALL' && ev.category !== filter) return false;
      if (!q) return true;
      return (
        ev.title.toLowerCase().includes(q) ||
        ev.officialClassification.toLowerCase().includes(q) ||
        ev.summaryNote.toLowerCase().includes(q) ||
        (ev.activeRegion || '').toLowerCase().includes(q)
      );
    });
  }, [events, filter, query]);

  const filterTabs: Array<{ id: 'ALL' | EventCategory; label: string }> = [
    { id: 'ALL', label: 'All Events' },
    { id: 'FLR', label: 'Solar Flares' },
    { id: 'CME', label: 'CMEs' },
    { id: 'GST', label: 'Geomagnetic' },
    { id: 'ALERT', label: 'NOAA Bulletins' },
  ];

  return (
    <section id="events" aria-labelledby="events-heading" className="py-16 border-t border-[#252F3D]">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-8">
        <div>
          <p className="font-cd-mono text-xs tracking-[0.18em] text-[#C8A96B] mb-2">
            03 · THE EMPIRE · OBSERVED SOLAR &amp; GEOMAGNETIC LOG
          </p>
          <h2 id="events-heading" className="font-cd-heading text-3xl md:text-4xl font-semibold text-[#F4F3EF] cd-headline-balance">
            Recent Events &amp; Official Bulletins
          </h2>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-[#929CAB] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search region, class, or keyword"
              aria-label="Search space weather events"
              className="w-full sm:w-64 pl-9 pr-3 py-2 text-sm rounded-[10px] bg-[#080F1D] border border-[#252F3D] text-[#F4F3EF] placeholder:text-[#A3ADBB] focus:border-[#C8A96B]"
            />
          </div>

          <div
            role="group"
            aria-label="Filter space weather events"
            className="flex items-center gap-1 p-1 rounded-[10px] bg-[#080F1D] border border-[#252F3D] overflow-x-auto"
          >
            {filterTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                aria-pressed={filter === tab.id}
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-[7px] whitespace-nowrap shrink-0 transition-colors ${
                  filter === tab.id
                    ? 'bg-[#101827] text-[#F4F3EF] border border-[#C8A96B]/50'
                    : 'text-[#A3ADBB] hover:text-[#F4F3EF]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-3" aria-busy="true" aria-label="Loading solar events">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-24 rounded-[14px] bg-[#080F1D] border border-[#252F3D] animate-pulse" />
          ))}
        </div>
      ) : filteredEvents.length === 0 ? (
        <div className="rounded-[14px] border border-[#252F3D] bg-[#080F1D] p-10 text-center">
          <p className="text-base font-medium text-[#F4F3EF]">No matching events in the current observation window</p>
          <p className="text-sm text-[#929CAB] mt-1">Adjust your category filter or clear the search query.</p>
          <button
            type="button"
            onClick={() => {
              setFilter('ALL');
              setQuery('');
            }}
            className="mt-4 px-4 py-2 text-xs font-medium rounded-[10px] cd-btn-metallic text-[#F4F3EF]"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="divide-y divide-[#252F3D] rounded-[14px] border border-[#252F3D] bg-[#080F1D]">
          {filteredEvents.map((ev) => {
            const isSelected = ev.id === selectedEventId;
            return (
              <div
                key={ev.id}
                className={`p-5 md:p-6 transition-colors ${
                  isSelected ? 'bg-[#101827]' : 'hover:bg-[#101827]/60'
                }`}
              >
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    {/* Unboxed typographic metadata line */}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-cd-mono text-xs text-[#A3ADBB] mb-1.5">
                      <span className="text-[#C8A96B]">{ev.source}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          ev.provenance === 'FORECAST' || ev.category === 'ALERT'
                            ? 'text-[#38BDF8]'
                            : 'text-[#86EFAC]'
                        }
                      >
                        {ev.provenance === 'FORECAST' || ev.category === 'ALERT'
                          ? 'Official forecast'
                          : 'Observed'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{ev.officialClassification}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatTimestamp(ev.startTimeUtc, useLocalTime)}</span>
                      {ev.activeRegion && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{ev.activeRegion}</span>
                        </>
                      )}
                      {ev.isFallback && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#EAB308]">Sample Reference Archive (Fallback)</span>
                        </>
                      )}
                    </div>

                    <h3 className="text-lg font-semibold text-[#F4F3EF] leading-snug">{ev.title}</h3>
                    <p className="text-sm text-[#D9E0E8]/85 mt-1.5 leading-relaxed max-w-3xl">{ev.summaryNote}</p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0 self-start md:self-center">
                    <span className="font-cd-mono text-xs text-[#AAB7C8] whitespace-nowrap">
                      {ev.severityScale}
                    </span>
                    <a
                      href={ev.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="p-2 rounded-[10px] border border-[#252F3D] text-[#929CAB] hover:text-[#F4F3EF] hover:border-[#AAB7C8] transition-colors"
                      aria-label={`Open ${ev.source} source record for ${ev.title}`}
                    >
                      <ExternalLink className="w-4 h-4" />
                    </a>
                    <button
                      type="button"
                      onClick={() => onSelectAndExplain(ev)}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-[10px] cd-btn-metallic text-[#F4F3EF] whitespace-nowrap shrink-0"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[#C8A96B]" />
                      Explain Event
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
