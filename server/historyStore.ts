import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  GoesProtonSample,
  GoesXraySample,
  HistorySummary,
  KpIndexSample,
  SolarEvent,
  SolarWindSample,
  SpaceWeatherSnapshot,
} from '../src/types/spaceWeather.js';

let dbInstance: DatabaseSync | null = null;

const FALLBACK_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at_utc TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS solar_wind_history (timestamp_utc TEXT NOT NULL, source TEXT NOT NULL, speed_kms INTEGER NOT NULL, density_cm3 REAL NOT NULL, bz_nt REAL NOT NULL, bt_nt REAL NOT NULL, provenance TEXT NOT NULL CHECK (provenance IN ('OBSERVED', 'STALE')), ingested_at_utc TEXT NOT NULL, PRIMARY KEY (timestamp_utc, source));
CREATE INDEX IF NOT EXISTS idx_solar_wind_ts ON solar_wind_history (timestamp_utc DESC);
CREATE TABLE IF NOT EXISTS kp_history (timestamp_utc TEXT NOT NULL, source TEXT NOT NULL, kp_value REAL NOT NULL, status TEXT NOT NULL, g_scale TEXT NOT NULL, provenance TEXT NOT NULL CHECK (provenance IN ('OBSERVED', 'FORECAST', 'STALE')), ingested_at_utc TEXT NOT NULL, PRIMARY KEY (timestamp_utc, source));
CREATE INDEX IF NOT EXISTS idx_kp_ts ON kp_history (timestamp_utc DESC);
CREATE TABLE IF NOT EXISTS goes_xray_history (timestamp_utc TEXT NOT NULL, satellite INTEGER NOT NULL, energy_channel TEXT NOT NULL, flux_wm2 REAL NOT NULL, flare_class TEXT NOT NULL, r_scale_level INTEGER NOT NULL, provenance TEXT NOT NULL CHECK (provenance IN ('OBSERVED', 'STALE')), ingested_at_utc TEXT NOT NULL, PRIMARY KEY (timestamp_utc, satellite, energy_channel));
CREATE INDEX IF NOT EXISTS idx_goes_xray_ts ON goes_xray_history (timestamp_utc DESC);
CREATE TABLE IF NOT EXISTS goes_proton_history (timestamp_utc TEXT NOT NULL, satellite INTEGER NOT NULL, energy_channel TEXT NOT NULL, flux_pfu REAL NOT NULL, s_scale_level INTEGER NOT NULL, provenance TEXT NOT NULL CHECK (provenance IN ('OBSERVED', 'STALE')), ingested_at_utc TEXT NOT NULL, PRIMARY KEY (timestamp_utc, satellite, energy_channel));
CREATE INDEX IF NOT EXISTS idx_goes_proton_ts ON goes_proton_history (timestamp_utc DESC);
CREATE TABLE IF NOT EXISTS solar_events_history (event_id TEXT PRIMARY KEY, source TEXT NOT NULL, category TEXT NOT NULL, title TEXT NOT NULL, official_classification TEXT NOT NULL, severity_scale TEXT NOT NULL, severity_rank INTEGER NOT NULL, start_time_utc TEXT NOT NULL, peak_time_utc TEXT, measured_speed_kms INTEGER, kp_index REAL, summary_note TEXT NOT NULL, source_url TEXT NOT NULL, provenance TEXT NOT NULL CHECK (provenance IN ('OBSERVED', 'FORECAST', 'STALE')), ingested_at_utc TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_events_start_ts ON solar_events_history (start_time_utc DESC);
CREATE TABLE IF NOT EXISTS ingestion_runs (id INTEGER PRIMARY KEY AUTOINCREMENT, fetched_at_utc TEXT NOT NULL, freshness_status TEXT NOT NULL, datasets_json TEXT NOT NULL);
`;

function resolveDbPath(): string {
  const configured = process.env.SQLITE_DB_PATH?.trim();
  if (configured === ':memory:') return ':memory:';
  if (configured) return path.resolve(process.cwd(), configured);
  if (process.env.VERCEL) return path.join(os.tmpdir(), 'space_weather_history.sqlite');
  return path.resolve(process.cwd(), 'data', 'space_weather_history.sqlite');
}

export function initHistoryStore(): DatabaseSync | null {
  if (dbInstance) return dbInstance;
  try {
    const dbPath = resolveDbPath();
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    const db = new DatabaseSync(dbPath);
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA synchronous = NORMAL;');

    const migrationPath = path.resolve(process.cwd(), 'migrations', '001_initial_schema.sql');
    const migrationSql = fs.existsSync(migrationPath)
      ? fs.readFileSync(migrationPath, 'utf8')
      : FALLBACK_SCHEMA_SQL;
    db.exec(migrationSql);

    const recordMigration = db.prepare(
      'INSERT OR IGNORE INTO schema_migrations (version, applied_at_utc) VALUES (?, ?)'
    );
    recordMigration.run('001_initial_schema', new Date().toISOString());

    dbInstance = db;
    return dbInstance;
  } catch (err) {
    console.error('SQLite historyStore initialization error:', err);
    return null;
  }
}

export function persistObservedSnapshot(snapshot: SpaceWeatherSnapshot): void {
  const db = initHistoryStore();
  if (!db) return;

  const nowIso = new Date().toISOString();
  try {
    db.exec('BEGIN IMMEDIATE;');

    const validIso = (ts: unknown): ts is string =>
      typeof ts === 'string' && ts.trim().length >= 10 && !Number.isNaN(Date.parse(ts));

    const insertWind = db.prepare(`
      INSERT OR REPLACE INTO solar_wind_history
      (timestamp_utc, source, speed_kms, density_cm3, bz_nt, bt_nt, provenance, ingested_at_utc)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const s of snapshot.solarWindSeries) {
      if (s.provenance !== 'OBSERVED' && s.provenance !== 'STALE') continue;
      if (!validIso(s.timestampUtc)) continue;
      insertWind.run(s.timestampUtc, s.source, s.speedKms, s.densityCm3, s.bzNt, s.btNt, s.provenance, nowIso);
    }

    const insertKp = db.prepare(`
      INSERT OR REPLACE INTO kp_history
      (timestamp_utc, source, kp_value, status, g_scale, provenance, ingested_at_utc)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    for (const k of snapshot.kpSeries) {
      if (k.provenance !== 'OBSERVED' && k.provenance !== 'FORECAST' && k.provenance !== 'STALE') continue;
      if (!validIso(k.timestampUtc)) continue;
      insertKp.run(k.timestampUtc, k.source, k.kpValue, k.status, k.gScale, k.provenance, nowIso);
    }

    const insertXray = db.prepare(`
      INSERT OR REPLACE INTO goes_xray_history
      (timestamp_utc, satellite, energy_channel, flux_wm2, flare_class, r_scale_level, provenance, ingested_at_utc)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const x of snapshot.goesXraySeries) {
      if (x.provenance !== 'OBSERVED' && x.provenance !== 'STALE') continue;
      if (!validIso(x.timestampUtc)) continue;
      insertXray.run(
        x.timestampUtc,
        x.satellite,
        x.energyChannel,
        x.fluxWm2,
        x.flareClass,
        x.rScaleLevel,
        x.provenance,
        nowIso
      );
    }

    const insertProton = db.prepare(`
      INSERT OR REPLACE INTO goes_proton_history
      (timestamp_utc, satellite, energy_channel, flux_pfu, s_scale_level, provenance, ingested_at_utc)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    for (const p of snapshot.goesProtonSeries) {
      if (p.provenance !== 'OBSERVED' && p.provenance !== 'STALE') continue;
      if (!validIso(p.timestampUtc)) continue;
      insertProton.run(p.timestampUtc, p.satellite, p.energyChannel, p.fluxPfu, p.sScaleLevel, p.provenance, nowIso);
    }

    const insertEvent = db.prepare(`
      INSERT OR REPLACE INTO solar_events_history
      (event_id, source, category, title, official_classification, severity_scale, severity_rank,
       start_time_utc, peak_time_utc, measured_speed_kms, kp_index, summary_note, source_url, provenance, ingested_at_utc)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const ev of snapshot.events) {
      if (ev.isFallback || (ev.provenance !== 'OBSERVED' && ev.provenance !== 'FORECAST' && ev.provenance !== 'STALE')) {
        continue;
      }
      if (!validIso(ev.startTimeUtc)) continue;
      insertEvent.run(
        ev.id,
        ev.source,
        ev.category,
        ev.title,
        ev.officialClassification,
        ev.severityScale,
        ev.severityRank,
        ev.startTimeUtc,
        ev.peakTimeUtc ?? null,
        ev.measuredSpeedKms ?? null,
        ev.kpIndex ?? null,
        ev.summaryNote,
        ev.sourceUrl,
        ev.provenance,
        nowIso
      );
    }

    const insertRun = db.prepare(
      'INSERT INTO ingestion_runs (fetched_at_utc, freshness_status, datasets_json) VALUES (?, ?, ?)'
    );
    insertRun.run(snapshot.fetchedAtUtc, snapshot.dataFreshnessStatus, JSON.stringify(snapshot.datasets));

    db.exec('COMMIT;');
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // ignore rollback errors
    }
    console.error('Failed to persist observed snapshot:', err);
  }
}

