import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, FileArchive, Layers, Users } from 'lucide-react';
import {
  CLOUD_DYNASTY_JSON_TOKENS,
  EMBLEM_SVG,
  NOAA_SCALES_SVG,
  SYSTEM_ARCHITECTURE_SVG,
  WORDMARK_SVG,
} from '../data/brandAssets';
import { TWELVE_TEAMS_SUMMARY } from '../data/educationalContent';
import type { PackageManifest } from '../types/spaceWeather';

const SYSTEM_ARCHITECTURE_URI = `data:image/svg+xml;utf8,${encodeURIComponent(SYSTEM_ARCHITECTURE_SVG)}`;
const EMBLEM_URI = `data:image/svg+xml;utf8,${encodeURIComponent(EMBLEM_SVG)}`;
const WORDMARK_URI = `data:image/svg+xml;utf8,${encodeURIComponent(WORDMARK_SVG)}`;
const NOAA_SCALES_URI = `data:image/svg+xml;utf8,${encodeURIComponent(NOAA_SCALES_SVG)}`;

interface DeliverablesHubProps {
  manifest: PackageManifest | null;
  manifestError: string | null;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export const DeliverablesHub: React.FC<DeliverablesHubProps> = ({ manifest, manifestError }) => {
  const [activeTab, setActiveTab] = useState<'package' | 'teams' | 'brand'>('package');
  const [manifestCategory, setManifestCategory] = useState<string>('All');
  const [copiedHex, setCopiedHex] = useState<string | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const paletteEntries = [
    { name: 'Infinite Black', hex: CLOUD_DYNASTY_JSON_TOKENS.colors.infiniteBlack, role: 'Primary Canvas' },
    { name: 'Midnight Navy', hex: CLOUD_DYNASTY_JSON_TOKENS.colors.midnightNavy, role: 'Glass Surfaces' },
    { name: 'Cloud Silver', hex: CLOUD_DYNASTY_JSON_TOKENS.colors.cloudSilver, role: 'Intelligence Prose' },
    { name: 'Eternal Ivory', hex: CLOUD_DYNASTY_JSON_TOKENS.colors.eternalIvory, role: 'Display & Light Realm' },
    { name: 'Royal Platinum', hex: CLOUD_DYNASTY_JSON_TOKENS.colors.royalPlatinum, role: 'Hairline Dividers' },
    { name: 'Dynasty Gold', hex: CLOUD_DYNASTY_JSON_TOKENS.colors.dynastyGold, role: 'Prestige Accent' },
    { name: 'Cosmic Blue', hex: CLOUD_DYNASTY_JSON_TOKENS.colors.cosmicBlue, role: 'Heliospheric Telemetry' },
    { name: 'Nebula Violet', hex: CLOUD_DYNASTY_JSON_TOKENS.colors.nebulaViolet, role: 'Storm Resonance' },
  ];

  const handleCopyHex = async (hex: string) => {
    try {
      await navigator.clipboard.writeText(hex);
      setCopiedHex(hex);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedHex(null), 1500);
    } catch {
      // Clipboard API unavailable in restricted frames
    }
  };

  const manifestCategories = useMemo(
    () =>
      manifest ? ['All', ...Array.from(new Set(manifest.items.map((i) => i.category)))] : ['All'],
    [manifest]
  );

  const visibleManifestItems = useMemo(
    () =>
      manifest
        ? manifest.items.filter((i) => manifestCategory === 'All' || i.category === manifestCategory)
        : [],
    [manifest, manifestCategory]
  );

