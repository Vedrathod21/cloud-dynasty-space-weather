import React from 'react';
import type { DatasetHealth, DatasetKey, HistorySummary } from '../types/spaceWeather';

interface DatasetHealthPanelProps {
  datasets: Record<DatasetKey, DatasetHealth>;
  historySummary?: HistorySummary;
  useLocalTime: boolean;
}

function formatAge(seconds: number | null): string {
  if (seconds === null) return '—';
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  return `${(seconds / 3600).toFixed(1)}h ago`;
}

function formatTs(iso: string | null, useLocalTime: boolean): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  if (useLocalTime) {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
  }
  return d.toISOString().slice(11, 19) + 'Z';
}

function statusIndicatorText(status: DatasetHealth['dataStatus']): { symbol: string; toneClass: string } {
  if (status === 'ok') return { symbol: '● Nominal', toneClass: 'text-emerald-300' };
  if (status === 'degraded') return { symbol: '▲ Degraded', toneClass: 'text-[#C8A96B]' };
  return { symbol: '✖ Unavailable', toneClass: 'text-rose-300' };
}

export const DatasetHealthPanel: React.FC<DatasetHealthPanelProps> = ({
  datasets,
  historySummary,
  useLocalTime,
}) => {
  const orderedKeys: DatasetKey[] = [
    'noaaScales',
    'noaaKp',
    'noaaSolarWind',
    'noaaXray',
    'noaaProton',
    'nasaDonki',
  ];

  return (
    <div className="mt-8 rounded-[14px] border border-[#252F3D] bg-[#080F1D] overflow-hidden">
      <div className="px-6 py-4 border-b border-[#252F3D] flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-[#F4F3EF]">
              Dataset-Level Provenance &amp; Freshness Telemetry
            </h3>
            <span className="font-cd-mono text-[11px] text-[#86EFAC]">Observed</span>
          </div>
          <p className="text-xs text-[#A3ADBB] mt-0.5">
            Independent feed health validation (Observed ≠ Official forecast ≠ Our explanation)
          </p>
        </div>
        {historySummary && (
          <p className="font-cd-mono text-xs text-[#AAB7C8]">
            SQLite Store: {historySummary.totalSolarWindRows + historySummary.totalKpRows + historySummary.totalXrayRows + historySummary.totalProtonRows} telemetry rows · {historySummary.totalEventRows} DONKI events
          </p>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <caption className="sr-only">
            Live upstream space weather dataset health, provenance, and observation timestamps
          </caption>
          <thead>
            <tr className="border-b border-[#252F3D] font-cd-mono text-[11px] text-[#A3ADBB]">
              <th scope="col" className="py-3 px-5 font-medium">Dataset &amp; Provider</th>
              <th scope="col" className="py-3 px-5 font-medium">Health Status</th>
              <th scope="col" className="py-3 px-5 font-medium">Provenance</th>
              <th scope="col" className="py-3 px-5 font-medium">Observed Time</th>
              <th scope="col" className="py-3 px-5 font-medium">Age</th>
              <th scope="col" className="py-3 px-5 font-medium">Units &amp; Count</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#252F3D] text-xs">
            {orderedKeys.map((key) => {
              const ds = datasets[key];
              if (!ds) return null;
              const status = statusIndicatorText(ds.dataStatus);
              return (
                <tr key={ds.dataset} className="hover:bg-[#101827]/60 transition-colors">
                  <td className="py-3 px-5">
                    <p className="font-medium text-[#F4F3EF]">{ds.label}</p>
                    <p className="font-cd-mono text-[11px] text-[#929CAB]">
                      {ds.source}
                      {ds.sourceUrl && (
                        <>
                          {' · '}
                          <a
                            href={ds.sourceUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[#C8A96B] hover:underline"
                          >
                            Source JSON
                          </a>
                        </>
                      )}
                    </p>
                    {ds.error && (
                      <p className="text-[11px] text-[#C8A96B] mt-1 max-w-md leading-relaxed">
                        {ds.error}
                      </p>
                    )}
                  </td>
                  <td className={`py-3 px-5 font-cd-mono whitespace-nowrap ${status.toneClass}`}>
                    {status.symbol}
                  </td>
                  <td className="py-3 px-5 font-cd-mono text-[#D9E0E8] whitespace-nowrap">
                    {ds.provenance}
                  </td>
                  <td className="py-3 px-5 font-cd-mono text-[#D9E0E8] whitespace-nowrap">
                    {formatTs(ds.observedAtUtc, useLocalTime)}
                  </td>
                  <td className="py-3 px-5 font-cd-mono text-[#929CAB] whitespace-nowrap">
                    {formatAge(ds.freshnessSeconds)}
                  </td>
                  <td className="py-3 px-5 font-cd-mono text-[#929CAB] whitespace-nowrap">
                    {ds.units} ({ds.recordCount})
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