export function pruneHistoryRetention(retentionDays?: number): void {
  const db = initHistoryStore();
  if (!db) return;
  const envDays = Number(process.env.HISTORY_RETENTION_DAYS);
  const days =
    typeof retentionDays === 'number' && Number.isFinite(retentionDays) && retentionDays > 0
      ? retentionDays
      : Number.isFinite(envDays) && envDays > 0
        ? envDays
        : 90;
  const cutoffIso = new Date(Date.now() - days * 86400 * 1000).toISOString();
  const eventsCutoffIso = new Date(Date.now() - Math.max(days, 365) * 86400 * 1000).toISOString();
  try {
    db.exec('BEGIN IMMEDIATE;');
    db.prepare('DELETE FROM solar_wind_history WHERE timestamp_utc < ?').run(cutoffIso);
    db.prepare('DELETE FROM kp_history WHERE timestamp_utc < ?').run(cutoffIso);
    db.prepare('DELETE FROM goes_xray_history WHERE timestamp_utc < ?').run(cutoffIso);
    db.prepare('DELETE FROM goes_proton_history WHERE timestamp_utc < ?').run(cutoffIso);
    db.prepare('DELETE FROM solar_events_history WHERE start_time_utc < ?').run(eventsCutoffIso);
    db.exec('COMMIT;');
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // ignore rollback errors
    }
    console.error('History retention pruning failed:', err);
  }
}