  return (
    <section id="deliverables" aria-labelledby="deliverables-heading" className="py-20 bg-[#030509]">
      <div className="max-w-[1440px] mx-auto px-6 md:px-10">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
          <div>
            <p className="font-cd-mono text-xs tracking-[0.18em] text-[#C8A96B] mb-2">
              06 · THE LEGACY &amp; 07 · THE CONNECTION
            </p>
            <h2
              id="deliverables-heading"
              className="font-cd-heading text-3xl md:text-4xl font-semibold text-[#F4F3EF] cd-headline-balance"
            >
              13-Team Architecture, Design System &amp; Reproducible ZIP Package
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 rounded-[10px] bg-[#080F1D] border border-[#252F3D]">
              <button
                type="button"
                onClick={() => setActiveTab('package')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-[7px] whitespace-nowrap transition-colors ${
                  activeTab === 'package'
                    ? 'bg-[#101827] text-[#F4F3EF] border border-[#C8A96B]/50'
                    : 'text-[#929CAB] hover:text-[#F4F3EF]'
                }`}
              >
                <FileArchive className="w-3.5 h-3.5" />
                ZIP Manifest
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('teams')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-[7px] whitespace-nowrap transition-colors ${
                  activeTab === 'teams'
                    ? 'bg-[#101827] text-[#F4F3EF] border border-[#C8A96B]/50'
                    : 'text-[#929CAB] hover:text-[#F4F3EF]'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                13 Teams
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('brand')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-[7px] whitespace-nowrap transition-colors ${
                  activeTab === 'brand'
                    ? 'bg-[#101827] text-[#F4F3EF] border border-[#C8A96B]/50'
                    : 'text-[#929CAB] hover:text-[#F4F3EF]'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                Design Assets
              </button>
            </div>

            <a
              href="/api/package/download"
              download="cloud-dynasty-space-weather-package.zip"
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-[10px] cd-btn-metallic text-[#F4F3EF] whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4 text-[#C8A96B]" />
              Download ZIP ({manifest ? formatBytes(manifest.totalSizeBytes) : 'Archive'})
            </a>
          </div>
        </div>

        {/* Tab 1: ZIP Manifest */}
        {activeTab === 'package' && (
          <div className="space-y-6">
            {manifestError && (
              <div className="rounded-[12px] border border-rose-500/40 bg-rose-950/30 p-4 text-sm text-rose-200">
                {manifestError}
              </div>
            )}

            {manifest && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="rounded-[14px] border border-[#252F3D] bg-[#080F1D] p-5">
                    <p className="font-cd-mono text-xs text-[#929CAB]">REPRODUCIBLE ARCHIVE</p>
                    <p className="font-cd-mono text-sm font-medium text-[#F4F3EF] mt-1.5 truncate">
                      {manifest.filename}
                    </p>
                  </div>
                  <div className="rounded-[14px] border border-[#252F3D] bg-[#080F1D] p-5">
                    <p className="font-cd-mono text-xs text-[#929CAB]">SOURCE, TESTS &amp; DOCS INCLUDED</p>
                    <p className="font-cd-mono text-2xl font-semibold text-[#C8A96B] mt-1">
                      {manifest.totalFiles} Files
                    </p>
                  </div>
                  <div className="rounded-[14px] border border-[#252F3D] bg-[#080F1D] p-5">
                    <p className="font-cd-mono text-xs text-[#929CAB]">COMPRESSED PACKAGE SIZE</p>
                    <p className="font-cd-mono text-2xl font-semibold text-[#F4F3EF] mt-1">
                      {formatBytes(manifest.totalSizeBytes)}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {manifestCategories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setManifestCategory(cat)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-[8px] border whitespace-nowrap transition-colors ${
                        manifestCategory === cat
                          ? 'bg-[#101827] text-[#F4F3EF] border-[#C8A96B]/60'
                          : 'bg-[#080F1D] text-[#929CAB] border-[#252F3D] hover:text-[#F4F3EF]'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <div className="rounded-[14px] border border-[#252F3D] bg-[#080F1D] overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[#252F3D] font-cd-mono text-[11px] text-[#929CAB]">
                          <th className="py-3.5 px-5 font-medium">File Path Inside ZIP</th>
                          <th className="py-3.5 px-5 font-medium">Category</th>
                          <th className="py-3.5 px-5 font-medium">Contents &amp; Purpose</th>
                          <th className="py-3.5 px-5 font-medium text-right">Raw Size</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#252F3D] text-sm">
                        {visibleManifestItems.map((item) => (
                          <tr key={item.path} className="hover:bg-[#101827]/70 transition-colors">
                            <td className="py-3 px-5 font-cd-mono text-xs text-[#F4F3EF] whitespace-nowrap">
                              {item.path}
                            </td>
                            <td className="py-3 px-5 text-xs text-[#C8A96B] whitespace-nowrap">{item.category}</td>
                            <td className="py-3 px-5 text-xs text-[#D9E0E8]/85">{item.description}</td>
                            <td className="py-3 px-5 font-cd-mono text-xs text-[#929CAB] text-right whitespace-nowrap">
                              {formatBytes(item.sizeBytes)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* Tab 2: 12-Team Architecture */}
        {activeTab === 'teams' && (
          <div className="space-y-8">
            <div className="rounded-[14px] border border-[#252F3D] bg-[#080F1D] p-5 overflow-x-auto">
              <img
                src={SYSTEM_ARCHITECTURE_URI}
                alt="Cloud Dynasty 12-Team System Architecture Diagram"
                className="w-full min-w-[640px] h-auto"
                referrerPolicy="no-referrer"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {TWELVE_TEAMS_SUMMARY.map((team) => (
                <div
                  key={team.id}
                  className="rounded-[14px] border border-[#252F3D] bg-[#080F1D] p-5 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 font-cd-mono text-xs mb-2">
                      <span className="text-[#C8A96B]">{team.id}</span>
                      <span className="text-[#929CAB]">{team.status}</span>
                    </div>
                    <h3 className="text-base font-semibold text-[#F4F3EF] mb-2">{team.name}</h3>
                    <p className="text-xs text-[#D9E0E8]/85 leading-relaxed mb-3">{team.objective}</p>
                  </div>
                  <div className="pt-3 border-t border-[#252F3D]">
                    <p className="text-[11px] text-[#929CAB] mb-1">
                      <strong className="text-[#D9E0E8]">Roles:</strong> {team.roles.join(' · ')}
                    </p>
                    <p className="font-cd-mono text-[11px] text-[#AAB7C8]">{team.keyDeliverable}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Tab 3: Cloud Dynasty Design Assets & Palette */}
        {activeTab === 'brand' && (
          <div className="space-y-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-4 rounded-[14px] border border-[#252F3D] bg-[#080F1D] p-6 flex flex-col items-center justify-center">
                <img
                  src={EMBLEM_URI}
                  alt="Cloud Dynasty Original Celestial Emblem"
                  className="w-40 h-40"
                  referrerPolicy="no-referrer"
                />
                <p className="font-cd-mono text-xs text-[#929CAB] mt-4">cloud-dynasty-emblem.svg</p>
              </div>
              <div className="lg:col-span-8 rounded-[14px] border border-[#252F3D] bg-[#080F1D] p-6 flex flex-col justify-between">
                <img
                  src={WORDMARK_URI}
                  alt="Cloud Dynasty Editorial Wordmark"
                  className="w-full max-w-xl mx-auto h-auto"
                  referrerPolicy="no-referrer"
                />
                <div className="mt-6 pt-4 border-t border-[#252F3D] flex flex-wrap justify-between gap-4 text-xs text-[#929CAB]">
                  <span>Primary Display: Cormorant Garamond</span>
                  <span>Body Prose: Manrope</span>
                  <span>Telemetry: IBM Plex Mono</span>
                </div>
              </div>
            </div>

            <div className="rounded-[14px] border border-[#252F3D] bg-[#080F1D] p-5 overflow-x-auto">
              <img
                src={NOAA_SCALES_URI}
                alt="NOAA Space Weather Scales Reference Matrix"
                className="w-full min-w-[640px] h-auto"
                referrerPolicy="no-referrer"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
              {paletteEntries.map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  onClick={() => handleCopyHex(c.hex)}
                  className="rounded-[12px] border border-[#252F3D] bg-[#080F1D] p-3 text-left hover:border-[#C8A96B]/70 transition-colors"
                >
                  <div
                    className="w-full h-12 rounded-[8px] border border-[#252F3D] mb-2.5"
                    style={{ backgroundColor: c.hex }}
                  />
                  <p className="text-xs font-semibold text-[#F4F3EF] truncate">{c.name}</p>
                  <p className="font-cd-mono text-[11px] text-[#C8A96B] flex items-center justify-between mt-0.5">
                    <span>{c.hex}</span>
                    {copiedHex === c.hex ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3 opacity-60" />}
                  </p>
                  <p className="text-[10px] text-[#929CAB] mt-0.5 truncate">{c.role}</p>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
