/**
 * CLOUD DYNASTY — API Library Catalog
 * Loads the operator's api-library JSON, normalises it and classifies each
 * entry. Nothing here calls an external API; it only reads the catalogue.
 */
import fs from 'node:fs';
import path from 'node:path';

export interface ApiLibraryEntry {
  name: string;
  provider: string;
  category: string;
  tier: string;
  country?: string;
  auth_type: string;
  endpoint: string | null;
  documentation_url?: string | null;
  health: string;
  status?: string;
  request_limit: number | null;
  reset_period?: string;
  quota_used?: number;
  terms_notes?: string;
  stage?: string;
}

export type Relevance = 'IN_USE' | 'ADOPTED' | 'CANDIDATE' | 'NOT_RELEVANT';

export interface CatalogEntry extends ApiLibraryEntry {
  displayName: string;
  relevance: Relevance;
  relevanceReason: string;
  usable: boolean; // has endpoint and auth we can satisfy without secrets we do not hold
}

export interface CatalogReport {
  total: number;
  uniqueByProviderAndName: number;
  duplicates: number;
  blankNames: number;
  withEndpoint: number;
  healthUnknown: number;
  byCategory: Record<string, number>;
  byRelevance: Record<Relevance, number>;
  entries: CatalogEntry[];
}

const SPACE_WEATHER_PROVIDERS = ['nasa', 'noaa', 'swpc', 'amentum.space'];
const ADOPTED_PROVIDERS: Record<string, string> = {
  'open-meteo': 'Cloud-cover / terrestrial weather for aurora visibility (server/auroraConditions.ts).',
};
const IN_USE_PROVIDERS: Record<string, string> = {
  nasa: 'DONKI flare/CME/geomagnetic-storm events already ingested by spaceWeatherService.',
};

export function loadApiLibrary(filePath = path.resolve(process.cwd(), 'data', 'api-library-2026-12-08.json')): ApiLibraryEntry[] {
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  if (!Array.isArray(raw)) throw new Error('api-library JSON must be an array');
  return raw.filter((e): e is ApiLibraryEntry => e && typeof e === 'object' && typeof e.provider === 'string' && typeof e.category === 'string');
}

function displayNameOf(e: ApiLibraryEntry): string {
  return e.name?.trim() || e.provider;
}

export function classify(e: ApiLibraryEntry): Pick<CatalogEntry, 'relevance' | 'relevanceReason'> {
  const provider = e.provider.toLowerCase();
  if (IN_USE_PROVIDERS[provider]) return { relevance: 'IN_USE', relevanceReason: IN_USE_PROVIDERS[provider] };
  if (ADOPTED_PROVIDERS[provider]) return { relevance: 'ADOPTED', relevanceReason: ADOPTED_PROVIDERS[provider] };
  if (SPACE_WEATHER_PROVIDERS.some((p) => provider.includes(p)) || e.category === 'space') {
    return { relevance: 'CANDIDATE', relevanceReason: 'Space/atmosphere domain. Verified 2026-12-09: needs an API-Key header (key not held), models are mission-planning tools (AE9/AP9 trapped radiation; NRLMSISE00/JB2008 density), not real-time space weather. APIs.guru listing last updated 2023.' };
  }
  return { relevance: 'NOT_RELEVANT', relevanceReason: 'Outside the space-weather scope.' };
}

export function buildCatalogReport(library: ApiLibraryEntry[]): CatalogReport {
  const seen = new Set<string>();
  let duplicates = 0;
  const byCategory: Record<string, number> = {};
  const byRelevance: Record<Relevance, number> = { IN_USE: 0, ADOPTED: 0, CANDIDATE: 0, NOT_RELEVANT: 0 };
  const entries: CatalogEntry[] = library.map((e) => {
    const key = `${e.provider}|${e.name}|${e.documentation_url ?? ''}`.toLowerCase();
    if (seen.has(key)) duplicates += 1;
    seen.add(key);
    byCategory[e.category] = (byCategory[e.category] ?? 0) + 1;
    const c = classify(e);
    byRelevance[c.relevance] += 1;
    return { ...e, displayName: displayNameOf(e), ...c, usable: Boolean(e.endpoint) && (e.auth_type === 'none' || e.auth_type === 'api_key') };
  });
  return {
    total: library.length,
    uniqueByProviderAndName: seen.size,
    duplicates,
    blankNames: library.filter((e) => !e.name?.trim()).length,
    withEndpoint: library.filter((e) => e.endpoint).length,
    healthUnknown: library.filter((e) => e.health === 'unknown').length,
    byCategory,
    byRelevance,
    entries,
  };
}

/** Only the relevant slice is exposed over HTTP; the full 490 rows are not echoed. */
export function relevantEntries(report: CatalogReport): CatalogEntry[] {
  return report.entries.filter((e) => e.relevance !== 'NOT_RELEVANT');
}