export function getHistorySummary(): HistorySummary {
  const db = initHistoryStore();
  if (!db) {
    return {
      storageEngine: 'unavailable',
      totalSolarWindRows: 0,
      totalKpRows: 0,
      totalXrayRows: 0,
      totalProtonRows: 0,
      totalEventRows: 0,
      oldestObservationUtc: null,
      newestObservationUtc: null,
    };
  }

  const count = (table: string) =>
    Number((db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get() as { c: number }).c ?? 0);

  const bounds = db
    .prepare(
      `SELECT MIN(ts) AS oldest, MAX(ts) AS newest FROM (
        SELECT timestamp_utc AS ts FROM solar_wind_history
        UNION ALL SELECT timestamp_utc AS ts FROM kp_history
        UNION ALL SELECT timestamp_utc AS ts FROM goes_xray_history
        UNION ALL SELECT timestamp_utc AS ts FROM goes_proton_history
      )`
    )
    .get() as { oldest: string | null; newest: string | null };

  return {
    storageEngine: 'sqlite-node-builtin',
    totalSolarWindRows: count('solar_wind_history'),
    totalKpRows: count('kp_history'),
    totalXrayRows: count('goes_xray_history'),
    totalProtonRows: count('goes_proton_history'),
    totalEventRows: count('solar_events_history'),
    oldestObservationUtc: bounds?.oldest ?? null,
    newestObservationUtc: bounds?.newest ?? null,
  };
}

export function queryRecentHistory(limit = 48): {
  summary: HistorySummary;
  kpHistory: KpIndexSample[];
  solarWindHistory: SolarWindSample[];
  goesXrayHistory: GoesXraySample[];
  goesProtonHistory: GoesProtonSample[];
  eventsHistory: SolarEvent[];
} {
  const db = initHistoryStore();
  const clampedLimit = Math.min(Math.max(1, Math.round(limit)), 250);
  if (!db) {
    return {
      summary: getHistorySummary(),
      kpHistory: [],
      solarWindHistory: [],
      goesXrayHistory: [],
      goesProtonHistory: [],
      eventsHistory: [],
    };
  }

  const kpRows = db
    .prepare(
      'SELECT timestamp_utc, source, kp_value, status, g_scale, provenance FROM kp_history ORDER BY timestamp_utc DESC LIMIT ?'
    )
    .all(clampedLimit) as Array<Record<string, any>>;

  const windRows = db
    .prepare(
      'SELECT timestamp_utc, source, speed_kms, density_cm3, bz_nt, bt_nt, provenance FROM solar_wind_history ORDER BY timestamp_utc DESC LIMIT ?'
    )
    .all(clampedLimit) as Array<Record<string, any>>;

  const xrayRows = db
    .prepare(
      'SELECT timestamp_utc, satellite, energy_channel, flux_wm2, flare_class, r_scale_level, provenance FROM goes_xray_history ORDER BY timestamp_utc DESC LIMIT ?'
    )
    .all(clampedLimit) as Array<Record<string, any>>;

  const protonRows = db
    .prepare(
      'SELECT timestamp_utc, satellite, energy_channel, flux_pfu, s_scale_level, provenance FROM goes_proton_history ORDER BY timestamp_utc DESC LIMIT ?'
    )
    .all(clampedLimit) as Array<Record<string, any>>;

  const eventRows = db
    .prepare(
      `SELECT event_id, source, category, title, official_classification, severity_scale, severity_rank,
       start_time_utc, peak_time_utc, measured_speed_kms, kp_index, summary_note, source_url, provenance
       FROM solar_events_history ORDER BY start_time_utc DESC LIMIT ?`
    )
    .all(clampedLimit) as Array<Record<string, any>>;

  return {
    summary: getHistorySummary(),
    kpHistory: kpRows.map((r) => ({
      timestampUtc: String(r.timestamp_utc),
      kpValue: Number(r.kp_value),
      status: r.status,
      provenance: r.provenance,
      gScale: String(r.g_scale),
      source: String(r.source),
    })),
    solarWindHistory: windRows.map((r) => ({
      timestampUtc: String(r.timestamp_utc),
      speedKms: Number(r.speed_kms),
      densityCm3: Number(r.density_cm3),
      bzNt: Number(r.bz_nt),
      btNt: Number(r.bt_nt),
      provenance: r.provenance,
      source: String(r.source),
    })),
    goesXrayHistory: xrayRows.map((r) => ({
      timestampUtc: String(r.timestamp_utc),
      satellite: Number(r.satellite),
      energyChannel: String(r.energy_channel),
      fluxWm2: Number(r.flux_wm2),
      flareClass: String(r.flare_class),
      rScaleLevel: Number(r.r_scale_level),
      provenance: r.provenance,
      source: 'NOAA SWPC GOES',
    })),
    goesProtonHistory: protonRows.map((r) => ({
      timestampUtc: String(r.timestamp_utc),
      satellite: Number(r.satellite),
      energyChannel: String(r.energy_channel),
      fluxPfu: Number(r.flux_pfu),
      sScaleLevel: Number(r.s_scale_level),
      provenance: r.provenance,
      source: 'NOAA SWPC GOES',
    })),
    eventsHistory: eventRows.map((r) => ({
      id: String(r.event_id),
      source: r.source,
      category: r.category,
      title: String(r.title),
      officialClassification: String(r.official_classification),
      severityScale: String(r.severity_scale),
      severityRank: Number(r.severity_rank),
      startTimeUtc: String(r.start_time_utc),
      peakTimeUtc: r.peak_time_utc ? String(r.peak_time_utc) : undefined,
      measuredSpeedKms: r.measured_speed_kms !== null ? Number(r.measured_speed_kms) : undefined,
      kpIndex: r.kp_index !== null ? Number(r.kp_index) : undefined,
      summaryNote: String(r.summary_note),
      sourceUrl: String(r.source_url),
      provenance: r.provenance,
      isFallback: false,
    })),
  };
}

export function closeHistoryStore(): void {
  if (dbInstance) {
    try {
      dbInstance.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    } catch {
      // ignore checkpoint errors if in-memory or already closing
    }
    try {
      dbInstance.close();
    } catch {
      // ignore close errors during shutdown
    }
    dbInstance = null;
  }
}
