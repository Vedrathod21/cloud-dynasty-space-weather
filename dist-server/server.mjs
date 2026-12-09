// server.ts
import express from "express";
import path4 from "node:path";
import dotenv from "dotenv";

// server/scientificEngine.ts
function classifyXrayFlux(fluxWm2) {
  if (!Number.isFinite(fluxWm2) || fluxWm2 <= 0) {
    return {
      flareClass: "Below A1.0",
      rScaleLevel: 0,
      rScaleLabel: "R0 \xB7 Quiet / None",
      provenance: "DERIVED"
    };
  }
  let letter = "A";
  let base = 1e-8;
  if (fluxWm2 >= 1e-4) {
    letter = "X";
    base = 1e-4;
  } else if (fluxWm2 >= 1e-5) {
    letter = "M";
    base = 1e-5;
  } else if (fluxWm2 >= 1e-6) {
    letter = "C";
    base = 1e-6;
  } else if (fluxWm2 >= 1e-7) {
    letter = "B";
    base = 1e-7;
  }
  const coeff = Number((fluxWm2 / base).toFixed(1));
  const flareClass = `${letter}${coeff.toFixed(1)}`;
  let rScaleLevel = 0;
  let rDesc = "Quiet / None";
  if (fluxWm2 >= 2e-3) {
    rScaleLevel = 5;
    rDesc = "Extreme";
  } else if (fluxWm2 >= 1e-3) {
    rScaleLevel = 4;
    rDesc = "Severe";
  } else if (fluxWm2 >= 1e-4) {
    rScaleLevel = 3;
    rDesc = "Strong";
  } else if (fluxWm2 >= 5e-5) {
    rScaleLevel = 2;
    rDesc = "Moderate";
  } else if (fluxWm2 >= 1e-5) {
    rScaleLevel = 1;
    rDesc = "Minor";
  }
  return {
    flareClass,
    rScaleLevel,
    rScaleLabel: `R${rScaleLevel} \xB7 ${rDesc}`,
    provenance: "DERIVED"
  };
}
function classifyProtonFlux(fluxPfu) {
  if (!Number.isFinite(fluxPfu) || fluxPfu < 10) {
    return { sScaleLevel: 0, sScaleLabel: "S0 \xB7 Quiet / None", provenance: "DERIVED" };
  }
  if (fluxPfu >= 1e5) {
    return { sScaleLevel: 5, sScaleLabel: "S5 \xB7 Extreme", provenance: "DERIVED" };
  }
  if (fluxPfu >= 1e4) {
    return { sScaleLevel: 4, sScaleLabel: "S4 \xB7 Severe", provenance: "DERIVED" };
  }
  if (fluxPfu >= 1e3) {
    return { sScaleLevel: 3, sScaleLabel: "S3 \xB7 Strong", provenance: "DERIVED" };
  }
  if (fluxPfu >= 100) {
    return { sScaleLevel: 2, sScaleLabel: "S2 \xB7 Moderate", provenance: "DERIVED" };
  }
  return { sScaleLevel: 1, sScaleLabel: "S1 \xB7 Minor", provenance: "DERIVED" };
}
function kpToGScale(kp) {
  if (!Number.isFinite(kp) || kp < 5) return { level: 0, label: "G0 Quiet", rank: 0 };
  if (kp >= 9) return { level: 5, label: "G5 Extreme", rank: 5 };
  if (kp >= 8) return { level: 4, label: "G4 Severe", rank: 4 };
  if (kp >= 7) return { level: 3, label: "G3 Strong", rank: 3 };
  if (kp >= 6) return { level: 2, label: "G2 Moderate", rank: 2 };
  return { level: 1, label: "G1 Minor", rank: 1 };
}
function flareClassToRScale(classType) {
  const upper = (classType || "").toUpperCase().trim();
  if (upper.startsWith("X")) {
    const val = parseFloat(upper.slice(1)) || 1;
    if (val >= 20) return { label: "R5 Extreme", rank: 5 };
    if (val >= 10) return { label: "R4 Severe", rank: 4 };
    return { label: "R3 Strong", rank: 3 };
  }
  if (upper.startsWith("M")) {
    const val = parseFloat(upper.slice(1)) || 1;
    if (val >= 5) return { label: "R2 Moderate", rank: 2 };
    return { label: "R1 Minor", rank: 1 };
  }
  return { label: "R0 Background", rank: 0 };
}
function computeRolling24hKpMax(kpSeries, referenceTimeUtc, allowedProvenance = ["OBSERVED", "STALE"]) {
  const refMs = Date.parse(referenceTimeUtc);
  if (Number.isNaN(refMs)) {
    throw new Error(`Invalid referenceTimeUtc passed to computeRolling24hKpMax: ${referenceTimeUtc}`);
  }
  const windowStartMs = refMs - 24 * 60 * 60 * 1e3;
  const windowStartUtc = new Date(windowStartMs).toISOString();
  const windowEndUtc = new Date(refMs).toISOString();
  const dedupedByMs = /* @__PURE__ */ new Map();
  for (const sample of kpSeries) {
    if (!allowedProvenance.includes(sample.provenance)) continue;
    if (!Number.isFinite(sample.kpValue) || sample.kpValue < 0 || sample.kpValue > 9) continue;
    const tMs = Date.parse(sample.timestampUtc);
    if (Number.isNaN(tMs)) continue;
    if (tMs <= windowStartMs || tMs > refMs) continue;
    const existing = dedupedByMs.get(tMs);
    if (existing === void 0 || sample.kpValue > existing) {
      dedupedByMs.set(tMs, sample.kpValue);
    }
  }
  if (dedupedByMs.size === 0) {
    return {
      maxKp24h: null,
      windowStartUtc,
      windowEndUtc,
      sampleCount: 0,
      provenance: "DERIVED"
    };
  }
  let maxVal = -Infinity;
  for (const v of dedupedByMs.values()) {
    if (v > maxVal) maxVal = v;
  }
  return {
    maxKp24h: Number(maxVal.toFixed(2)),
    windowStartUtc,
    windowEndUtc,
    sampleCount: dedupedByMs.size,
    provenance: "DERIVED"
  };
}

// server/historyStore.ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
var dbInstance = null;
var FALLBACK_SCHEMA_SQL = `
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
function resolveDbPath() {
  const configured = process.env.SQLITE_DB_PATH?.trim();
  if (configured === ":memory:") return ":memory:";
  if (configured) return path.resolve(process.cwd(), configured);
  if (process.env.VERCEL) return path.join(os.tmpdir(), "space_weather_history.sqlite");
  return path.resolve(process.cwd(), "data", "space_weather_history.sqlite");
}
function initHistoryStore() {
  if (dbInstance) return dbInstance;
  try {
    const dbPath = resolveDbPath();
    if (dbPath !== ":memory:") {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    const db = new DatabaseSync(dbPath);
    db.exec("PRAGMA journal_mode = WAL;");
    db.exec("PRAGMA synchronous = NORMAL;");
    const migrationPath = path.resolve(process.cwd(), "migrations", "001_initial_schema.sql");
    const migrationSql = fs.existsSync(migrationPath) ? fs.readFileSync(migrationPath, "utf8") : FALLBACK_SCHEMA_SQL;
    db.exec(migrationSql);
    const recordMigration = db.prepare(
      "INSERT OR IGNORE INTO schema_migrations (version, applied_at_utc) VALUES (?, ?)"
    );
    recordMigration.run("001_initial_schema", (/* @__PURE__ */ new Date()).toISOString());
    dbInstance = db;
    return dbInstance;
  } catch (err) {
    console.error("SQLite historyStore initialization error:", err);
    return null;
  }
}
function persistObservedSnapshot(snapshot) {
  const db = initHistoryStore();
  if (!db) return;
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  try {
    db.exec("BEGIN IMMEDIATE;");
    const validIso = (ts) => typeof ts === "string" && ts.trim().length >= 10 && !Number.isNaN(Date.parse(ts));
    const insertWind = db.prepare(`
      INSERT OR REPLACE INTO solar_wind_history
      (timestamp_utc, source, speed_kms, density_cm3, bz_nt, bt_nt, provenance, ingested_at_utc)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const s of snapshot.solarWindSeries) {
      if (s.provenance !== "OBSERVED" && s.provenance !== "STALE") continue;
      if (!validIso(s.timestampUtc)) continue;
      insertWind.run(s.timestampUtc, s.source, s.speedKms, s.densityCm3, s.bzNt, s.btNt, s.provenance, nowIso);
    }
    const insertKp = db.prepare(`
      INSERT OR REPLACE INTO kp_history
      (timestamp_utc, source, kp_value, status, g_scale, provenance, ingested_at_utc)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    for (const k of snapshot.kpSeries) {
      if (k.provenance !== "OBSERVED" && k.provenance !== "FORECAST" && k.provenance !== "STALE") continue;
      if (!validIso(k.timestampUtc)) continue;
      insertKp.run(k.timestampUtc, k.source, k.kpValue, k.status, k.gScale, k.provenance, nowIso);
    }
    const insertXray = db.prepare(`
      INSERT OR REPLACE INTO goes_xray_history
      (timestamp_utc, satellite, energy_channel, flux_wm2, flare_class, r_scale_level, provenance, ingested_at_utc)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const x of snapshot.goesXraySeries) {
      if (x.provenance !== "OBSERVED" && x.provenance !== "STALE") continue;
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
      if (p.provenance !== "OBSERVED" && p.provenance !== "STALE") continue;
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
      if (ev.isFallback || ev.provenance !== "OBSERVED" && ev.provenance !== "FORECAST" && ev.provenance !== "STALE") {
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
      "INSERT INTO ingestion_runs (fetched_at_utc, freshness_status, datasets_json) VALUES (?, ?, ?)"
    );
    insertRun.run(snapshot.fetchedAtUtc, snapshot.dataFreshnessStatus, JSON.stringify(snapshot.datasets));
    db.exec("COMMIT;");
  } catch (err) {
    try {
      db.exec("ROLLBACK;");
    } catch {
    }
    console.error("Failed to persist observed snapshot:", err);
  }
}
function pruneHistoryRetention(retentionDays) {
  const db = initHistoryStore();
  if (!db) return;
  const envDays = Number(process.env.HISTORY_RETENTION_DAYS);
  const days = typeof retentionDays === "number" && Number.isFinite(retentionDays) && retentionDays > 0 ? retentionDays : Number.isFinite(envDays) && envDays > 0 ? envDays : 90;
  const cutoffIso = new Date(Date.now() - days * 86400 * 1e3).toISOString();
  const eventsCutoffIso = new Date(Date.now() - Math.max(days, 365) * 86400 * 1e3).toISOString();
  try {
    db.exec("BEGIN IMMEDIATE;");
    db.prepare("DELETE FROM solar_wind_history WHERE timestamp_utc < ?").run(cutoffIso);
    db.prepare("DELETE FROM kp_history WHERE timestamp_utc < ?").run(cutoffIso);
    db.prepare("DELETE FROM goes_xray_history WHERE timestamp_utc < ?").run(cutoffIso);
    db.prepare("DELETE FROM goes_proton_history WHERE timestamp_utc < ?").run(cutoffIso);
    db.prepare("DELETE FROM solar_events_history WHERE start_time_utc < ?").run(eventsCutoffIso);
    db.exec("COMMIT;");
  } catch (err) {
    try {
      db.exec("ROLLBACK;");
    } catch {
    }
    console.error("History retention pruning failed:", err);
  }
}
function getHistorySummary() {
  const db = initHistoryStore();
  if (!db) {
    return {
      storageEngine: "unavailable",
      totalSolarWindRows: 0,
      totalKpRows: 0,
      totalXrayRows: 0,
      totalProtonRows: 0,
      totalEventRows: 0,
      oldestObservationUtc: null,
      newestObservationUtc: null
    };
  }
  const count = (table) => Number(db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get().c ?? 0);
  const bounds = db.prepare(
    `SELECT MIN(ts) AS oldest, MAX(ts) AS newest FROM (
        SELECT timestamp_utc AS ts FROM solar_wind_history
        UNION ALL SELECT timestamp_utc AS ts FROM kp_history
        UNION ALL SELECT timestamp_utc AS ts FROM goes_xray_history
        UNION ALL SELECT timestamp_utc AS ts FROM goes_proton_history
      )`
  ).get();
  return {
    storageEngine: "sqlite-node-builtin",
    totalSolarWindRows: count("solar_wind_history"),
    totalKpRows: count("kp_history"),
    totalXrayRows: count("goes_xray_history"),
    totalProtonRows: count("goes_proton_history"),
    totalEventRows: count("solar_events_history"),
    oldestObservationUtc: bounds?.oldest ?? null,
    newestObservationUtc: bounds?.newest ?? null
  };
}
function queryRecentHistory(limit = 48) {
  const db = initHistoryStore();
  const clampedLimit = Math.min(Math.max(1, Math.round(limit)), 250);
  if (!db) {
    return {
      summary: getHistorySummary(),
      kpHistory: [],
      solarWindHistory: [],
      goesXrayHistory: [],
      goesProtonHistory: [],
      eventsHistory: []
    };
  }
  const kpRows = db.prepare(
    "SELECT timestamp_utc, source, kp_value, status, g_scale, provenance FROM kp_history ORDER BY timestamp_utc DESC LIMIT ?"
  ).all(clampedLimit);
  const windRows = db.prepare(
    "SELECT timestamp_utc, source, speed_kms, density_cm3, bz_nt, bt_nt, provenance FROM solar_wind_history ORDER BY timestamp_utc DESC LIMIT ?"
  ).all(clampedLimit);
  const xrayRows = db.prepare(
    "SELECT timestamp_utc, satellite, energy_channel, flux_wm2, flare_class, r_scale_level, provenance FROM goes_xray_history ORDER BY timestamp_utc DESC LIMIT ?"
  ).all(clampedLimit);
  const protonRows = db.prepare(
    "SELECT timestamp_utc, satellite, energy_channel, flux_pfu, s_scale_level, provenance FROM goes_proton_history ORDER BY timestamp_utc DESC LIMIT ?"
  ).all(clampedLimit);
  const eventRows = db.prepare(
    `SELECT event_id, source, category, title, official_classification, severity_scale, severity_rank,
       start_time_utc, peak_time_utc, measured_speed_kms, kp_index, summary_note, source_url, provenance
       FROM solar_events_history ORDER BY start_time_utc DESC LIMIT ?`
  ).all(clampedLimit);
  return {
    summary: getHistorySummary(),
    kpHistory: kpRows.map((r) => ({
      timestampUtc: String(r.timestamp_utc),
      kpValue: Number(r.kp_value),
      status: r.status,
      provenance: r.provenance,
      gScale: String(r.g_scale),
      source: String(r.source)
    })),
    solarWindHistory: windRows.map((r) => ({
      timestampUtc: String(r.timestamp_utc),
      speedKms: Number(r.speed_kms),
      densityCm3: Number(r.density_cm3),
      bzNt: Number(r.bz_nt),
      btNt: Number(r.bt_nt),
      provenance: r.provenance,
      source: String(r.source)
    })),
    goesXrayHistory: xrayRows.map((r) => ({
      timestampUtc: String(r.timestamp_utc),
      satellite: Number(r.satellite),
      energyChannel: String(r.energy_channel),
      fluxWm2: Number(r.flux_wm2),
      flareClass: String(r.flare_class),
      rScaleLevel: Number(r.r_scale_level),
      provenance: r.provenance,
      source: "NOAA SWPC GOES"
    })),
    goesProtonHistory: protonRows.map((r) => ({
      timestampUtc: String(r.timestamp_utc),
      satellite: Number(r.satellite),
      energyChannel: String(r.energy_channel),
      fluxPfu: Number(r.flux_pfu),
      sScaleLevel: Number(r.s_scale_level),
      provenance: r.provenance,
      source: "NOAA SWPC GOES"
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
      peakTimeUtc: r.peak_time_utc ? String(r.peak_time_utc) : void 0,
      measuredSpeedKms: r.measured_speed_kms !== null ? Number(r.measured_speed_kms) : void 0,
      kpIndex: r.kp_index !== null ? Number(r.kp_index) : void 0,
      summaryNote: String(r.summary_note),
      sourceUrl: String(r.source_url),
      provenance: r.provenance,
      isFallback: false
    }))
  };
}
function closeHistoryStore() {
  if (dbInstance) {
    try {
      dbInstance.exec("PRAGMA wal_checkpoint(TRUNCATE);");
    } catch {
    }
    try {
      dbInstance.close();
    } catch {
    }
    dbInstance = null;
  }
}

// server/spaceWeatherService.ts
var CACHE_TTL_MS = 5 * 60 * 1e3;
var SWR_MAX_AGE_MS = 15 * 60 * 1e3;
var PRUNE_INTERVAL_MS = 60 * 60 * 1e3;
var cachedSnapshot = null;
var cachedAtMs = 0;
var lastPrunedAtMs = 0;
var inFlightSnapshotPromise = null;
function scaleLabel(category, level) {
  const names = {
    0: "Quiet / None",
    1: "Minor",
    2: "Moderate",
    3: "Strong",
    4: "Severe",
    5: "Extreme"
  };
  return `${category}${level} \xB7 ${names[level] ?? "Observed"}`;
}
function scaleEffectSummary(category, level) {
  if (level <= 0) {
    return "No storm-level disturbance reported on official NOAA Space Weather Scales.";
  }
  if (category === "R") {
    const effects2 = {
      1: "Weak or minor degradation of sunlit-side HF radio communication; low-frequency navigation signals degraded briefly.",
      2: "Limited blackout of HF radio communication on sunlit side; loss of radio contact for tens of minutes.",
      3: "Wide-area blackout of HF radio communication on sunlit side for about an hour; low-frequency navigation outage possible.",
      4: "HF radio blackout on most of sunlit side for 1\u20132 hours; minor outages on sunlit-side navigation.",
      5: "Complete HF radio blackout on entire sunlit side lasting several hours; low-frequency navigation outages for hours."
    };
    return effects2[level] ?? effects2[1];
  }
  if (category === "S") {
    const effects2 = {
      1: "Minor impacts on HF radio in polar regions; negligible biological or satellite effects.",
      2: "Small effects on HF polar propagation; infrequent single-event upsets in spacecraft memory.",
      3: "Degraded HF polar communication; elevated radiation exposure at high polar latitudes and potential star-tracker noise.",
      4: "Blackout of HF radio in polar regions; elevated satellite solar-panel degradation and memory upset risk.",
      5: "Complete polar HF blackout; high risk of spacecraft electronics upsets and solar array degradation."
    };
    return effects2[level] ?? effects2[1];
  }
  const effects = {
    1: "Weak power-grid fluctuations possible; minor impact on satellite operations; aurora visible at high latitudes.",
    2: "High-latitude power systems may experience voltage alarms; spacecraft orientation adjustments may be needed.",
    3: "Surface charging on satellites and intermittent low-frequency/HF navigation issues possible; voltage corrections required in some grids.",
    4: "Possible widespread voltage control problems in high-latitude grids; induced pipeline currents; degraded HF/GPS tracking.",
    5: "Widespread grid voltage control and transformer protection challenges possible; degraded satellite navigation and HF blackout."
  };
  return effects[level] ?? effects[1];
}
function normalizeUtcIso(raw) {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  const candidate = trimmed.includes("T") ? trimmed.endsWith("Z") || /[+-]\d{2}:?\d{2}$/.test(trimmed) ? trimmed : `${trimmed}Z` : `${trimmed.replace(" ", "T")}Z`;
  const parsed = Date.parse(candidate);
  if (Number.isNaN(parsed)) return null;
  return new Date(parsed).toISOString();
}
function finiteOrNull(v) {
  if (v === null || v === void 0 || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n > -9990 ? n : null;
}
function newestFirst(rows) {
  const keyed = rows.map((row) => ({
    row,
    ts: Date.parse(normalizeUtcIso(String(row?.time_tag ?? "")) ?? "") || 0
  }));
  keyed.sort((a, b) => b.ts - a.ts);
  return keyed.map((k) => k.row);
}
function freshnessSecondsFrom(observedAtUtc, nowIso) {
  if (!observedAtUtc) return null;
  const obsMs = Date.parse(observedAtUtc);
  const nowMs = Date.parse(nowIso);
  if (Number.isNaN(obsMs) || Number.isNaN(nowMs)) return null;
  return Math.max(0, Math.round((nowMs - obsMs) / 1e3));
}
function sanitizeHttpUrl(raw, fallback) {
  if (typeof raw !== "string" || !raw.trim()) return fallback;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : fallback;
  } catch {
    return fallback;
  }
}
function getSampleReferenceEvents() {
  return [
    {
      id: "SAMPLE-DONKI-FLR-20240514-X87",
      source: "NASA DONKI",
      category: "FLR",
      title: "Solar Flare Class X8.7 (Historical Reference Sample)",
      officialClassification: "X8.7 Solar Flare",
      severityScale: "R3 Strong",
      severityRank: 3,
      startTimeUtc: "2024-05-14T16:46:00Z",
      peakTimeUtc: "2024-05-14T16:51:00Z",
      sourceLocation: "S18W89",
      activeRegion: "AR 13664",
      summaryNote: "Historical Solar Cycle 25 reference sample from NASA DONKI archive (displayed only when live DONKI feed is unavailable).",
      sourceUrl: "https://kauai.ccmc.gsfc.nasa.gov/DONKI/",
      provenance: "SAMPLE",
      isFallback: true
    },
    {
      id: "SAMPLE-DONKI-CME-20240510-HALO",
      source: "NASA DONKI",
      category: "CME",
      title: "Earth-Directed Halo Coronal Mass Ejection (Historical Sample)",
      officialClassification: "Halo CME \xB7 1,450 km/s",
      severityScale: "CME High Speed",
      severityRank: 4,
      startTimeUtc: "2024-05-10T06:54:00Z",
      measuredSpeedKms: 1450,
      sourceLocation: "S18W17",
      activeRegion: "AR 13664",
      summaryNote: "Historical NASA DONKI Halo CME reference record preserved for educational comparison when live API feeds are unavailable.",
      sourceUrl: "https://kauai.ccmc.gsfc.nasa.gov/DONKI/",
      provenance: "SAMPLE",
      isFallback: true
    },
    {
      id: "SAMPLE-DONKI-GST-20240510-G5",
      source: "NASA DONKI",
      category: "GST",
      title: "Extreme Geomagnetic Storm Interval (Kp 9.0 Historical Sample)",
      officialClassification: "G5 Extreme Geomagnetic Storm",
      severityScale: "G5 Extreme",
      severityRank: 5,
      startTimeUtc: "2024-05-10T17:00:00Z",
      kpIndex: 9,
      summaryNote: "Historical G5 benchmark interval (labeled SAMPLE; not a live observation).",
      sourceUrl: "https://www.swpc.noaa.gov/noaa-scales-explanation",
      provenance: "SAMPLE",
      isFallback: true
    }
  ];
}
function computeAnalytics(events, kpSeries, referenceTimeUtc) {
  const classCounts = { C: 0, M: 0, X: 0, Other: 0 };
  const cmeSpeeds = [];
  for (const ev of events) {
    if (ev.category === "FLR") {
      const cls = ev.officialClassification.trim().toUpperCase();
      if (cls.startsWith("X")) classCounts.X += 1;
      else if (cls.startsWith("M")) classCounts.M += 1;
      else if (cls.startsWith("C")) classCounts.C += 1;
      else classCounts.Other += 1;
    }
    if (ev.category === "CME" && typeof ev.measuredSpeedKms === "number" && Number.isFinite(ev.measuredSpeedKms)) {
      cmeSpeeds.push(ev.measuredSpeedKms);
    }
  }
  const kpBins = {
    "Kp 0\u20132 (Quiet)": 0,
    "Kp 3\u20134 (Unsettled/Active)": 0,
    "Kp 5\u20136 (G1\u2013G2 Storm)": 0,
    "Kp 7\u20139 (G3\u2013G5 Storm)": 0
  };
  for (const kp of kpSeries) {
    if (kp.provenance !== "OBSERVED" && kp.provenance !== "STALE") continue;
    if (kp.kpValue < 3) kpBins["Kp 0\u20132 (Quiet)"] += 1;
    else if (kp.kpValue < 5) kpBins["Kp 3\u20134 (Unsettled/Active)"] += 1;
    else if (kp.kpValue < 7) kpBins["Kp 5\u20136 (G1\u2013G2 Storm)"] += 1;
    else kpBins["Kp 7\u20139 (G3\u2013G5 Storm)"] += 1;
  }
  const kp24h = computeRolling24hKpMax(kpSeries, referenceTimeUtc, ["OBSERVED", "STALE"]);
  const avgSpeed = cmeSpeeds.length > 0 ? Math.round(cmeSpeeds.reduce((acc, v) => acc + v, 0) / cmeSpeeds.length) : null;
  const peakSpeed = cmeSpeeds.length > 0 ? Math.max(...cmeSpeeds) : null;
  return {
    flareClassCounts: Object.entries(classCounts).map(([classLabel, count]) => ({ classLabel, count })),
    kpDistribution: Object.entries(kpBins).map(([rangeLabel, count]) => ({ rangeLabel, count })),
    averageCmeSpeedKms: avgSpeed,
    peakCmeSpeedKms: peakSpeed,
    maxKp24h: kp24h.maxKp24h,
    kp24hWindowStartUtc: kp24h.windowStartUtc,
    kp24hWindowEndUtc: kp24h.windowEndUtc,
    kp24hSampleCount: kp24h.sampleCount,
    totalEventsWindow: events.length,
    provenance: "DERIVED",
    methodologyNote: "Derived descriptive summary over retrieved observations (rolling 24h UTC window for Kp max). Correlations do not imply causation or local outage guarantees."
  };
}
async function fetchJsonWithRetry(url, timeoutMs = 5500, maxRetries = 2) {
  let lastError;
  const backoffs = [400, 900];
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: { Accept: "application/json", "User-Agent": "CloudDynasty-SpaceWeather/2.0" }
      });
      if (!res.ok) {
        const retryable = res.status >= 500;
        const err = new Error(`HTTP ${res.status} from ${new URL(url).hostname}`);
        err.nonRetryable = !retryable;
        if (retryable && attempt < maxRetries) {
          lastError = err;
          await new Promise((r) => setTimeout(r, backoffs[attempt] ?? 800));
          continue;
        }
        throw err;
      }
      const data = JSON.parse((await res.text()).replace(/\u0000+$/g, "").trim());
      return { data, receivedAtUtc: (/* @__PURE__ */ new Date()).toISOString() };
    } catch (err) {
      lastError = err;
      const nonRetryable = Boolean(err?.nonRetryable);
      if (!nonRetryable && attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, backoffs[attempt] ?? 800));
        continue;
      }
      throw lastError;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Upstream fetch failed");
}
function isoDateDaysAgo(days) {
  const d = new Date(Date.now() - days * 86400 * 1e3);
  return d.toISOString().slice(0, 10);
}
function buildUnavailableDataset(dataset, source, sourceUrl, label, units, fetchedAtUtc, errorMsg) {
  return {
    source,
    sourceUrl,
    dataset,
    label,
    observedAtUtc: null,
    fetchedAtUtc,
    receivedAtUtc: fetchedAtUtc,
    dataStatus: "unavailable",
    provenance: "UNAVAILABLE",
    units,
    validationStatus: "invalid",
    error: errorMsg,
    freshnessSeconds: null,
    recordCount: 0
  };
}
async function getSpaceWeatherSnapshot(forceRefresh = false) {
  const ageMs = cachedSnapshot ? Date.now() - cachedAtMs : Number.POSITIVE_INFINITY;
  if (!forceRefresh && cachedSnapshot && ageMs < CACHE_TTL_MS) {
    return {
      ...cachedSnapshot,
      dataFreshnessStatus: cachedSnapshot.dataFreshnessStatus === "fallback" ? "fallback" : "cached"
    };
  }
  if (!forceRefresh && cachedSnapshot && cachedSnapshot.dataFreshnessStatus !== "fallback" && ageMs < SWR_MAX_AGE_MS) {
    if (!inFlightSnapshotPromise) {
      inFlightSnapshotPromise = fetchAndBuildSnapshot().catch(() => cachedSnapshot).finally(() => {
        inFlightSnapshotPromise = null;
      });
    }
    return {
      ...cachedSnapshot,
      dataFreshnessStatus: "cached"
    };
  }
  if (inFlightSnapshotPromise) {
    return inFlightSnapshotPromise;
  }
  inFlightSnapshotPromise = fetchAndBuildSnapshot().finally(() => {
    inFlightSnapshotPromise = null;
  });
  return inFlightSnapshotPromise;
}
async function fetchAndBuildSnapshot() {
  const fetchedAtUtc = (/* @__PURE__ */ new Date()).toISOString();
  const nasaKey = process.env.NASA_API_KEY || "DEMO_KEY";
  const startDate = isoDateDaysAgo(21);
  const endDate = isoDateDaysAgo(0);
  const [
    scalesRes,
    kpRes,
    kpForecastRes,
    plasmaRes,
    magRes,
    xrayRes,
    protonRes,
    alertsRes,
    flrRes,
    cmeRes,
    gstRes
  ] = await Promise.allSettled([
    fetchJsonWithRetry("https://services.swpc.noaa.gov/products/noaa-scales.json"),
    fetchJsonWithRetry("https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json"),
    fetchJsonWithRetry("https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json", 3500, 0),
    fetchJsonWithRetry("https://services.swpc.noaa.gov/json/rtsw/rtsw_wind_1m.json"),
    fetchJsonWithRetry("https://services.swpc.noaa.gov/json/rtsw/rtsw_mag_1m.json"),
    fetchJsonWithRetry("https://services.swpc.noaa.gov/json/goes/primary/xrays-1-day.json"),
    fetchJsonWithRetry("https://services.swpc.noaa.gov/json/goes/primary/integral-protons-1-day.json"),
    fetchJsonWithRetry(
      "https://services.swpc.noaa.gov/products/alerts.json"
    ),
    fetchJsonWithRetry(
      `https://api.nasa.gov/DONKI/FLR?startDate=${startDate}&endDate=${endDate}&api_key=${encodeURIComponent(nasaKey)}`
    ),
    fetchJsonWithRetry(
      `https://api.nasa.gov/DONKI/CME?startDate=${startDate}&endDate=${endDate}&api_key=${encodeURIComponent(nasaKey)}`
    ),
    fetchJsonWithRetry(
      `https://api.nasa.gov/DONKI/GST?startDate=${startDate}&endDate=${endDate}&api_key=${encodeURIComponent(nasaKey)}`
    )
  ]);
  const SCALES_URL = "https://services.swpc.noaa.gov/products/noaa-scales.json";
  let scalesHealth = buildUnavailableDataset(
    "noaaScales",
    "NOAA SWPC",
    SCALES_URL,
    "NOAA R/S/G Scales",
    "Scale 0\u20135",
    fetchedAtUtc,
    scalesRes.status === "rejected" ? String(scalesRes.reason) : "Invalid scales payload"
  );
  let scales = {
    r: {
      category: "R",
      name: "Radio Blackouts",
      level: 0,
      label: "Unavailable",
      minorEffects: "Official NOAA R-scale telemetry temporarily unavailable.",
      timestampUtc: fetchedAtUtc,
      source: "NOAA SWPC",
      provenance: "UNAVAILABLE"
    },
    s: {
      category: "S",
      name: "Solar Radiation Storms",
      level: 0,
      label: "Unavailable",
      minorEffects: "Official NOAA S-scale telemetry temporarily unavailable.",
      timestampUtc: fetchedAtUtc,
      source: "NOAA SWPC",
      provenance: "UNAVAILABLE"
    },
    g: {
      category: "G",
      name: "Geomagnetic Storms",
      level: 0,
      label: "Unavailable",
      minorEffects: "Official NOAA G-scale telemetry temporarily unavailable.",
      timestampUtc: fetchedAtUtc,
      source: "NOAA SWPC",
      provenance: "UNAVAILABLE"
    }
  };
  if (scalesRes.status === "fulfilled" && scalesRes.value.data?.["0"]) {
    const curr = scalesRes.value.data["0"];
    const rawTime = typeof curr.TimeStamp === "string" ? curr.TimeStamp.replace(/Z$/i, "") : "";
    const rawStamp = curr.DateStamp && rawTime ? `${curr.DateStamp}T${rawTime}Z` : fetchedAtUtc;
    const obsIso = normalizeUtcIso(rawStamp) ?? fetchedAtUtc;
    const rLevel = parseInt(curr.R?.Scale ?? "0", 10) || 0;
    const sLevel = parseInt(curr.S?.Scale ?? "0", 10) || 0;
    const gLevel = parseInt(curr.G?.Scale ?? "0", 10) || 0;
    const freshSec = freshnessSecondsFrom(obsIso, fetchedAtUtc);
    const prov = freshSec !== null && freshSec > 3600 ? "STALE" : "OBSERVED";
    scales = {
      r: {
        category: "R",
        name: "Radio Blackouts",
        level: rLevel,
        label: scaleLabel("R", rLevel),
        minorEffects: scaleEffectSummary("R", rLevel),
        timestampUtc: obsIso,
        source: "NOAA SWPC",
        provenance: prov
      },
      s: {
        category: "S",
        name: "Solar Radiation Storms",
        level: sLevel,
        label: scaleLabel("S", sLevel),
        minorEffects: scaleEffectSummary("S", sLevel),
        timestampUtc: obsIso,
        source: "NOAA SWPC",
        provenance: prov
      },
      g: {
        category: "G",
        name: "Geomagnetic Storms",
        level: gLevel,
        label: scaleLabel("G", gLevel),
        minorEffects: scaleEffectSummary("G", gLevel),
        timestampUtc: obsIso,
        source: "NOAA SWPC",
        provenance: prov
      }
    };
    scalesHealth = {
      source: "NOAA SWPC",
      sourceUrl: SCALES_URL,
      dataset: "noaaScales",
      label: "NOAA R/S/G Scales",
      observedAtUtc: obsIso,
      fetchedAtUtc,
      receivedAtUtc: scalesRes.value.receivedAtUtc,
      dataStatus: prov === "STALE" ? "degraded" : "ok",
      provenance: prov,
      units: "NOAA Scale (0\u20135)",
      validationStatus: "valid",
      error: null,
      freshnessSeconds: freshSec,
      recordCount: 3
    };
  }
  const KP_URL = "https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json";
  let kpSeries = [];
  let kpHealth = buildUnavailableDataset(
    "noaaKp",
    "NOAA SWPC",
    KP_URL,
    "Planetary Kp Index",
    "Kp (0\u20139)",
    fetchedAtUtc,
    kpRes.status === "rejected" ? String(kpRes.reason) : "Invalid Kp payload"
  );
  if (kpRes.status === "fulfilled" && Array.isArray(kpRes.value.data) && kpRes.value.data.length > 0) {
    const parsedKp = [];
    const rows = Array.isArray(kpRes.value.data[0]) ? kpRes.value.data.slice(1) : kpRes.value.data;
    for (const row of rows.slice(-24)) {
      const rawTime = Array.isArray(row) ? row[0] : row.time_tag;
      const rawKp = Array.isArray(row) ? row[1] : row.Kp ?? row.kp_index;
      const iso = normalizeUtcIso(String(rawTime ?? ""));
      const kpNum = parseFloat(String(rawKp ?? ""));
      if (!iso || Number.isNaN(kpNum) || kpNum < 0 || kpNum > 9) continue;
      const g = kpToGScale(kpNum);
      parsedKp.push({
        timestampUtc: iso,
        kpValue: Number(kpNum.toFixed(2)),
        status: "Observed",
        provenance: "OBSERVED",
        gScale: g.label.split(" ")[0],
        source: "NOAA SWPC"
      });
    }
    if (parsedKp.length > 0) {
      parsedKp.sort((a, b) => Date.parse(a.timestampUtc) - Date.parse(b.timestampUtc));
      kpSeries = parsedKp;
      const latestObs = kpSeries[kpSeries.length - 1].timestampUtc;
      const freshSec = freshnessSecondsFrom(latestObs, fetchedAtUtc);
      const isStale = freshSec !== null && freshSec > 6 * 3600;
      if (isStale) {
        kpSeries = kpSeries.map((k) => ({ ...k, provenance: "STALE" }));
      }
      kpHealth = {
        source: "NOAA SWPC",
        sourceUrl: KP_URL,
        dataset: "noaaKp",
        label: "Planetary Kp Index",
        observedAtUtc: latestObs,
        fetchedAtUtc,
        receivedAtUtc: kpRes.value.receivedAtUtc,
        dataStatus: isStale ? "degraded" : "ok",
        provenance: isStale ? "STALE" : "OBSERVED",
        units: "Kp (0\u20139)",
        validationStatus: "valid",
        error: null,
        freshnessSeconds: freshSec,
        recordCount: kpSeries.length
      };
    }
  }
  let kpForecastSeries = [];
  if (kpForecastRes.status === "fulfilled" && Array.isArray(kpForecastRes.value.data)) {
    const parsedForecast = [];
    for (const row of kpForecastRes.value.data) {
      if (!row || typeof row !== "object") continue;
      const obsFlag = String(row.observed ?? "").toLowerCase();
      if (obsFlag !== "predicted") continue;
      const iso = normalizeUtcIso(String(row.time_tag ?? ""));
      const kpNum = parseFloat(String(row.kp ?? ""));
      if (!iso || Number.isNaN(kpNum) || kpNum < 0 || kpNum > 9) continue;
      const g = kpToGScale(kpNum);
      parsedForecast.push({
        timestampUtc: iso,
        kpValue: Number(kpNum.toFixed(2)),
        status: "Forecast",
        provenance: "FORECAST",
        gScale: g.label.split(" ")[0],
        source: "NOAA SWPC 3-Day Forecast"
      });
    }
    kpForecastSeries = parsedForecast.sort((a, b) => Date.parse(a.timestampUtc) - Date.parse(b.timestampUtc)).slice(0, 24);
  }
  const WIND_URL = "https://services.swpc.noaa.gov/json/rtsw/rtsw_wind_1m.json";
  let solarWindSeries = [];
  let solarWindHealth = buildUnavailableDataset(
    "noaaSolarWind",
    "NOAA SWPC (DSCOVR/ACE L1)",
    WIND_URL,
    "L1 Solar Wind & IMF",
    "km/s, p/cm\xB3, nT",
    fetchedAtUtc,
    plasmaRes.status === "rejected" ? String(plasmaRes.reason) : "Invalid solar wind payload"
  );
  if (plasmaRes.status === "fulfilled" && Array.isArray(plasmaRes.value.data) && plasmaRes.value.data.length > 0) {
    const magMap = /* @__PURE__ */ new Map();
    if (magRes.status === "fulfilled" && Array.isArray(magRes.value.data)) {
      for (const mRow of newestFirst(magRes.value.data).slice(0, 600)) {
        if (!mRow || typeof mRow !== "object") continue;
        const tIso = normalizeUtcIso(String(mRow.time_tag ?? ""));
        const bz = finiteOrNull(mRow.bz_gsm) ?? finiteOrNull(mRow.bz_gse);
        const bt = finiteOrNull(mRow.bt);
        if (!tIso || bz === null || bt === null) continue;
        const minuteKey = tIso.slice(0, 16);
        const existing = magMap.get(minuteKey);
        if (!existing || !existing.active && mRow.active === true) {
          magMap.set(minuteKey, {
            bz: Number(bz.toFixed(2)),
            bt: Number(bt.toFixed(2)),
            active: mRow.active === true
          });
        }
      }
    }
    const windByMinute = /* @__PURE__ */ new Map();
    for (const pRow of newestFirst(plasmaRes.value.data).slice(0, 600)) {
      if (!pRow || typeof pRow !== "object") continue;
      const iso = normalizeUtcIso(String(pRow.time_tag ?? ""));
      const speed = finiteOrNull(pRow.proton_speed);
      const density = finiteOrNull(pRow.proton_density);
      if (!iso || speed === null || density === null || speed <= 0 || density < 0) continue;
      const minuteKey = iso.slice(0, 16);
      const existing = windByMinute.get(minuteKey);
      const isActive = pRow.active === true;
      if (!existing || !existing.active && isActive) {
        const mag = magMap.get(minuteKey);
        windByMinute.set(minuteKey, {
          active: isActive,
          sample: {
            timestampUtc: iso,
            speedKms: Math.round(speed),
            densityCm3: Number(density.toFixed(2)),
            bzNt: mag ? mag.bz : 0,
            btNt: mag ? mag.bt : 0,
            provenance: "OBSERVED",
            source: `NOAA SWPC RTSW (${String(pRow.source || "L1")})`
          }
        });
      }
    }
    const chronological = Array.from(windByMinute.values()).map((v) => v.sample).sort((a, b) => Date.parse(a.timestampUtc) - Date.parse(b.timestampUtc));
    if (chronological.length > 0) {
      const recent = chronological.slice(-120);
      const sampled = [];
      const step = recent.length > 24 ? Math.floor(recent.length / 24) : 1;
      for (let i = 0; i < recent.length; i += step) {
        sampled.push(recent[i]);
      }
      if (sampled[sampled.length - 1]?.timestampUtc !== recent[recent.length - 1]?.timestampUtc) {
        sampled.push(recent[recent.length - 1]);
      }
      solarWindSeries = sampled.slice(-24);
      const latestObs = solarWindSeries[solarWindSeries.length - 1].timestampUtc;
      const freshSec = freshnessSecondsFrom(latestObs, fetchedAtUtc);
      const isStale = freshSec !== null && freshSec > 1800;
      if (isStale) {
        solarWindSeries = solarWindSeries.map((s) => ({ ...s, provenance: "STALE" }));
      }
      solarWindHealth = {
        source: "NOAA SWPC RTSW (L1)",
        sourceUrl: WIND_URL,
        dataset: "noaaSolarWind",
        label: "L1 Solar Wind & IMF",
        observedAtUtc: latestObs,
        fetchedAtUtc,
        receivedAtUtc: plasmaRes.value.receivedAtUtc,
        dataStatus: isStale || magRes.status === "rejected" ? "degraded" : "ok",
        provenance: isStale ? "STALE" : "OBSERVED",
        units: "km/s, p/cm\xB3, nT",
        validationStatus: magRes.status === "fulfilled" ? "valid" : "partial",
        error: magRes.status === "rejected" ? "IMF mag feed unavailable; plasma speed/density observed." : null,
        freshnessSeconds: freshSec,
        recordCount: solarWindSeries.length
      };
    }
  }
  const XRAY_URL = "https://services.swpc.noaa.gov/json/goes/primary/xrays-1-day.json";
  let goesXraySeries = [];
  let xrayHealth = buildUnavailableDataset(
    "noaaXray",
    "NOAA SWPC GOES Primary",
    XRAY_URL,
    "GOES X-Ray Flux (0.1\u20130.8 nm)",
    "W/m\xB2",
    fetchedAtUtc,
    xrayRes.status === "rejected" ? String(xrayRes.reason) : "Invalid GOES X-ray payload"
  );
  if (xrayRes.status === "fulfilled" && Array.isArray(xrayRes.value.data)) {
    const filtered = xrayRes.value.data.filter((row) => row.energy === "0.1-0.8nm" && typeof row.flux === "number" && Number.isFinite(row.flux) && row.flux > 0).slice(-120);
    const sampled = [];
    for (let i = 0; i < filtered.length; i++) {
      if (filtered.length > 30 && i % 5 !== 0 && i !== filtered.length - 1) continue;
      const row = filtered[i];
      const iso = normalizeUtcIso(String(row.time_tag ?? ""));
      if (!iso) continue;
      const cls = classifyXrayFlux(Number(row.flux));
      sampled.push({
        timestampUtc: iso,
        satellite: Number(row.satellite) || 18,
        fluxWm2: Number(row.flux),
        energyChannel: "0.1-0.8nm",
        flareClass: cls.flareClass,
        rScaleLevel: cls.rScaleLevel,
        provenance: "OBSERVED",
        source: `NOAA GOES-${Number(row.satellite) || 18}`
      });
    }
    if (sampled.length > 0) {
      goesXraySeries = sampled.slice(-24);
      const latestObs = goesXraySeries[goesXraySeries.length - 1].timestampUtc;
      const freshSec = freshnessSecondsFrom(latestObs, fetchedAtUtc);
      const isStale = freshSec !== null && freshSec > 1800;
      if (isStale) {
        goesXraySeries = goesXraySeries.map((x) => ({ ...x, provenance: "STALE" }));
      }
      xrayHealth = {
        source: goesXraySeries[goesXraySeries.length - 1].source,
        sourceUrl: XRAY_URL,
        dataset: "noaaXray",
        label: "GOES X-Ray Flux (0.1\u20130.8 nm)",
        observedAtUtc: latestObs,
        fetchedAtUtc,
        receivedAtUtc: xrayRes.value.receivedAtUtc,
        dataStatus: isStale ? "degraded" : "ok",
        provenance: isStale ? "STALE" : "OBSERVED",
        units: "W/m\xB2",
        validationStatus: "valid",
        error: null,
        freshnessSeconds: freshSec,
        recordCount: goesXraySeries.length
      };
    }
  }
  const PROTON_URL = "https://services.swpc.noaa.gov/json/goes/primary/integral-protons-1-day.json";
  let goesProtonSeries = [];
  let protonHealth = buildUnavailableDataset(
    "noaaProton",
    "NOAA SWPC GOES Primary",
    PROTON_URL,
    "GOES Proton Flux (>=10 MeV)",
    "pfu",
    fetchedAtUtc,
    protonRes.status === "rejected" ? String(protonRes.reason) : "Invalid GOES proton payload"
  );
  if (protonRes.status === "fulfilled" && Array.isArray(protonRes.value.data)) {
    const filtered = protonRes.value.data.filter((row) => row.energy === ">=10 MeV" && typeof row.flux === "number" && Number.isFinite(row.flux) && row.flux >= 0).slice(-120);
    const sampled = [];
    for (let i = 0; i < filtered.length; i++) {
      if (filtered.length > 30 && i % 5 !== 0 && i !== filtered.length - 1) continue;
      const row = filtered[i];
      const iso = normalizeUtcIso(String(row.time_tag ?? ""));
      if (!iso) continue;
      const cls = classifyProtonFlux(Number(row.flux));
      sampled.push({
        timestampUtc: iso,
        satellite: Number(row.satellite) || 18,
        fluxPfu: Number(Number(row.flux).toFixed(4)),
        energyChannel: ">=10 MeV",
        sScaleLevel: cls.sScaleLevel,
        provenance: "OBSERVED",
        source: `NOAA GOES-${Number(row.satellite) || 18}`
      });
    }
    if (sampled.length > 0) {
      goesProtonSeries = sampled.slice(-24);
      const latestObs = goesProtonSeries[goesProtonSeries.length - 1].timestampUtc;
      const freshSec = freshnessSecondsFrom(latestObs, fetchedAtUtc);
      const isStale = freshSec !== null && freshSec > 1800;
      if (isStale) {
        goesProtonSeries = goesProtonSeries.map((p) => ({ ...p, provenance: "STALE" }));
      }
      protonHealth = {
        source: goesProtonSeries[goesProtonSeries.length - 1].source,
        sourceUrl: PROTON_URL,
        dataset: "noaaProton",
        label: "GOES Proton Flux (>=10 MeV)",
        observedAtUtc: latestObs,
        fetchedAtUtc,
        receivedAtUtc: protonRes.value.receivedAtUtc,
        dataStatus: isStale ? "degraded" : "ok",
        provenance: isStale ? "STALE" : "OBSERVED",
        units: "pfu (p/cm\xB2\xB7s\xB7sr)",
        validationStatus: "valid",
        error: null,
        freshnessSeconds: freshSec,
        recordCount: goesProtonSeries.length
      };
    }
  }
  const collectedEvents = [];
  let donkiSuccessCount = 0;
  const donkiIssues = [];
  const describeRejection = (label, res) => {
    if (res.status === "rejected") {
      const msg = res.reason instanceof Error ? res.reason.message : String(res.reason);
      return `${label}: ${msg}`;
    }
    return `${label}: unexpected payload`;
  };
  let noaaFlareFallbackUsed = false;
  if (flrRes.status === "fulfilled" && (Array.isArray(flrRes.value.data) || flrRes.value.data === null)) {
    donkiSuccessCount++;
    const flrItems = Array.isArray(flrRes.value.data) ? flrRes.value.data : [];
    for (const item of flrItems.slice(-15)) {
      const classType = String(item.classType || "C1.0");
      const rInfo = flareClassToRScale(classType);
      const startIso = normalizeUtcIso(String(item.beginTime ?? "")) ?? fetchedAtUtc;
      const peakIso = item.peakTime ? normalizeUtcIso(String(item.peakTime)) ?? void 0 : void 0;
      collectedEvents.push({
        id: String(item.flrID || `FLR-${startIso}`),
        source: "NASA DONKI",
        category: "FLR",
        title: `Solar Flare ${classType}`,
        officialClassification: `${classType} Solar Flare`,
        severityScale: rInfo.label,
        severityRank: rInfo.rank,
        startTimeUtc: startIso,
        peakTimeUtc: peakIso,
        sourceLocation: item.sourceLocation ? String(item.sourceLocation) : void 0,
        activeRegion: item.activeRegionNum ? `AR ${item.activeRegionNum}` : void 0,
        summaryNote: String(
          item.note || `X-ray flare classification ${classType} recorded by GOES spacecraft and cataloged in NASA DONKI.`
        ).slice(0, 320),
        sourceUrl: sanitizeHttpUrl(item.link, "https://kauai.ccmc.gsfc.nasa.gov/DONKI/"),
        provenance: "OBSERVED",
        isFallback: false
      });
    }
  } else {
    donkiIssues.push(describeRejection("FLR", flrRes));
    try {
      const goesFlaresRes = await fetchJsonWithRetry(
        "https://services.swpc.noaa.gov/json/goes/primary/xray-flares-7-day.json",
        3500,
        0
      );
      if (Array.isArray(goesFlaresRes.data) && goesFlaresRes.data.length > 0) {
        noaaFlareFallbackUsed = true;
        for (const item of goesFlaresRes.data.slice(-15)) {
          const classType = String(item.max_class || item.begin_class || "B1.0");
          const rInfo = flareClassToRScale(classType);
          const startIso = normalizeUtcIso(String(item.begin_time ?? item.time_tag ?? "")) ?? fetchedAtUtc;
          const peakIso = item.max_time ? normalizeUtcIso(String(item.max_time)) ?? void 0 : void 0;
          const sat = Number(item.satellite) || 18;
          collectedEvents.push({
            id: `SWPC-GOES${sat}-FLR-${startIso}-${classType}`,
            source: "NOAA SWPC",
            category: "FLR",
            title: `Solar Flare ${classType}`,
            officialClassification: `${classType} Solar Flare`,
            severityScale: rInfo.label,
            severityRank: rInfo.rank,
            startTimeUtc: startIso,
            peakTimeUtc: peakIso,
            summaryNote: `Observed solar X-ray flare (${classType} peak) detected by NOAA GOES-${sat} primary X-ray sensor.`,
            sourceUrl: "https://www.swpc.noaa.gov/products/goes-x-ray-flux",
            provenance: "OBSERVED",
            isFallback: false
          });
        }
      }
    } catch {
    }
  }
  if (cmeRes.status === "fulfilled" && (Array.isArray(cmeRes.value.data) || cmeRes.value.data === null)) {
    donkiSuccessCount++;
    const cmeItems = Array.isArray(cmeRes.value.data) ? cmeRes.value.data : [];
    for (const item of cmeItems.slice(-15)) {
      const analysis = Array.isArray(item.cmeAnalyses) && item.cmeAnalyses.length > 0 ? item.cmeAnalyses[0] : null;
      const speed = analysis?.speed ? Math.round(Number(analysis.speed)) : void 0;
      const rank = speed ? speed >= 1500 ? 4 : speed >= 900 ? 3 : speed >= 500 ? 2 : 1 : 1;
      const startIso = normalizeUtcIso(String(item.startTime ?? "")) ?? fetchedAtUtc;
      collectedEvents.push({
        id: String(item.activityID || `CME-${startIso}`),
        source: "NASA DONKI",
        category: "CME",
        title: speed ? `Coronal Mass Ejection \xB7 ${speed} km/s` : "Coronal Mass Ejection",
        officialClassification: analysis?.type ? `Type ${analysis.type} CME` : "Coronal Mass Ejection",
        severityScale: speed ? `${speed} km/s` : "Observed CME",
        severityRank: rank,
        startTimeUtc: startIso,
        sourceLocation: item.sourceLocation ? String(item.sourceLocation) : void 0,
        activeRegion: item.activeRegionNum ? `AR ${item.activeRegionNum}` : void 0,
        measuredSpeedKms: speed,
        summaryNote: String(
          item.note || "Coronal mass ejection cataloged by NASA CCMC DONKI."
        ).slice(0, 320),
        sourceUrl: sanitizeHttpUrl(item.link, "https://kauai.ccmc.gsfc.nasa.gov/DONKI/"),
        provenance: "OBSERVED",
        isFallback: false
      });
    }
  } else {
    donkiIssues.push(describeRejection("CME", cmeRes));
  }
  if (gstRes.status === "fulfilled" && (Array.isArray(gstRes.value.data) || gstRes.value.data === null)) {
    donkiSuccessCount++;
    const gstItems = Array.isArray(gstRes.value.data) ? gstRes.value.data : [];
    for (const item of gstItems.slice(-10)) {
      const kpList = Array.isArray(item.allKpIndex) ? item.allKpIndex : [];
      const maxKp = kpList.reduce((max, k) => Math.max(max, Number(k.kpIndex) || 0), 0);
      const gInfo = kpToGScale(maxKp);
      const startIso = normalizeUtcIso(String(item.startTime ?? "")) ?? fetchedAtUtc;
      collectedEvents.push({
        id: String(item.gstID || `GST-${startIso}`),
        source: "NASA DONKI",
        category: "GST",
        title: `Geomagnetic Storm \xB7 Kp ${maxKp.toFixed(1)}`,
        officialClassification: `${gInfo.label} Geomagnetic Storm`,
        severityScale: gInfo.label,
        severityRank: gInfo.rank,
        startTimeUtc: startIso,
        kpIndex: maxKp,
        summaryNote: `Geomagnetic storm interval observed with peak planetary Kp index of ${maxKp.toFixed(1)}.`,
        sourceUrl: sanitizeHttpUrl(item.link, "https://kauai.ccmc.gsfc.nasa.gov/DONKI/"),
        provenance: "OBSERVED",
        isFallback: false
      });
    }
  } else {
    donkiIssues.push(describeRejection("GST", gstRes));
  }
  if (alertsRes.status === "fulfilled" && Array.isArray(alertsRes.value.data)) {
    for (const alert of alertsRes.value.data.slice(0, 4)) {
      const firstLine = (alert.message || "").split("\n").find((l) => l.includes("SUMMARY:") || l.includes("WARNING:") || l.includes("WATCH:") || l.includes("ALERT:")) || "NOAA SWPC Official Bulletin";
      const iso = normalizeUtcIso(String(alert.issue_datetime ?? "")) ?? fetchedAtUtc;
      collectedEvents.push({
        id: `SWPC-${alert.product_id}-${iso}`,
        source: "NOAA SWPC",
        category: "ALERT",
        title: firstLine.replace(/^(SUMMARY|WARNING|WATCH|ALERT):\s*/i, "").slice(0, 72) || "NOAA SWPC Bulletin",
        officialClassification: `Product ${alert.product_id}`,
        severityScale: "Official Bulletin",
        severityRank: 2,
        startTimeUtc: iso,
        summaryNote: (alert.message || "").replace(/\s+/g, " ").trim().slice(0, 320),
        sourceUrl: "https://www.swpc.noaa.gov/products/alerts-watches-and-warnings",
        provenance: "FORECAST",
        isFallback: false
      });
    }
  }
  const donkiEventsOk = donkiSuccessCount > 0;
  const seenIds = /* @__PURE__ */ new Set();
  const baseEvents = donkiEventsOk ? collectedEvents : collectedEvents.length > 0 ? [...collectedEvents, ...getSampleReferenceEvents()] : getSampleReferenceEvents();
  const finalEvents = baseEvents.filter((ev) => {
    if (seenIds.has(ev.id)) return false;
    seenIds.add(ev.id);
    return true;
  }).sort((a, b) => Date.parse(b.startTimeUtc) - Date.parse(a.startTimeUtc)).slice(0, 24);
  const donkiRateLimited = [flrRes, cmeRes, gstRes].some(
    (r) => r.status === "rejected" && String(r.reason).includes("429")
  );
  const donkiErrorReason = donkiRateLimited ? 'Upstream NASA DONKI notice ("External api.nasa.gov HTTP 429 rate-limit \u2014 not an application error"): configure NASA_API_KEY for dedicated quota. Historical reference events labeled SAMPLE shown.' : donkiIssues.length > 0 ? `Upstream NASA DONKI notice ("External NASA CCMC / api.nasa.gov upstream unavailable \u2014 not an application error": ${donkiIssues.join("; ")}): displaying historical reference events labeled SAMPLE.` : 'Upstream NASA DONKI notice ("External NASA CCMC / api.nasa.gov upstream unavailable \u2014 not an application error"): displaying historical reference events labeled SAMPLE.';
  const DONKI_URL = "https://kauai.ccmc.gsfc.nasa.gov/DONKI/";
  const donkiLatestObs = finalEvents.find((e) => !e.isFallback)?.startTimeUtc ?? null;
  const donkiHealth = donkiEventsOk ? {
    source: "NASA CCMC DONKI",
    sourceUrl: DONKI_URL,
    dataset: "nasaDonki",
    label: "NASA DONKI (FLR / CME / GST)",
    observedAtUtc: donkiLatestObs,
    fetchedAtUtc,
    receivedAtUtc: fetchedAtUtc,
    dataStatus: donkiSuccessCount === 3 ? "ok" : "degraded",
    provenance: "OBSERVED",
    units: "Event Catalog",
    validationStatus: donkiSuccessCount === 3 ? "valid" : "partial",
    error: donkiSuccessCount < 3 ? `Upstream NASA DONKI notice ("External NASA CCMC / api.nasa.gov server issue \u2014 not an application error"): Partial feeds succeeded (${donkiSuccessCount}/3${donkiIssues.length ? ` \xB7 ${donkiIssues.join("; ")}` : ""})${noaaFlareFallbackUsed ? ". Live solar flares supplemented from NOAA GOES 7-day catalog." : "."}` : null,
    freshnessSeconds: freshnessSecondsFrom(donkiLatestObs, fetchedAtUtc),
    recordCount: finalEvents.filter((e) => e.source === "NASA DONKI" && !e.isFallback).length
  } : {
    ...buildUnavailableDataset(
      "nasaDonki",
      "NASA CCMC DONKI",
      DONKI_URL,
      "NASA DONKI (FLR / CME / GST)",
      "Event Catalog",
      fetchedAtUtc,
      donkiErrorReason
    ),
    provenance: "SAMPLE",
    dataStatus: "degraded",
    recordCount: finalEvents.filter((e) => e.isFallback).length
  };
  const datasets = {
    noaaScales: scalesHealth,
    noaaKp: kpHealth,
    noaaSolarWind: solarWindHealth,
    noaaXray: xrayHealth,
    noaaProton: protonHealth,
    nasaDonki: donkiHealth
  };
  const okCount = Object.values(datasets).filter((d) => d.dataStatus === "ok").length;
  const anyObserved = Object.values(datasets).some((d) => d.provenance === "OBSERVED" || d.provenance === "STALE");
  const dataFreshnessStatus = okCount === 6 ? "live" : anyObserved ? "partial" : "fallback";
  const snapshot = {
    fetchedAtUtc,
    dataFreshnessStatus,
    datasets,
    scales,
    latestSolarWind: solarWindSeries.length > 0 ? solarWindSeries[solarWindSeries.length - 1] : null,
    solarWindSeries,
    kpSeries,
    kpForecastSeries,
    latestGoesXray: goesXraySeries.length > 0 ? goesXraySeries[goesXraySeries.length - 1] : null,
    goesXraySeries,
    latestGoesProton: goesProtonSeries.length > 0 ? goesProtonSeries[goesProtonSeries.length - 1] : null,
    goesProtonSeries,
    events: finalEvents,
    analytics: computeAnalytics(finalEvents, kpSeries, fetchedAtUtc)
  };
  persistObservedSnapshot(snapshot);
  const nowMs = Date.now();
  if (nowMs - lastPrunedAtMs >= PRUNE_INTERVAL_MS) {
    pruneHistoryRetention();
    lastPrunedAtMs = nowMs;
  }
  snapshot.historySummary = getHistorySummary();
  cachedSnapshot = snapshot;
  cachedAtMs = Date.now();
  return snapshot;
}

// server/geminiExplainer.ts
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
var DEFAULT_GEMINI_MODEL = "gemini-4-hydrogen";
var FREE_GEMINI_CASCADE = [
  "gemini-4-hydrogen",
  "gemini-3.1-flash-lite",
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite"
];
var ALLOWED_GEMINI_MODELS = /* @__PURE__ */ new Set([
  ...FREE_GEMINI_CASCADE,
  "gemini-4-neon",
  "gemini-4-argon",
  "gemini-4-carbon",
  "gemini-2.5-pro"
]);
var DEPRECATED_GEMINI_PATTERN = /^(models\/)?gemini-(1\.0|1\.5|2\.0)(-|$)|^(models\/)?gemini-pro(-vision)?$/i;
var OPENAI_FREE_PROVIDERS = [
  {
    id: "groq",
    label: "Groq Free LPU",
    endpoint: "https://api.groq.com/openai/v1/chat/completions",
    envKey: "GROQ_API_KEY",
    models: [
      "llama-3.3-70b-versatile",
      "llama-3.1-8b-instant",
      "openai/gpt-oss-120b",
      "openai/gpt-oss-20b",
      "qwen/qwen3.8-27b"
    ]
  },
  {
    id: "cerebras",
    label: "Cerebras Free",
    endpoint: "https://api.cerebras.ai/v1/chat/completions",
    envKey: "CEREBRAS_API_KEY",
    models: ["llama-3.3-70b", "llama3.1-8b"]
  },
  {
    id: "openrouter",
    label: "OpenRouter Free",
    endpoint: "https://openrouter.ai/api/v1/chat/completions",
    envKey: "OPENROUTER_API_KEY",
    models: [
      "openrouter/free",
      "meta-llama/llama-3.3-70b-instruct:free",
      "qwen/qwen-2.5-72b-instruct:free",
      "mistralai/mistral-small-3.1-24b-instruct:free"
    ]
  },
  {
    id: "github-models",
    label: "GitHub Models Free",
    endpoint: "https://models.inference.ai.azure.com/chat/completions",
    envKey: "GITHUB_MODELS_TOKEN",
    models: ["gpt-4o-mini", "Meta-Llama-3.1-70B-Instruct"]
  },
  {
    id: "openai",
    label: "OpenAI Compatible",
    endpoint: "https://api.openai.com/v1/chat/completions",
    envKey: "OPENAI_API_KEY",
    models: ["gpt-4o-mini"]
  }
];
var SYSTEM_INSTRUCTION = `You are the Cloud Dynasty Space Science & Responsible AI Explanation Engine (Team 01 & Team 04).
Translate verified NASA DONKI and NOAA SWPC space-weather measurements into concise, accurate explanations.

STRICT SCIENTIFIC & RESPONSIBLE-AI GUARDRAILS:
1. NEVER invent NOAA alert levels, Kp values, X-ray flare classes, proton pfu, CME speeds, or UTC timestamps. Cite ONLY facts present in the supplied context.
2. Distinguish clearly between observed measurements, official NOAA scales, and scientific interpretation.
3. If any dataset is marked UNAVAILABLE, STALE, or SAMPLE, explicitly disclose that limitation.
4. NEVER predict localized city power blackouts, specific device GPS failures, or biological hazards for surface populations.
5. Output ONLY valid JSON matching the exact schema.`;
var TECH_IMPACT_PROPERTIES = {
  statusLevel: {
    type: Type.STRING,
    description: "One of: Minimal, Low, Moderate, Elevated, High"
  },
  explanation: {
    type: Type.STRING,
    description: "Concise 1-2 sentence scientific explanation."
  },
  operationalNote: {
    type: Type.STRING,
    description: "Brief scope note without unsupported outage predictions."
  }
};
var CACHE_TTL_MS2 = 3e5;
var MAX_CACHE_ENTRIES = 100;
var explanationCache = /* @__PURE__ */ new Map();
var inFlightExplanations = /* @__PURE__ */ new Map();
var cooldownUntilMs = /* @__PURE__ */ new Map();
var cachedAiClient = null;
function getGeminiClient(apiKey) {
  if (cachedAiClient && cachedAiClient.apiKey === apiKey) {
    return cachedAiClient.client;
  }
  const client = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } }
  });
  cachedAiClient = { apiKey, client };
  return client;
}
function setBoundedCache(key, value) {
  const now = Date.now();
  for (const [k, entry] of explanationCache) {
    if (entry.expiresAtMs <= now) explanationCache.delete(k);
  }
  if (explanationCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = explanationCache.keys().next().value;
    if (oldestKey) explanationCache.delete(oldestKey);
  }
  explanationCache.set(key, { expiresAtMs: now + CACHE_TTL_MS2, value });
}
function isTargetCoolingDown(key) {
  const until = cooldownUntilMs.get(key);
  if (!until) return false;
  if (Date.now() >= until) {
    cooldownUntilMs.delete(key);
    return false;
  }
  return true;
}
function setTargetCooldown(key, ms) {
  const now = Date.now();
  for (const [k, until] of cooldownUntilMs) {
    if (now >= until) cooldownUntilMs.delete(k);
  }
  cooldownUntilMs.set(key, now + ms);
}
function resolveConfiguredGeminiModel() {
  const configured = (process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL).trim();
  if (DEPRECATED_GEMINI_PATTERN.test(configured)) {
    return {
      model: configured,
      valid: false,
      reason: `Configured GEMINI_MODEL "${configured}" uses a deprecated Gemini model series; migrate to ${DEFAULT_GEMINI_MODEL}.`
    };
  }
  if (!ALLOWED_GEMINI_MODELS.has(configured)) {
    return {
      model: configured,
      valid: false,
      reason: `Configured GEMINI_MODEL "${configured}" is not in the supported allowlist (${Array.from(ALLOWED_GEMINI_MODELS).join(", ")}).`
    };
  }
  return { model: configured, valid: true };
}
function buildGeminiCandidateList(primaryModel) {
  const ordered = [primaryModel, ...FREE_GEMINI_CASCADE];
  return Array.from(new Set(ordered));
}
function validateSafeOpenAiEndpoint(rawUrl, defaultUrl) {
  if (!rawUrl || !rawUrl.trim()) return defaultUrl;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:") return defaultUrl;
    const host = parsed.hostname.toLowerCase();
    if (host === "localhost" || host === "127.0.0.1" || host === "0.0.0.0" || host === "::1" || host.startsWith("10.") || host.startsWith("192.168.") || host.startsWith("169.254.") || /^172\.(1[6-9]|2\d|3[01])\./.test(host)) {
      return defaultUrl;
    }
    return parsed.toString();
  } catch {
    return defaultUrl;
  }
}
function resolveConfiguredOpenAiTargets(env = process.env) {
  const targets = [];
  for (const provider of OPENAI_FREE_PROVIDERS) {
    const key = (env[provider.envKey] || "").trim();
    if (!key || /^MY_/i.test(key)) continue;
    const endpoint = provider.id === "openai" ? validateSafeOpenAiEndpoint(env.OPENAI_BASE_URL, provider.endpoint) : provider.endpoint;
    const models = provider.id === "openai" && env.OPENAI_MODEL?.trim() ? Array.from(/* @__PURE__ */ new Set([env.OPENAI_MODEL.trim(), ...provider.models])) : provider.models;
    for (const model of models) {
      targets.push({
        providerId: provider.id,
        providerLabel: provider.label,
        endpoint,
        apiKey: key,
        model
      });
    }
  }
  return targets;
}
function extractJsonObjectText(raw) {
  const withoutThink = raw.replace(/<think>[\s\S]*?<\/think>/gi, "");
  const trimmed = withoutThink.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const firstBrace = candidate.indexOf("{");
  const lastBrace = candidate.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return candidate.slice(firstBrace, lastBrace + 1);
  }
  return candidate;
}
function buildVerifiedFallback(event, snapshot, question, aiNotice, meta) {
  const targetTitle = event ? event.title : `Current Space Weather Conditions (R${snapshot.scales.r.level} \xB7 S${snapshot.scales.s.level} \xB7 G${snapshot.scales.g.level})`;
  const rank = event ? event.severityRank : Math.max(snapshot.scales.r.level, snapshot.scales.s.level, snapshot.scales.g.level);
  const impactLevel = rank >= 4 ? "High" : rank === 3 ? "Elevated" : rank === 2 ? "Moderate" : rank === 1 ? "Low" : "Minimal";
  const isFlare = event?.category === "FLR";
  const isCme = event?.category === "CME";
  const isGst = event?.category === "GST";
  const windLine = snapshot.latestSolarWind ? `L1 Solar Wind (${snapshot.latestSolarWind.provenance}): ${snapshot.latestSolarWind.speedKms} km/s, density ${snapshot.latestSolarWind.densityCm3} p/cm\xB3, IMF Bz ${snapshot.latestSolarWind.bzNt} nT.` : "L1 Solar Wind telemetry currently unavailable.";
  const xrayLine = snapshot.latestGoesXray ? `GOES X-Ray (${snapshot.latestGoesXray.provenance}): ${snapshot.latestGoesXray.flareClass} (${snapshot.latestGoesXray.fluxWm2.toExponential(2)} W/m\xB2).` : "GOES X-Ray flux unavailable.";
  const protonLine = snapshot.latestGoesProton ? `GOES >=10 MeV Protons (${snapshot.latestGoesProton.provenance}): ${snapshot.latestGoesProton.fluxPfu} pfu.` : "GOES >=10 MeV proton flux unavailable.";
  const staleOrMissingNotes = [];
  for (const ds of Object.values(snapshot.datasets)) {
    if (ds.provenance === "UNAVAILABLE" || ds.provenance === "STALE" || ds.provenance === "SAMPLE") {
      staleOrMissingNotes.push(`${ds.label}: ${ds.provenance}`);
    }
  }
  const forecastSeries = snapshot.kpForecastSeries ?? [];
  const peakForecast = forecastSeries.length > 0 ? forecastSeries.reduce((best, item) => item.kpValue > best.kpValue ? item : best, forecastSeries[0]) : null;
  const forecastLine = peakForecast ? ` Official NOAA 3-Day Forecast (${peakForecast.provenance}): peak Kp ${peakForecast.kpValue.toFixed(1)} (${peakForecast.gScale}) near ${peakForecast.timestampUtc}.` : "";
  return {
    mode: "verified-fallback",
    provider: "NOAA/NASA Knowledge Base",
    model: "NOAA/NASA Verified Knowledge Base",
    latencyMs: meta?.latencyMs,
    cacheHit: false,
    switchTrace: meta?.switchTrace,
    aiNotice,
    generatedAtUtc: (/* @__PURE__ */ new Date()).toISOString(),
    eventTitle: targetTitle,
    plainLanguageSummary: event ? `${event.officialClassification} (${event.provenance}) cataloged by ${event.source} at ${event.startTimeUtc}. ${event.summaryNote}${question ? ` Regarding "${question.slice(0, 120)}": ` : " "}Space weather reflects natural solar energy releases interacting with Earth\u2019s upper atmosphere and magnetic field.` : `NOAA Space Weather Scales are R${snapshot.scales.r.level} (${snapshot.scales.r.provenance}), S${snapshot.scales.s.level} (${snapshot.scales.s.provenance}), and G${snapshot.scales.g.level} (${snapshot.scales.g.provenance}). ${windLine}`,
    scientificMechanism: isFlare ? "A solar flare is an intense burst of electromagnetic radiation (X-rays and extreme ultraviolet light) from magnetic reconnection near sunspots. Photons reach Earth in ~8.3 minutes and temporarily increase ionization in the sunlit D-layer of Earth\u2019s ionosphere." : isCme ? "A Coronal Mass Ejection (CME) expels magnetized solar plasma into interplanetary space. When Earth-directed and carrying a southward interplanetary magnetic field (negative Bz), it couples with Earth\u2019s magnetosphere over 15\u201372 hours." : isGst ? "A geomagnetic storm occurs when enhanced solar wind momentum and southward magnetic fields transfer energy into Earth\u2019s magnetosphere, driving ring currents, auroral oval expansion, and ionospheric disturbances." : "Continuous solar wind plasma streams outward from the solar corona and interacts with Earth\u2019s dipole magnetosphere, modulated by solar flares, CMEs, and high-speed coronal hole streams.",
    observedVsForecast: event ? `Record (${event.provenance}): ${event.source} cataloged ${event.officialClassification} at ${event.startTimeUtc}${event.measuredSpeedKms ? ` with measured speed ${event.measuredSpeedKms} km/s` : ""}${event.kpIndex !== void 0 ? ` and Kp ${event.kpIndex.toFixed(1)}` : ""}. Official Scale Context: ${event.severityScale}. Current Telemetry: ${windLine} ${xrayLine} ${protonLine}${forecastLine}` : `Telemetry Snapshot: ${windLine} ${xrayLine} ${protonLine} Official NOAA Scales: R${snapshot.scales.r.level}, S${snapshot.scales.s.level}, G${snapshot.scales.g.level}.${forecastLine}`,
    technologyImpacts: {
      hfRadio: {
        statusLevel: isFlare && rank >= 1 ? impactLevel : snapshot.scales.r.level >= 1 ? "Low" : "Minimal",
        explanation: "High-frequency (3\u201330 MHz) skywave radio depends on stable ionospheric reflection. Solar X-ray flares absorb HF waves on Earth\u2019s sunlit side, while polar cap absorption or storms disturb high-latitude paths.",
        operationalNote: snapshot.scales.r.minorEffects
      },
      gpsGnss: {
        statusLevel: rank >= 3 ? "Elevated" : rank >= 2 ? "Moderate" : "Minimal",
        explanation: "GNSS signals traverse the ionosphere, where storm-driven electron density gradients can introduce scintillation and timing-delay errors in single-frequency receivers.",
        operationalNote: "Multi-frequency receivers and augmentation services mitigate most ionospheric range delays during minor to moderate activity."
      },
      satelliteOps: {
        statusLevel: isCme || isGst ? impactLevel : snapshot.scales.s.level >= 1 ? "Moderate" : "Minimal",
        explanation: "Elevated upper-atmospheric heating during storms increases orbital drag on Low Earth Orbit (LEO) spacecraft, while energetic protons can cause surface charging or single-event logic upsets.",
        operationalNote: "Spacecraft operators monitor NOAA S and G scales to schedule drag-compensation maneuvers and safe-mode protections."
      },
      powerGrid: {
        statusLevel: isGst && rank >= 1 ? impactLevel : snapshot.scales.g.level >= 2 ? "Low" : "Minimal",
        explanation: "Rapid geomagnetic field variations (dB/dt) induce low-frequency Geomagnetically Induced Currents (GICs) along long high-voltage transmission lines, primarily at higher geomagnetic latitudes.",
        operationalNote: snapshot.scales.g.minorEffects
      }
    },
    uncertaintyAndLimits: (staleOrMissingNotes.length > 0 ? `Dataset Caveats: ${staleOrMissingNotes.join("; ")}. ` : "") + "Local infrastructure resilience varies by latitude, grid topology, and engineering mitigations. This summary does not predict localized power outages, device failures, or surface health hazards.",
    sourcesCited: [
      "NOAA Space Weather Prediction Center \u2014 Space Weather Scales & GOES Telemetry",
      "NASA CCMC DONKI \u2014 Space Weather Database Of Notifications, Knowledge, Information"
    ]
  };
}
var VALID_LEVELS = /* @__PURE__ */ new Set(["Minimal", "Low", "Moderate", "Elevated", "High"]);
function validateAiPayload(parsed) {
  if (!parsed || typeof parsed !== "object") return false;
  if (typeof parsed.eventTitle !== "string" || !parsed.eventTitle.trim()) return false;
  if (typeof parsed.plainLanguageSummary !== "string" || parsed.plainLanguageSummary.trim().length < 15) return false;
  if (typeof parsed.scientificMechanism !== "string" || parsed.scientificMechanism.trim().length < 15) return false;
  if (typeof parsed.observedVsForecast !== "string" || parsed.observedVsForecast.trim().length < 15) return false;
  if (typeof parsed.uncertaintyAndLimits !== "string" || parsed.uncertaintyAndLimits.trim().length < 10) return false;
  const ti = parsed.technologyImpacts;
  if (!ti || typeof ti !== "object") return false;
  for (const key of ["hfRadio", "gpsGnss", "satelliteOps", "powerGrid"]) {
    const dom = ti[key];
    if (!dom || typeof dom !== "object") return false;
    if (!VALID_LEVELS.has(dom.statusLevel)) return false;
    if (typeof dom.explanation !== "string" || !dom.explanation.trim()) return false;
    if (typeof dom.operationalNote !== "string" || !dom.operationalNote.trim()) return false;
  }
  return true;
}
function buildCompactContext(event, snapshot, question, audienceLevel) {
  return {
    audienceLevel,
    question: question || null,
    event: event ? {
      id: event.id,
      source: event.source,
      category: event.category,
      title: event.title,
      classification: event.officialClassification,
      scale: event.severityScale,
      startUtc: event.startTimeUtc,
      speedKms: event.measuredSpeedKms,
      kp: event.kpIndex,
      provenance: event.provenance,
      note: event.summaryNote
    } : null,
    scales: {
      R: `${snapshot.scales.r.label} (${snapshot.scales.r.provenance})`,
      S: `${snapshot.scales.s.label} (${snapshot.scales.s.provenance})`,
      G: `${snapshot.scales.g.label} (${snapshot.scales.g.provenance})`
    },
    wind: snapshot.latestSolarWind ? {
      utc: snapshot.latestSolarWind.timestampUtc,
      kms: snapshot.latestSolarWind.speedKms,
      cm3: snapshot.latestSolarWind.densityCm3,
      bz: snapshot.latestSolarWind.bzNt,
      provenance: snapshot.latestSolarWind.provenance
    } : null,
    xray: snapshot.latestGoesXray ? {
      utc: snapshot.latestGoesXray.timestampUtc,
      class: snapshot.latestGoesXray.flareClass,
      wm2: snapshot.latestGoesXray.fluxWm2,
      provenance: snapshot.latestGoesXray.provenance
    } : null,
    proton: snapshot.latestGoesProton ? {
      utc: snapshot.latestGoesProton.timestampUtc,
      pfu: snapshot.latestGoesProton.fluxPfu,
      provenance: snapshot.latestGoesProton.provenance
    } : null,
    kpForecast: snapshot.kpForecastSeries && snapshot.kpForecastSeries.length > 0 ? (() => {
      const peak = snapshot.kpForecastSeries.reduce(
        (best, item) => item.kpValue > best.kpValue ? item : best,
        snapshot.kpForecastSeries[0]
      );
      return {
        windowCount: snapshot.kpForecastSeries.length,
        peakKp: peak.kpValue,
        peakGScale: peak.gScale,
        peakUtc: peak.timestampUtc,
        provenance: peak.provenance
      };
    })() : null,
    datasets: Object.fromEntries(
      Object.entries(snapshot.datasets).map(([k, v]) => [k, `${v.provenance}:${v.dataStatus}`])
    ),
    freshness: snapshot.dataFreshnessStatus
  };
}
function resolveThinkingLevel(model, audienceLevel) {
  if (model === "gemini-3.1-flash-lite") {
    return audienceLevel === "advanced" ? ThinkingLevel.LOW : ThinkingLevel.MINIMAL;
  }
  if (model === "gemini-4-hydrogen" || model === "gemini-4-neon") {
    return audienceLevel === "advanced" ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW;
  }
  return void 0;
}
async function callOpenAiCompatibleJson(params) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs);
  try {
    const body = {
      model: params.model,
      messages: [
        { role: "system", content: SYSTEM_INSTRUCTION },
        {
          role: "user",
          content: params.prompt + '\nReturn ONLY valid JSON with keys: eventTitle (string), plainLanguageSummary (string), scientificMechanism (string), observedVsForecast (string), technologyImpacts { hfRadio, gpsGnss, satelliteOps, powerGrid } where EACH technologyImpacts entry is an object { "statusLevel": "Minimal" | "Low" | "Moderate" | "Elevated" | "High", "explanation": string, "operationalNote": string }, uncertaintyAndLimits (string), sourcesCited (string[]).'
        }
      ],
      temperature: 0.2
    };
    if (params.useResponseFormat) {
      body.response_format = { type: "json_object" };
    }
    const headers = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${params.apiKey}`
    };
    if (params.endpoint.includes("openrouter.ai")) {
      headers["X-Title"] = "Cloud Dynasty Space Weather Observatory";
    }
    const res = await params.fetchImpl(params.endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: controller.signal
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      const error = new Error(`HTTP ${res.status}${errText ? `: ${errText.slice(0, 120)}` : ""}`);
      error.statusCode = res.status;
      throw error;
    }
    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content.trim()) {
      throw new Error("Empty completion content");
    }
    return JSON.parse(extractJsonObjectText(content));
  } finally {
    clearTimeout(timer);
  }
}
async function generateSpaceWeatherExplanation(params) {
  const {
    event,
    snapshot,
    question,
    audienceLevel = "beginner",
    providerPreference = "auto",
    fetchImpl = fetch,
    geminiRunner
  } = params;
  const startedAt = Date.now();
  const cacheKey = JSON.stringify([
    providerPreference,
    audienceLevel,
    event?.id ?? null,
    question?.trim().toLowerCase() ?? null,
    snapshot.fetchedAtUtc
  ]);
  const cached = explanationCache.get(cacheKey);
  if (cached && cached.expiresAtMs > Date.now()) {
    return {
      ...cached.value,
      cacheHit: true,
      latencyMs: Date.now() - startedAt
    };
  }
  const canCoalesce = !geminiRunner && fetchImpl === fetch;
  if (canCoalesce) {
    const existing = inFlightExplanations.get(cacheKey);
    if (existing) {
      return existing;
    }
  }
  const runPromise = executeExplanation({
    event,
    snapshot,
    question,
    audienceLevel,
    providerPreference,
    fetchImpl,
    geminiRunner,
    cacheKey,
    startedAt
  });
  if (canCoalesce) {
    inFlightExplanations.set(cacheKey, runPromise);
    runPromise.finally(() => inFlightExplanations.delete(cacheKey));
  }
  return runPromise;
}
async function executeExplanation(params) {
  const {
    event,
    snapshot,
    question,
    audienceLevel,
    providerPreference,
    fetchImpl,
    geminiRunner,
    cacheKey,
    startedAt
  } = params;
  const compactContext = buildCompactContext(event, snapshot, question, audienceLevel);
  const prompt = `Generate a grounded ${audienceLevel}-level space-weather briefing JSON from this telemetry:
${JSON.stringify(compactContext)}`;
  const switchTrace = [];
  const errors = [];
  const geminiKey = (process.env.GEMINI_API_KEY || "").trim();
  const allowGemini = providerPreference === "auto" || providerPreference === "gemini";
  const modelResolution = resolveConfiguredGeminiModel();
  if (allowGemini && !modelResolution.valid && !geminiRunner) {
    errors.push(modelResolution.reason || "Invalid GEMINI_MODEL");
    switchTrace.push(`gemini:${modelResolution.model} -> rejected (deprecated/unsupported)`);
  }
  const hasValidGeminiKey = Boolean(geminiKey && geminiKey !== "MY_GEMINI_API_KEY");
  if (allowGemini && modelResolution.valid && (hasValidGeminiKey || geminiRunner) && !isTargetCoolingDown("provider:gemini")) {
    const ai = geminiRunner ? null : getGeminiClient(geminiKey);
    const candidates = buildGeminiCandidateList(modelResolution.model);
    for (const candidateModel of candidates) {
      const targetKey = `gemini:${candidateModel}`;
      if (isTargetCoolingDown(targetKey)) {
        switchTrace.push(`${targetKey} -> skipped (cooldown)`);
        continue;
      }
      try {
        const thinkingLevel = resolveThinkingLevel(candidateModel, audienceLevel);
        let parsed;
        if (geminiRunner) {
          parsed = await geminiRunner(candidateModel, prompt, thinkingLevel);
        } else if (ai) {
          let timeoutHandle;
          try {
            const response = await Promise.race([
              ai.models.generateContent({
                model: candidateModel,
                contents: prompt,
                config: {
                  systemInstruction: SYSTEM_INSTRUCTION,
                  responseMimeType: "application/json",
                  ...thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {},
                  responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                      eventTitle: { type: Type.STRING },
                      plainLanguageSummary: { type: Type.STRING },
                      scientificMechanism: { type: Type.STRING },
                      observedVsForecast: { type: Type.STRING },
                      technologyImpacts: {
                        type: Type.OBJECT,
                        properties: {
                          hfRadio: { type: Type.OBJECT, properties: TECH_IMPACT_PROPERTIES },
                          gpsGnss: { type: Type.OBJECT, properties: TECH_IMPACT_PROPERTIES },
                          satelliteOps: { type: Type.OBJECT, properties: TECH_IMPACT_PROPERTIES },
                          powerGrid: { type: Type.OBJECT, properties: TECH_IMPACT_PROPERTIES }
                        }
                      },
                      uncertaintyAndLimits: { type: Type.STRING },
                      sourcesCited: { type: Type.ARRAY, items: { type: Type.STRING } }
                    }
                  }
                }
              }),
              new Promise((_, reject) => {
                timeoutHandle = setTimeout(() => reject(new Error("Timeout after 9000ms")), 9e3);
              })
            ]);
            parsed = JSON.parse(extractJsonObjectText(response.text ?? "{}"));
          } finally {
            if (timeoutHandle) clearTimeout(timeoutHandle);
          }
        }
        if (!validateAiPayload(parsed)) {
          throw new Error("Schema validation failed");
        }
        switchTrace.push(`${targetKey} -> 200 OK`);
        const result = {
          mode: "gemini",
          provider: "Google Gemini",
          model: candidateModel,
          latencyMs: Date.now() - startedAt,
          cacheHit: false,
          switchTrace,
          generatedAtUtc: (/* @__PURE__ */ new Date()).toISOString(),
          eventTitle: parsed.eventTitle,
          plainLanguageSummary: parsed.plainLanguageSummary,
          scientificMechanism: parsed.scientificMechanism,
          observedVsForecast: parsed.observedVsForecast,
          technologyImpacts: parsed.technologyImpacts,
          uncertaintyAndLimits: parsed.uncertaintyAndLimits,
          sourcesCited: Array.isArray(parsed.sourcesCited) && parsed.sourcesCited.length > 0 ? parsed.sourcesCited : ["NASA CCMC DONKI", "NOAA Space Weather Prediction Center"]
        };
        setBoundedCache(cacheKey, result);
        return result;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Gemini call error";
        errors.push(`${candidateModel}: ${msg}`);
        if (/API_KEY_INVALID|PERMISSION_DENIED|\b(401|403)\b/i.test(msg)) {
          setTargetCooldown("provider:gemini", 3e5);
          switchTrace.push(`${targetKey} -> auth error (switched provider)`);
          break;
        }
        if (/RESOURCE_EXHAUSTED|\b429\b/i.test(msg)) {
          setTargetCooldown(targetKey, 6e4);
          switchTrace.push(`${targetKey} -> 429 quota (switched model)`);
          continue;
        }
        if (/NOT_FOUND|\b404\b/i.test(msg)) {
          setTargetCooldown(targetKey, 3e5);
          switchTrace.push(`${targetKey} -> 404 unavailable (switched model)`);
          continue;
        }
        switchTrace.push(`${targetKey} -> transient error (switched model)`);
      }
    }
  } else if (allowGemini && !hasValidGeminiKey && !geminiRunner) {
    switchTrace.push("gemini -> skipped (GEMINI_API_KEY unset)");
  }
  const allowOpenAi = providerPreference === "auto" || providerPreference === "openai-free";
  const openAiTargets = allowOpenAi ? resolveConfiguredOpenAiTargets() : [];
  if (allowOpenAi && openAiTargets.length === 0) {
    switchTrace.push("openai-free -> skipped (no GROQ/CEREBRAS/OPENROUTER/GITHUB/OPENAI key set)");
  }
  for (const target of openAiTargets) {
    const providerCoolKey = `provider:${target.providerId}`;
    const modelCoolKey = `${target.providerId}:${target.model}`;
    if (isTargetCoolingDown(providerCoolKey) || isTargetCoolingDown(modelCoolKey)) {
      switchTrace.push(`${modelCoolKey} -> skipped (cooldown)`);
      continue;
    }
    try {
      let parsed;
      try {
        parsed = await callOpenAiCompatibleJson({
          endpoint: target.endpoint,
          apiKey: target.apiKey,
          model: target.model,
          prompt,
          useResponseFormat: true,
          timeoutMs: 9e3,
          fetchImpl
        });
      } catch (innerErr) {
        const statusCode = innerErr.statusCode;
        if (statusCode === 400) {
          parsed = await callOpenAiCompatibleJson({
            endpoint: target.endpoint,
            apiKey: target.apiKey,
            model: target.model,
            prompt,
            useResponseFormat: false,
            timeoutMs: 9e3,
            fetchImpl
          });
        } else {
          throw innerErr;
        }
      }
      if (!validateAiPayload(parsed)) {
        throw new Error("Schema validation failed");
      }
      switchTrace.push(`${modelCoolKey} -> 200 OK`);
      const result = {
        mode: "openai-free",
        provider: target.providerLabel,
        model: target.model,
        latencyMs: Date.now() - startedAt,
        cacheHit: false,
        switchTrace,
        generatedAtUtc: (/* @__PURE__ */ new Date()).toISOString(),
        eventTitle: parsed.eventTitle,
        plainLanguageSummary: parsed.plainLanguageSummary,
        scientificMechanism: parsed.scientificMechanism,
        observedVsForecast: parsed.observedVsForecast,
        technologyImpacts: parsed.technologyImpacts,
        uncertaintyAndLimits: parsed.uncertaintyAndLimits,
        sourcesCited: Array.isArray(parsed.sourcesCited) && parsed.sourcesCited.length > 0 ? parsed.sourcesCited : ["NASA CCMC DONKI", "NOAA Space Weather Prediction Center"]
      };
      setBoundedCache(cacheKey, result);
      return result;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "OpenAI-compatible request error";
      const statusCode = err.statusCode;
      errors.push(`${target.providerId}:${target.model} (${msg})`);
      if (statusCode === 401 || statusCode === 403) {
        setTargetCooldown(providerCoolKey, 3e5);
        switchTrace.push(`${modelCoolKey} -> auth ${statusCode} (switched provider)`);
        continue;
      }
      if (statusCode === 429) {
        setTargetCooldown(modelCoolKey, 6e4);
        switchTrace.push(`${modelCoolKey} -> 429 quota (switched model)`);
        continue;
      }
      if (statusCode === 404) {
        setTargetCooldown(modelCoolKey, 3e5);
        switchTrace.push(`${modelCoolKey} -> 404 (switched model)`);
        continue;
      }
      switchTrace.push(`${modelCoolKey} -> transient error (switched)`);
    }
  }
  const notice = errors.length > 0 ? `Configured AI models exhausted/unavailable (${errors[0]}); displaying verified NASA/NOAA scientific fallback.` : "No AI provider key (GEMINI_API_KEY, GROQ_API_KEY, OPENROUTER_API_KEY, CEREBRAS_API_KEY, GITHUB_MODELS_TOKEN, or OPENAI_API_KEY) is configured on the server; displaying verified NASA/NOAA scientific fallback.";
  return buildVerifiedFallback(event, snapshot, question, notice, {
    latencyMs: Date.now() - startedAt,
    switchTrace
  });
}

// server/packageBuilder.ts
import fs2 from "fs";
import path2 from "path";
import JSZip from "jszip";

// src/data/brandAssets.ts
var CLOUD_DYNASTY_CSS_TOKENS = `:root {
  /* Core */
  --cd-black: #030509;
  --cd-midnight: #080F1D;
  --cd-surface: #101827;

  /* Typography */
  --cd-ivory: #F4F3EF;
  --cd-muted: #929CAB;
  --cd-silver: #D9E0E8;

  /* Accents */
  --cd-platinum: #AAB7C8;
  --cd-gold: #C8A96B;
  --cd-blue: #315D91;
  --cd-violet: #6550A0;

  /* Borders */
  --cd-border: #252F3D;

  /* Fonts */
  --cd-heading: "Cormorant Garamond", serif;
  --cd-body: "Manrope", sans-serif;
  --cd-label: "IBM Plex Mono", monospace;

  /* Layout */
  --cd-radius: 14px;
  --cd-section-space: 120px;
  --cd-container: 1440px;

  /* Effects */
  --cd-transition: 200ms cubic-bezier(0.16, 1, 0.3, 1);
  --cd-shadow: 0 20px 60px #00000055;
}
`;
var CLOUD_DYNASTY_JSON_TOKENS = {
  brand: {
    name: "Cloud Dynasty",
    tagline: "Beyond Boundaries, Beyond Time.",
    signature: "Built on Vision, United by Purpose, Defined by Infinity.",
    philosophy: "Infinite Possibilities, One Eternal Dynasty.",
    visualDirection: "Hybrid Eternal"
  },
  colors: {
    infiniteBlack: "#030509",
    midnightNavy: "#080F1D",
    surfaceSlate: "#101827",
    cloudSilver: "#D9E0E8",
    eternalIvory: "#F4F3EF",
    mutedPlatinum: "#929CAB",
    royalPlatinum: "#AAB7C8",
    dynastyGold: "#C8A96B",
    cosmicBlue: "#315D91",
    nebulaViolet: "#6550A0",
    borderHairline: "#252F3D"
  },
  typography: {
    primaryHeadings: "Cormorant Garamond",
    bodyTypography: "Manrope",
    technicalLabels: "IBM Plex Mono"
  },
  layout: {
    radiusPx: 14,
    sectionSpacePx: 120,
    containerMaxWidthPx: 1440
  }
};
var EMBLEM_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" fill="none">
  <defs>
    <linearGradient id="cdGold" x1="24" y1="24" x2="216" y2="216" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#F4F3EF"/>
      <stop offset="50%" stop-color="#C8A96B"/>
      <stop offset="100%" stop-color="#315D91"/>
    </linearGradient>
    <linearGradient id="cdOrbital" x1="40" y1="180" x2="200" y2="60" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#6550A0" stop-opacity="0.85"/>
      <stop offset="100%" stop-color="#AAB7C8" stop-opacity="0.9"/>
    </linearGradient>
  </defs>
  <rect width="240" height="240" rx="28" fill="#030509"/>
  <circle cx="120" cy="120" r="92" stroke="#252F3D" stroke-width="1"/>
  <circle cx="120" cy="120" r="68" stroke="url(#cdGold)" stroke-width="1.25" stroke-dasharray="4 4"/>
  <ellipse cx="120" cy="120" rx="86" ry="30" transform="rotate(-24 120 120)" stroke="url(#cdOrbital)" stroke-width="1.4"/>
  <ellipse cx="120" cy="120" rx="86" ry="30" transform="rotate(24 120 120)" stroke="#D9E0E8" stroke-opacity="0.45" stroke-width="1"/>
  <path d="M120 52L134 106L188 120L134 134L120 188L106 134L52 120L106 106L120 52Z" stroke="#C8A96B" stroke-width="1.5" fill="#080F1D"/>
  <circle cx="120" cy="120" r="14" fill="#F4F3EF"/>
  <circle cx="120" cy="120" r="5" fill="#030509"/>
</svg>`;
var WORDMARK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 160" fill="none">
  <rect width="640" height="160" fill="#030509"/>
  <g transform="translate(36, 32)">
    <circle cx="48" cy="48" r="42" stroke="#252F3D" stroke-width="1"/>
    <ellipse cx="48" cy="48" rx="38" ry="14" transform="rotate(-22 48 48)" stroke="#C8A96B" stroke-width="1.2"/>
    <path d="M48 16L54 42L80 48L54 54L48 80L42 54L16 48L42 42L48 16Z" stroke="#F4F3EF" stroke-width="1.2" fill="#080F1D"/>
    <circle cx="48" cy="48" r="4" fill="#C8A96B"/>
  </g>
  <text x="152" y="78" fill="#F4F3EF" font-family="Cormorant Garamond, Georgia, serif" font-size="40" font-weight="600" letter-spacing="4">CLOUD DYNASTY</text>
  <text x="154" y="106" fill="#C8A96B" font-family="IBM Plex Mono, monospace" font-size="11" letter-spacing="3">BEYOND BOUNDARIES \xB7 BEYOND TIME</text>
</svg>`;
var SUN_EARTH_DIAGRAM_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 380" fill="none">
  <rect width="960" height="380" rx="16" fill="#080F1D"/>
  <rect x="0.5" y="0.5" width="959" height="379" rx="15.5" stroke="#252F3D"/>
  <defs>
    <radialGradient id="sunGlow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#F4F3EF"/>
      <stop offset="45%" stop-color="#C8A96B"/>
      <stop offset="100%" stop-color="#C8A96B" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="windStream" x1="180" y1="190" x2="680" y2="190" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#C8A96B" stop-opacity="0.7"/>
      <stop offset="50%" stop-color="#AAB7C8" stop-opacity="0.45"/>
      <stop offset="100%" stop-color="#315D91" stop-opacity="0.8"/>
    </linearGradient>
  </defs>
  <!-- Sun -->
  <circle cx="110" cy="190" r="88" fill="url(#sunGlow)" opacity="0.32"/>
  <circle cx="110" cy="190" r="52" fill="#C8A96B"/>
  <circle cx="110" cy="190" r="42" stroke="#F4F3EF" stroke-opacity="0.5" stroke-width="1"/>
  <text x="110" y="275" text-anchor="middle" fill="#F4F3EF" font-family="IBM Plex Mono, monospace" font-size="12">SOLAR CORONA</text>
  <text x="110" y="294" text-anchor="middle" fill="#929CAB" font-family="Manrope, sans-serif" font-size="11">Flares (8m) \xB7 CMEs (15-72h)</text>

  <!-- Solar Wind & CME Flux Lines -->
  <path d="M180 140 C 310 132, 460 148, 635 152" stroke="url(#windStream)" stroke-width="1.5" stroke-dasharray="6 4"/>
  <path d="M180 190 C 320 190, 480 190, 620 190" stroke="#C8A96B" stroke-width="2"/>
  <path d="M180 240 C 310 248, 460 232, 635 228" stroke="url(#windStream)" stroke-width="1.5" stroke-dasharray="6 4"/>
  <text x="395" y="114" text-anchor="middle" fill="#D9E0E8" font-family="IBM Plex Mono, monospace" font-size="11">INTERPLANETARY SOLAR WIND \xB7 IMF Bz</text>
  <text x="395" y="132" text-anchor="middle" fill="#929CAB" font-family="Manrope, sans-serif" font-size="11">L1 Monitor (DSCOVR / ACE) ~1.5M km sunward</text>

  <!-- L1 Monitor Node -->
  <circle cx="535" cy="190" r="5" fill="#F4F3EF"/>
  <circle cx="535" cy="190" r="12" stroke="#C8A96B" stroke-width="1"/>
  <text x="535" y="220" text-anchor="middle" fill="#C8A96B" font-family="IBM Plex Mono, monospace" font-size="10">L1 POINT</text>

  <!-- Bow Shock & Magnetosphere -->
  <path d="M685 78 C 600 120, 600 260, 685 302" stroke="#AAB7C8" stroke-width="1.5"/>
  <path d="M720 96 C 636 135, 636 245, 720 284 C 790 306, 860 285, 910 250" stroke="#315D91" stroke-width="1.5"/>
  <path d="M720 96 C 790 74, 860 95, 910 130" stroke="#315D91" stroke-width="1.5"/>
  <ellipse cx="755" cy="190" rx="44" ry="26" stroke="#6550A0" stroke-width="1.2"/>

  <!-- Earth -->
  <circle cx="755" cy="190" r="20" fill="#315D91" stroke="#D9E0E8" stroke-width="1.2"/>
  <path d="M742 175 C 749 182, 761 182, 768 175" stroke="#C8A96B" stroke-width="1.2"/>
  <path d="M742 205 C 749 198, 761 198, 768 205" stroke="#C8A96B" stroke-width="1.2"/>
  <text x="755" y="330" text-anchor="middle" fill="#F4F3EF" font-family="IBM Plex Mono, monospace" font-size="12">EARTH MAGNETOSPHERE</text>
  <text x="755" y="348" text-anchor="middle" fill="#929CAB" font-family="Manrope, sans-serif" font-size="11">Bow Shock \xB7 Ionosphere \xB7 Auroral Ovals</text>
</svg>`;
var NOAA_SCALES_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 920 340" fill="none">
  <rect width="920" height="340" rx="16" fill="#030509"/>
  <rect x="0.5" y="0.5" width="919" height="339" rx="15.5" stroke="#252F3D"/>
  <text x="36" y="44" fill="#F4F3EF" font-family="Cormorant Garamond, Georgia, serif" font-size="24" font-weight="600">NOAA Space Weather Scales Reference</text>
  <text x="36" y="66" fill="#929CAB" font-family="IBM Plex Mono, monospace" font-size="11">OFFICIAL SEVERITY TAXONOMY \xB7 R (RADIO) \xB7 S (SOLAR RADIATION) \xB7 G (GEOMAGNETIC)</text>
  <!-- R Row -->
  <rect x="36" y="92" width="848" height="64" rx="10" fill="#080F1D" stroke="#252F3D"/>
  <text x="56" y="122" fill="#C8A96B" font-family="IBM Plex Mono, monospace" font-size="14" font-weight="600">R1 \u2013 R5</text>
  <text x="150" y="120" fill="#F4F3EF" font-family="Manrope, sans-serif" font-size="14" font-weight="600">Radio Blackouts (Solar X-Ray Flares)</text>
  <text x="150" y="140" fill="#929CAB" font-family="Manrope, sans-serif" font-size="12">Measured via GOES X-ray flux (M1 to X20+). Impacts sunlit-side HF radio and low-frequency navigation.</text>
  <!-- S Row -->
  <rect x="36" y="170" width="848" height="64" rx="10" fill="#080F1D" stroke="#252F3D"/>
  <text x="56" y="200" fill="#AAB7C8" font-family="IBM Plex Mono, monospace" font-size="14" font-weight="600">S1 \u2013 S5</text>
  <text x="150" y="198" fill="#F4F3EF" font-family="Manrope, sans-serif" font-size="14" font-weight="600">Solar Radiation Storms (Energetic Protons)</text>
  <text x="150" y="218" fill="#929CAB" font-family="Manrope, sans-serif" font-size="12">Measured via &gt;=10 MeV proton flux (pfu). Affects polar HF radio, high-altitude aviation, and satellite electronics.</text>
  <!-- G Row -->
  <rect x="36" y="248" width="848" height="64" rx="10" fill="#080F1D" stroke="#252F3D"/>
  <text x="56" y="278" fill="#6550A0" font-family="IBM Plex Mono, monospace" font-size="14" font-weight="600">G1 \u2013 G5</text>
  <text x="150" y="276" fill="#F4F3EF" font-family="Manrope, sans-serif" font-size="14" font-weight="600">Geomagnetic Storms (Planetary Kp Index)</text>
  <text x="150" y="296" fill="#929CAB" font-family="Manrope, sans-serif" font-size="12">Measured via Kp 5 to Kp 9. Influences high-latitude power voltage control, LEO satellite drag, and aurora reach.</text>
</svg>`;
var SYSTEM_ARCHITECTURE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 380" fill="none">
  <rect width="960" height="380" rx="16" fill="#080F1D"/>
  <rect x="0.5" y="0.5" width="959" height="379" rx="15.5" stroke="#252F3D"/>
  <text x="36" y="42" fill="#F4F3EF" font-family="Cormorant Garamond, Georgia, serif" font-size="24" font-weight="600">Cloud Dynasty End-to-End Architecture</text>
  <text x="36" y="62" fill="#929CAB" font-family="IBM Plex Mono, monospace" font-size="11">TEAM 01\u201312 UNIFIED SYSTEM TOPOLOGY</text>
  <!-- Column 1: Sources -->
  <rect x="36" y="92" width="200" height="110" rx="12" fill="#101827" stroke="#252F3D"/>
  <text x="54" y="122" fill="#C8A96B" font-family="IBM Plex Mono, monospace" font-size="11">01 \xB7 UPSTREAM FEEDS</text>
  <text x="54" y="148" fill="#F4F3EF" font-family="Manrope, sans-serif" font-size="13" font-weight="600">NASA DONKI API</text>
  <text x="54" y="170" fill="#929CAB" font-family="Manrope, sans-serif" font-size="12">NOAA SWPC JSON Feeds</text>
  <text x="54" y="188" fill="#929CAB" font-family="Manrope, sans-serif" font-size="11">Fallback Verified Archive</text>
  <!-- Arrow 1 -->
  <path d="M242 147H292" stroke="#C8A96B" stroke-width="1.5"/>
  <!-- Column 2: ETL & Backend -->
  <rect x="298" y="92" width="220" height="190" rx="12" fill="#101827" stroke="#315D91"/>
  <text x="316" y="122" fill="#AAB7C8" font-family="IBM Plex Mono, monospace" font-size="11">02 \xB7 ETL &amp; API SERVER</text>
  <text x="316" y="148" fill="#F4F3EF" font-family="Manrope, sans-serif" font-size="13" font-weight="600">Normalization &amp; Cache</text>
  <text x="316" y="170" fill="#929CAB" font-family="Manrope, sans-serif" font-size="12">UTC Validation \xB7 Dedupe</text>
  <text x="316" y="190" fill="#929CAB" font-family="Manrope, sans-serif" font-size="12">Descriptive Analytics</text>
  <text x="316" y="216" fill="#C8A96B" font-family="IBM Plex Mono, monospace" font-size="11">03 \xB7 GEMINI EXPLAINER</text>
  <text x="316" y="238" fill="#929CAB" font-family="Manrope, sans-serif" font-size="12">Grounded Schema Output</text>
  <text x="316" y="256" fill="#929CAB" font-family="Manrope, sans-serif" font-size="12">Scientific Fallback KB</text>
  <!-- Arrow 2 -->
  <path d="M524 187H574" stroke="#AAB7C8" stroke-width="1.5"/>
  <!-- Column 3: Frontend & Deliverables -->
  <rect x="580" y="92" width="344" height="190" rx="12" fill="#101827" stroke="#252F3D"/>
  <text x="598" y="122" fill="#D9E0E8" font-family="IBM Plex Mono, monospace" font-size="11">04 \xB7 OBSERVATORY INTERFACE</text>
  <text x="598" y="148" fill="#F4F3EF" font-family="Manrope, sans-serif" font-size="13" font-weight="600">React + TypeScript Workspace</text>
  <text x="598" y="170" fill="#929CAB" font-family="Manrope, sans-serif" font-size="12">NOAA Scales \xB7 Solar Wind &amp; Kp Charts</text>
  <text x="598" y="190" fill="#929CAB" font-family="Manrope, sans-serif" font-size="12">Responsible AI Impact Briefing</text>
  <text x="598" y="210" fill="#929CAB" font-family="Manrope, sans-serif" font-size="12">Light Realm Education &amp; Quiz</text>
  <text x="598" y="230" fill="#929CAB" font-family="Manrope, sans-serif" font-size="12">12-Team Blueprint &amp; Verified ZIP Export</text>
</svg>`;

// src/data/educationalContent.ts
var SPACE_WEATHER_GLOSSARY = [
  {
    term: "Solar Flare",
    symbol: "FLR \xB7 R-Scale",
    level: "Beginner",
    definition: "A sudden flash of intense electromagnetic radiation (X-rays and extreme ultraviolet light) released by magnetic reconnection in active sunspot regions.",
    earthInteraction: "Photons arrive at Earth in ~8 minutes, increasing ionization in the sunlit D-layer of the ionosphere and potentially absorbing HF (3\u201330 MHz) radio signals."
  },
  {
    term: "Coronal Mass Ejection",
    symbol: "CME \xB7 km/s",
    level: "Beginner",
    definition: "A massive expulsion of magnetized solar plasma from the Sun\u2019s corona into interplanetary space, typically traveling 300 to 2,500+ km/s.",
    earthInteraction: "Earth-directed CMEs arrive in 15 to 72 hours. Their embedded magnetic field determines whether energy efficiently couples into Earth\u2019s magnetosphere."
  },
  {
    term: "Interplanetary Magnetic Field (Bz)",
    symbol: "IMF Bz \xB7 nT",
    level: "Intermediate",
    definition: "The north\u2013south component of the solar wind\u2019s magnetic field measured at the Sun\u2013Earth L1 Lagrange point (~1.5 million km upstream of Earth).",
    earthInteraction: "When Bz turns strongly southward (negative nT), it opposes Earth\u2019s northward magnetic field, enabling magnetic reconnection and driving geomagnetic storms."
  },
  {
    term: "Planetary Kp Index",
    symbol: "Kp \xB7 G-Scale",
    level: "Intermediate",
    definition: "A quasi-logarithmic 0\u20139 index derived from ground magnetometers measuring global geomagnetic disturbance over 3-hour intervals.",
    earthInteraction: "Kp 5 maps to NOAA G1 (Minor), while Kp 9 maps to G5 (Extreme), expanding the auroral oval equatorward and inducing currents in long conductors."
  },
  {
    term: "Solar Energetic Particles",
    symbol: "SEP \xB7 S-Scale",
    level: "Advanced",
    definition: "High-energy protons and ions accelerated near the Sun by powerful flares or shock waves ahead of fast CMEs, measured in >=10 MeV proton flux units (pfu).",
    earthInteraction: "Funneled along open magnetic field lines near Earth\u2019s poles, causing Polar Cap Absorption (PCA) of HF radio and elevated radiation risk for spacecraft electronics."
  },
  {
    term: "Geomagnetically Induced Currents",
    symbol: "GIC \xB7 Amps",
    level: "Advanced",
    definition: "Low-frequency quasi-DC currents induced in grounded electrical transmission networks and pipelines by rapid variations in the geomagnetic field (dB/dt).",
    earthInteraction: "Mostly observed at higher geomagnetic latitudes; utility operators manage transformer saturation risk via reactive power reserves and grid telemetry."
  }
];
var TWELVE_TEAMS_SUMMARY = [
  {
    id: "TEAM 01",
    name: "Space Science & Research",
    objective: "Establish verified solar-terrestrial physics, NOAA R/S/G definitions, and scientific accuracy guardrails.",
    roles: ["Space Weather Research Analyst", "Solar Physics Researcher", "Geomagnetic Science Analyst", "Fact-Checking Analyst"],
    keyDeliverable: "Verified Scientific Knowledge Base & Terminology",
    status: "Integrated"
  },
  {
    id: "TEAM 02",
    name: "Data Engineering & API Integration",
    objective: "Ingest NASA DONKI and NOAA SWPC feeds with UTC normalization, caching, validation, and fallback archives.",
    roles: ["Data Engineer", "ETL Pipeline Engineer", "API Integration Developer", "Data Quality Analyst"],
    keyDeliverable: "Unified ETL Pipeline & Fallback Archive",
    status: "Live Pipeline"
  },
  {
    id: "TEAM 03",
    name: "Backend & Software Development",
    objective: "Serve normalized telemetry, analytics, explanations, and verifiable project deliverables via clean REST APIs.",
    roles: ["Software Engineer", "REST API Developer", "Database Developer", "Backend Testing Engineer"],
    keyDeliverable: "Express API + Python FastAPI Blueprint & OpenAPI Spec",
    status: "Active Server"
  },
  {
    id: "TEAM 04",
    name: "AI / GenAI & Intelligent Explanation",
    objective: "Translate technical solar events into source-grounded explanations with strict hallucination & impact safeguards.",
    roles: ["GenAI Application Engineer", "Prompt Engineer", "AI Safety & Validation Specialist", "Scientific Knowledge Engineer"],
    keyDeliverable: "Grounded Gemini Explanation Engine + Deterministic Fallback",
    status: "Grounded"
  },
  {
    id: "TEAM 05",
    name: "Data Science & Space Weather Analytics",
    objective: "Compute descriptive flare class counts, CME speed statistics, and Kp distributions without causal overclaiming.",
    roles: ["Data Scientist", "Time-Series Analyst", "Statistical Analyst", "Data Visualization Specialist"],
    keyDeliverable: "Descriptive Time-Series & Severity Distribution Engine",
    status: "Integrated"
  },
  {
    id: "TEAM 06",
    name: "Frontend & Dashboard Development",
    objective: "Deliver a responsive desktop, tablet, and mobile observatory dashboard with clear freshness and source attribution.",
    roles: ["React/TypeScript Developer", "Dashboard Developer", "Data Visualization Developer", "Frontend Performance Engineer"],
    keyDeliverable: "Cloud Dynasty Observatory Dashboard SPA",
    status: "Implemented"
  },
  {
    id: "TEAM 07",
    name: "UI/UX & Product Design",
    objective: "Apply Cloud Dynasty Celestial Sovereignty & Light Realm architecture with accessible contrast and typography.",
    roles: ["UI/UX Designer", "Design System Specialist", "Information Architect", "Accessibility Specialist"],
    keyDeliverable: "Design Tokens, Vector Brand Assets & Seven Pillars Layout",
    status: "Implemented"
  },
  {
    id: "TEAM 08",
    name: "Cloud Infrastructure & DevOps",
    objective: "Provide containerization, CI/CD workflow templates, health checks, and environment separation.",
    roles: ["Cloud Architect", "Docker Engineer", "CI/CD Engineer", "Site Reliability Engineer"],
    keyDeliverable: "Dockerfile, GitHub Actions CI/CD & Health Monitoring",
    status: "Packaged"
  },
  {
    id: "TEAM 09",
    name: "Quality Assurance & Testing",
    objective: "Validate TypeScript compilation, API contracts, fallback datasets, ZIP integrity, and scientific disclaimers.",
    roles: ["QA Engineer", "API Testing Engineer", "Scientific Validation Tester", "UI Testing Engineer"],
    keyDeliverable: "QA Verification Checklist & Automated Integrity Checks",
    status: "Verified"
  },
  {
    id: "TEAM 10",
    name: "Cybersecurity, Privacy & Compliance",
    objective: "Enforce server-only secret boundaries, safe URL/input validation, and zero unverified outbound requests.",
    roles: ["Application Security Engineer", "API Security Engineer", "DevSecOps Engineer", "Compliance Analyst"],
    keyDeliverable: "Security Architecture & Compliance Audit Report",
    status: "Audited"
  },
  {
    id: "TEAM 11",
    name: "Educational Content & Learning Experience",
    objective: "Transform space weather concepts into an interactive Light Realm learning studio, glossary, and classroom quiz.",
    roles: ["Science Communication Specialist", "Instructional Designer", "Astronomy Educator", "Quiz Designer"],
    keyDeliverable: "Interactive Light Realm Curriculum & Quiz",
    status: "Implemented"
  },
  {
    id: "TEAM 12",
    name: "Product Management & System Architecture",
    objective: "Coordinate all departments, discover missing specialist roles, and compile the final master deliverable ZIP.",
    roles: ["AI Solutions Architect", "System Design Architect", "Technical Project Manager", "Product Manager"],
    keyDeliverable: "20-Part UIA Masterplan & Verified Deliverable ZIP",
    status: "Delivered"
  },
  {
    id: "TEAM 13",
    name: "Advanced Master Logic Design Team",
    objective: "Formalize combinational Boolean alert gates, 5-state sequential telemetry FSMs, synthesizable Verilog RTL, and TMR radiation-hardened avionics verification.",
    roles: [
      "Logic Design Engineer",
      "Digital Electronics Engineer",
      "Digital Systems Architect",
      "Boolean Algebra Specialist",
      "Combinational Logic Designer",
      "Sequential Logic Designer",
      "VLSI Design Engineer",
      "RTL Design Engineer",
      "FPGA Design Engineer",
      "ASIC Design Engineer",
      "Microarchitecture Engineer",
      "Computer Architecture Engineer",
      "Verification & Validation Engineer",
      "Formal Verification Engineer",
      "Hardware Simulation Engineer",
      "Embedded Systems Engineer",
      "PCB Design Engineer",
      "Hardware Testing Engineer",
      "Electronics Research Engineer"
    ],
    keyDeliverable: "Verilog RTL (space_weather_alert_fsm.v), Formal Truth-Table Proofs & TMR Gate Simulator",
    status: "Formally Verified"
  }
];

// server/packageBuilder.ts
var SOURCE_FILES_ALLOWLIST = [
  // Root configuration & build files
  { relPath: "package.json", category: "App Root & Build", description: "Node/TypeScript dependency manifest & run/test/build scripts" },
  { relPath: "index.html", category: "App Root & Build", description: "SPA HTML entry point with Cloud Dynasty typography & metadata" },
  { relPath: "tsconfig.json", category: "App Root & Build", description: "TypeScript compiler configuration" },
  { relPath: "vite.config.ts", category: "App Root & Build", description: "Vite 8 + Tailwind v4 + React build configuration" },
  { relPath: "metadata.json", category: "App Root & Build", description: "Application capability and identity manifest" },
  { relPath: ".env.example", category: "App Root & Build", description: "Environment variable template (no private secrets)" },
  { relPath: ".gitignore", category: "App Root & Build", description: "Git exclusion configuration" },
  { relPath: "vercel.json", category: "DevOps & CI/CD", description: "Vercel multi-service deployment and routing configuration" },
  { relPath: "vercel-server.ts", category: "Backend (Node/TS)", description: "Vercel Express service entrypoint" },
  { relPath: "Dockerfile", category: "DevOps & CI/CD", description: "Production multi-stage container build running compiled dist-server/server.mjs" },
  { relPath: "migrations/001_initial_schema.sql", category: "Database & Persistence", description: "SQLite schema migration for historical telemetry, events & ingestion audit logs" },
  { relPath: "data/api-library-2026-12-08.json", category: "Database & Persistence", description: "Curated external API library catalog used by /api/api-catalog" },
  // Engineering Governance & Evidence Docs
  { relPath: "IMPLEMENTATION_TRACKER.md", category: "Engineering Docs", description: "Persistent multi-phase implementation & verification tracker" },
  { relPath: "ARCHITECTURE_DECISIONS.md", category: "Engineering Docs", description: "Architecture Decision Records (ADRs) covering dual runtime, SQLite, containers & provenance" },
  { relPath: "SCIENTIFIC_VALIDATION.md", category: "Engineering Docs", description: "Verified NOAA SWPC & NASA DONKI mathematical thresholds and rolling Kp methodology" },
  { relPath: "SECURITY_AUDIT.md", category: "Engineering Docs", description: "Secret isolation, header hardening, rate limits, path confinement & SQL controls" },
  { relPath: "TEST_EVIDENCE.md", category: "Engineering Docs", description: "Evidence-based test execution log separating verified checks from blocked environment checks" },
  { relPath: "DEPLOYMENT_GUIDE.md", category: "Engineering Docs", description: "Local dev, compiled Node startup, Docker & FastAPI deployment instructions" },
  { relPath: "CHANGELOG.md", category: "Engineering Docs", description: "Release changelog across v2.0.0 upgrades" },
  { relPath: "ENVIRONMENT_CAPABILITY_REPORT.md", category: "Engineering Docs", description: "Verified sandbox/toolchain availability & workaround report" },
  { relPath: "FINAL_ENGINEERING_REPORT.md", category: "Engineering Docs", description: "Comprehensive 12-team CTO audit, validation & release report" },
  { relPath: "FINAL_ENGINEERING_AUDIT.md", category: "Engineering Docs", description: "Workstream A-K final closure audit & defect resolution matrix" },
  { relPath: "FINAL_TEST_RESULTS.md", category: "Engineering Docs", description: "Reproduced automated test, lint, build & live runtime evidence log" },
  { relPath: "SECURITY_VERIFICATION_REPORT.md", category: "Engineering Docs", description: "Security controls verification, PoC trace & dependency audit report" },
  { relPath: "GEMINI_INTEGRATION_REPORT.md", category: "Engineering Docs", description: "Gemini 4 Hydrogen SDK, grounding, schema & fallback verification report" },
  { relPath: "DEPLOYMENT_VERIFICATION_REPORT.md", category: "Engineering Docs", description: "Production Node bundle, SQLite persistence, Docker & CI/CD audit report" },
  { relPath: "FINAL_CHANGELOG.md", category: "Engineering Docs", description: "Chronological release changelog through v2.0.1 final closure" },
  { relPath: "REMAINING_BLOCKERS.md", category: "Engineering Docs", description: "Environment-blocked verification scope and remediation steps" },
  { relPath: "walkthrough.md", category: "Engineering Docs", description: "Security summary and end-to-end verification walkthrough" },
  // Express / TypeScript Backend
  { relPath: "server.ts", category: "Backend (Node/TS)", description: "Full-stack Express + Vite server entry point with REST APIs, headers, rate limits & shutdown" },
  { relPath: "server/scientificEngine.ts", category: "Backend (Node/TS)", description: "Pure NOAA SWPC R/S/G classifiers & strict rolling 24h UTC Kp engine" },
  { relPath: "server/historyStore.ts", category: "Backend (Node/TS)", description: "Node 22 built-in SQLite WAL historical store with provenance enforcement & retention pruning" },
  { relPath: "server/spaceWeatherService.ts", category: "Backend (Node/TS)", description: "6-feed NOAA SWPC/GOES & NASA DONKI ETL pipeline with retries & strict provenance" },
  { relPath: "server/geminiExplainer.ts", category: "Backend (Node/TS)", description: "Multi-model Gemini + OpenAI-free router with cache, cooldowns & verified fallback" },
  { relPath: "server/logicDesignEngine.ts", category: "Team 13 \xB7 Digital Logic & RTL", description: "Formal Boolean alert gates, 5-state FSM & TMR majority voter engine" },
  { relPath: "server/apiCatalog.ts", category: "Backend (Node/TS)", description: "External API library catalog classifier and relevance filter" },
  { relPath: "server/auroraConditions.ts", category: "Backend (Node/TS)", description: "Kp auroral boundary heuristic and Open-Meteo cloud cover evaluator" },
  { relPath: "server/catalogRoutes.ts", category: "Backend (Node/TS)", description: "Express route registration for models, catalog, aurora, and local LLM" },
  { relPath: "server/localLlmClient.ts", category: "Backend (Node/TS)", description: "SSRF-guarded local OpenAI-compatible open-weight LLM client" },
  { relPath: "server/modelRegistry.ts", category: "Backend (Node/TS)", description: "Verified open-weight model registry and host-memory recommender" },
  { relPath: "server/packageBuilder.ts", category: "Backend (Node/TS)", description: "Reproducible ZIP archive & manifest builder" },
  { relPath: "server/buildPackageCli.ts", category: "Backend (Node/TS)", description: "CLI build script pre-generating deliverable ZIP & manifest for production containers" },
  // Frontend React + TypeScript Source
  { relPath: "src/main.tsx", category: "Frontend (React/TS)", description: "React 19 client mount entry point" },
  { relPath: "src/App.tsx", category: "Frontend (React/TS)", description: "Main Cloud Dynasty Observatory SPA integrating all 7 pillars & auto-refresh controls" },
  { relPath: "src/index.css", category: "Frontend (React/TS)", description: "Tailwind CSS v4 & permanent Cloud Dynasty CSS tokens" },
  { relPath: "src/types/spaceWeather.ts", category: "Frontend (React/TS)", description: "Shared TypeScript interfaces for provenance, GOES telemetry, dataset health & history" },
  { relPath: "src/data/brandAssets.ts", category: "Frontend (React/TS)", description: "Vector SVG brand marks, schematics & token exports" },
  { relPath: "src/data/educationalContent.ts", category: "Frontend (React/TS)", description: "Team 01/11 glossary, classroom quiz & 12-team roster data" },
  { relPath: "src/components/DatasetHealthPanel.tsx", category: "Frontend (React/TS)", description: "Per-dataset upstream health, freshness, units, provenance & SQLite archive table" },
  { relPath: "src/components/ObservatoryCharts.tsx", category: "Frontend (React/TS)", description: "Interactive L1 solar wind, Kp index, GOES X-ray & GOES proton SVG visualizations" },
  { relPath: "src/components/EventTimeline.tsx", category: "Frontend (React/TS)", description: "Filterable solar flare, CME, geomagnetic & NOAA bulletin timeline with provenance" },
  { relPath: "src/components/AiExplainerPanel.tsx", category: "Frontend (React/TS)", description: "Responsible AI briefing & 4-domain technology impact matrix" },
  { relPath: "src/components/LightRealmEducation.tsx", category: "Frontend (React/TS)", description: "Eternal Ivory contrast classroom simulator, glossary & quiz" },
  { relPath: "src/components/DeliverablesHub.tsx", category: "Frontend (React/TS)", description: "ZIP manifest inspector, 12-team directory & design showcase" },
  { relPath: "src/components/AuroraParticleField.tsx", category: "Frontend (React/TS)", description: "Compositor-friendly aurora glow & animated solar particle backdrop" },
  { relPath: "src/components/InteractiveSunEarthExplorer.tsx", category: "Frontend (React/TS)", description: "Interactive 5-node Sun-to-Earth propagation physics explorer" },
  { relPath: "src/components/LiveSkyWeatherPanel.tsx", category: "Frontend (React/TS)", description: "Live Open-Meteo surface weather & NOAA Kp aurora visibility evaluator" },
  { relPath: "src/components/SolarVisualObservatory.tsx", category: "Frontend (React/TS)", description: "Live NOAA GOES SUVI EUV solar disk & Ovation auroral oval imagery viewer" },
  { relPath: "src/components/VisitorGuideDeck.tsx", category: "Frontend (React/TS)", description: "Visitor persona brief, plain-language summary & verified telemetry export hub" },
  // Python FastAPI Implementation
  { relPath: "backend-fastapi/main.py", category: "Backend (FastAPI)", description: "Functional Python FastAPI service with /api/health, /api/space-weather, /api/explain" },
  { relPath: "backend-fastapi/models.py", category: "Backend (FastAPI)", description: "Pydantic v2 telemetry, DatasetHealth, GOES X-ray/proton & ProvenanceTag schemas" },
  { relPath: "backend-fastapi/scientific_engine.py", category: "Backend (FastAPI)", description: "Python parity module for NOAA R/S/G classifiers & rolling 24h UTC Kp calculation" },
  { relPath: "backend-fastapi/swpc_donki_client.py", category: "Backend (FastAPI)", description: "Async httpx 6-feed NOAA SWPC/GOES & NASA DONKI ETL client with retries & SAMPLE fallback" },
  { relPath: "backend-fastapi/gemini_explainer.py", category: "Backend (FastAPI)", description: "Python google-genai & OpenAI-free multi-model router + verified fallback" },
  { relPath: "backend-fastapi/logic_design_engine.py", category: "Team 13 \xB7 Digital Logic & RTL", description: "Python FastAPI parity module for Boolean gates, FSM & TMR voter" },
  { relPath: "backend-fastapi/requirements.txt", category: "Backend (FastAPI)", description: "FastAPI, httpx, Pydantic & pytest dependency manifest" },
  { relPath: "backend-fastapi/test_api.py", category: "Tests", description: "Pytest suite for FastAPI health, GOES thresholds, rolling Kp & explain contracts" },
  // Team 13 Hardware RTL
  { relPath: "hardware/space_weather_alert_fsm.v", category: "Team 13 \xB7 Digital Logic & RTL", description: "Synthesizable Verilog-2001 RTL implementing Space Weather FSM & TMR Majority Voter" },
  // Executable Automated Tests
  { relPath: "tests/scientificEngine.test.ts", category: "Tests", description: "Unit tests for GOES X-ray/proton thresholds and rolling 24h UTC Kp window boundaries" },
  { relPath: "tests/logicDesignEngine.test.ts", category: "Tests", description: "Exhaustive formal truth-table proof over all 32 combinational + 8 TMR vectors" },
  { relPath: "tests/historyStore.test.ts", category: "Tests", description: "SQLite migration, deduplication, restart persistence, retention & SAMPLE-rejection tests" },
  { relPath: "tests/ingestionResilience.test.ts", category: "Tests", description: "Upstream fault-injection tests (timeout, 429, 5xx, malformed JSON, stale & partial feeds)" },
  { relPath: "tests/aiEvaluation.test.ts", category: "Tests", description: "13-scenario Responsible AI evaluation & payload schema test suite" },
  { relPath: "tests/apiIntegration.test.ts", category: "Tests", description: "Real HTTP integration, CORS, rate-limit & compiled production startup tests" },
  { relPath: "tests/spaceWeather.test.ts", category: "Tests", description: "Automated Node/tsx tests for 6-feed ETL normalization & AI impact contract" },
  { relPath: "tests/packageIntegrity.test.ts", category: "Tests", description: "Automated ZIP reproducibility & secret-hygiene verification test" },
  { relPath: "tests/apiCatalog.test.ts", category: "Tests", description: "API catalog normalization and relevance classification tests" },
  { relPath: "tests/auroraConditions.test.ts", category: "Tests", description: "Aurora viewing heuristic and coordinate validation tests" },
  { relPath: "tests/e2eIntegration.test.ts", category: "Tests", description: "End-to-end telemetry, logic, catalog, aurora, and local LLM HTTP tests" },
  { relPath: "tests/localLlmClient.test.ts", category: "Tests", description: "Local LLM SSRF, reasoning-tag stripping, and Kp grounding guard tests" },
  { relPath: "tests/modelRegistry.test.ts", category: "Tests", description: "Open-weight model registry and hardware recommendation tests" },
  { relPath: "tests/noaaSchemaContract.test.ts", category: "Tests", description: "Real NOAA 2026 JSON schema and sentinel contract tests" }
];
function readWorkspaceSourceFiles() {
  const rootDir = path2.resolve(process.cwd());
  const entries = [];
  for (const item of SOURCE_FILES_ALLOWLIST) {
    const resolved = path2.resolve(rootDir, item.relPath);
    if (!resolved.startsWith(rootDir + path2.sep)) {
      throw new Error(`Unsafe path outside workspace root: ${item.relPath}`);
    }
    if (!fs2.existsSync(resolved)) {
      continue;
    }
    const content = fs2.readFileSync(resolved, "utf8");
    entries.push({
      path: item.relPath,
      category: item.category,
      description: item.description,
      content
    });
  }
  return entries;
}
function buildArchitectureDocsEntries() {
  const prefix = "docs/cloud-dynasty-architecture";
  const brandConstitution = `# CLOUD DYNASTY \u2014 BRAND & DESIGN CONSTITUTION

**Tagline:** Beyond Boundaries, Beyond Time.  
**Brand Signature:** Built on Vision, United by Purpose, Defined by Infinity.  
**Brand Philosophy:** Infinite Possibilities, One Eternal Dynasty.  
**Visual Direction:** Hybrid Eternal (Celestial Sovereignty \xB7 Royal Imperial \xB7 Infinite Future)

---

## 01. Core Design Philosophy
1. **Eternal** \u2014 Timeless editorial restraint, independent of fleeting UI trends.
2. **Celestial** \u2014 Deep obsidian space depth balanced with luminous ivory clarity.
3. **Sovereign** \u2014 Precision hierarchy, confident whitespace, hairline borders.
4. **Intelligent** \u2014 Verifiable scientific rigor paired with accessible clarity.

## 02. The Celestial Sovereignty Palette
| Token | Name | HEX | Semantic Role |
|---|---|---|---|
| \`--cd-black\` | Infinite Black | \`#030509\` | Primary obsidian canvas (60% budget) |
| \`--cd-midnight\` | Midnight Navy | \`#080F1D\` | Glass cards & observatory surfaces (30% budget) |
| \`--cd-surface\` | Surface Slate | \`#101827\` | Elevated telemetry cards |
| \`--cd-ivory\` | Eternal Ivory | \`#F4F3EF\` | Primary headings & Light Realm canvas |
| \`--cd-silver\` | Cloud Silver | \`#D9E0E8\` | Secondary readable prose |
| \`--cd-platinum\` | Royal Platinum | \`#AAB7C8\` | Technical dividers & subtle highlights |
| \`--cd-gold\` | Dynasty Gold | \`#C8A96B\` | Selective prestige accent (10% budget) |
| \`--cd-blue\` | Cosmic Blue | \`#315D91\` | Ionospheric / solar wind telemetry |
| \`--cd-violet\` | Nebula Violet | \`#6550A0\` | Geomagnetic storm indicators |

## 03. Typography Voice (2+1 System)
- **Primary Headings:** Cormorant Garamond (Editorial serif authority)
- **Body Prose:** Manrope (High-legibility geometric humanist sans)
- **Telemetry & Monospace:** IBM Plex Mono with \`font-variant-numeric: tabular-nums\`

## 04. The Seven Pillars Architecture
1. **01 \xB7 The Entrance** \u2014 Hero & real-time NOAA Space Weather Scale summary
2. **02 \xB7 The Identity** \u2014 Scientific foundation & telemetry overview
3. **03 \xB7 The Empire** \u2014 Unified 12-team ecosystem & live NASA/NOAA event feed
4. **04 \xB7 The Creation** \u2014 Gemini Responsible AI Explanation & Technology Impact Studio
5. **05 \xB7 The Vision (Light Realm)** \u2014 Eternal Ivory contrast educational observatory, glossary & quiz
6. **06 \xB7 The Legacy** \u2014 Statistical analytics, historical baselines & architectural blueprints
7. **07 \xB7 The Connection** \u2014 Final deliverables, reproducible ZIP package & institutional footer
`;
  const teamCharterMd = `# CLOUD DYNASTY \u2014 12-TEAM ARCHITECTURE & RACI MATRIX

## User-Provided Teams & Capabilities
${TWELVE_TEAMS_SUMMARY.map(
    (t) => `### ${t.id} \u2014 ${t.name}
- **Objective:** ${t.objective}
- **Assigned Roles:** ${t.roles.join(", ")}
- **Primary Deliverable:** ${t.keyDeliverable}
- **Status:** ${t.status}
`
  ).join("\n")}

## Dynamic Role Discovery (Recommended Specialist Additions)
In addition to the user-provided 12-team roster, Cloud Dynasty UIA identified three specialist roles that materially strengthen scientific, operational, and accessibility integrity:
1. **Ionospheric Scintillation Modeling Specialist** *(Recommended under Team 01 & Team 05)* \u2014 Clarifies L-band GPS/GNSS phase vs amplitude scintillation across equatorial and high-latitude zones.
2. **Heliophysics Responsible-AI Ethics Reviewer** *(Recommended under Team 04 & Team 10)* \u2014 Audits AI summaries against NOAA/NASA communication policies to prevent overstated outage claims.
3. **WCAG 2.2 Accessibility & Color-Blind Telemetry Auditor** *(Recommended under Team 07 & Team 09)* \u2014 Ensures R/S/G severity levels are never communicated by color alone.

## RACI Responsibility Matrix
| Workstream | Owner (A/R) | Consulted (C) | Validated By (I/Q) |
|---|---|---|---|
| Scientific Knowledge Base & Scales | Team 01 | Team 11, Team 04 | Team 09 |
| NASA DONKI & NOAA SWPC ETL | Team 02 | Team 03, Team 01 | Team 09 |
| REST API & Cache Architecture | Team 03 | Team 02, Team 10 | Team 09 |
| Gemini Explanation & Fallback Engine | Team 04 | Team 01, Team 10 | Team 09 |
| Analytics & Descriptive Statistics | Team 05 | Team 01, Team 02 | Team 09 |
| Observatory UI & Brand System | Team 06 & Team 07 | Team 11, Team 05 | Team 09 |
| Containerization, CI/CD & Security | Team 08 & Team 10 | Team 03, Team 12 | Team 09 |
`;
  const knowledgeGraphMmd = `graph TD
  UIA[Cloud Dynasty UIA Masterplan] --> T01[Team 01: Space Science]
  UIA --> T02[Team 02: Data Engineering]
  UIA --> T03[Team 03: Backend APIs]
  UIA --> T04[Team 04: Gemini Explainer]
  UIA --> T05[Team 05: Space Analytics]
  UIA --> T06[Team 06: React Dashboard]
  UIA --> T07[Team 07: Brand & Design System]
  UIA --> T08[Team 08: Cloud & DevOps]
  UIA --> T09[Team 09: QA & Testing]
  UIA --> T10[Team 10: Security & Compliance]
  UIA --> T11[Team 06/11: Education Studio]
  UIA --> T12[Team 12: Product Architecture]
  UIA --> T13[Team 13: Advanced Master Logic Design]

  NASA[NASA DONKI API] --> T02
  NOAA[NOAA SWPC Feeds] --> T02
  T02 --> T03
  T01 --> T04
  T01 --> T11
  T03 --> T04
  T03 --> T05
  T03 --> T06
  T07 --> T06
  T04 --> T06
  T05 --> T06
  T11 --> T06
  T10 --> T03
  T09 --> T06
`;
  const scientificFoundationMd = `# SCIENTIFIC FOUNDATION & EDUCATIONAL GLOSSARY (TEAM 01 & TEAM 11)

## Verified NOAA Space Weather Scales
- **R1\u2013R5 (Radio Blackouts):** Driven by solar X-ray flares (M1 to X20+). Affect sunlit-side HF (3\u201330 MHz) radio propagation and low-frequency navigation.
- **S1\u2013S5 (Solar Radiation Storms):** Driven by >=10 MeV energetic solar proton flux (10 to 100,000 pfu). Affect polar HF radio, high-altitude polar aviation routes, and spacecraft electronics.
- **G1\u2013G5 (Geomagnetic Storms):** Driven by global geomagnetic field disturbances measured by the 3-hour Planetary Kp index (Kp 5 to Kp 9). Influence high-latitude voltage regulation, LEO orbital drag, and auroral visibility.

## Responsible Scientific Communication Rules
1. Always preserve original UTC timestamps, spacecraft/source attribution (NASA DONKI / NOAA SWPC), and official scale designations.
2. Separate **observed measurements** from **official forecasts** and **AI-generated educational summaries**.
3. Never predict localized city power blackouts, individual device GPS failures, or surface human health effects.

## Verified Glossary
${SPACE_WEATHER_GLOSSARY.map(
    (g) => `### ${g.term} (${g.symbol}) \u2014 ${g.level}
- **Definition:** ${g.definition}
- **Earth & Technology Interaction:** ${g.earthInteraction}
`
  ).join("\n")}
`;
  const openApiYaml = `openapi: 3.1.0
info:
  title: Cloud Dynasty Space Weather Intelligence API
  version: 1.0.0
  description: Unified REST API for NASA DONKI & NOAA SWPC telemetry, descriptive analytics, grounded Gemini explanations, and project deliverable packaging.
servers:
  - url: /api
paths:
  /health:
    get:
      summary: Service health & uptime status
      responses:
        '200':
          description: Service nominal
  /space-weather:
    get:
      summary: Retrieve 6-feed normalized NOAA/GOES/DONKI telemetry, provenance health, rolling 24h Kp & analytics
      parameters:
        - in: query
          name: refresh
          schema:
            type: string
            enum: ['true', 'false']
      responses:
        '200':
          description: Normalized SpaceWeatherSnapshot payload
  /history:
    get:
      summary: Query persisted SQLite observed historical telemetry & event records
      parameters:
        - in: query
          name: limit
          schema:
            type: integer
            default: 48
      responses:
        '200':
          description: Persisted SQLite history summary and recent records
  /explain:
    post:
      summary: Generate responsible scientific & technology-impact explanation via Gemini or verified fallback
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              properties:
                eventId:
                  type: string
                question:
                  type: string
                audienceLevel:
                  type: string
                  enum: [beginner, intermediate, advanced]
      responses:
        '200':
          description: Grounded ExplanationResponse object
  /package/manifest:
    get:
      summary: Inspect Cloud Dynasty deliverable ZIP manifest
      responses:
        '200':
          description: Package manifest metadata
  /package/download:
    get:
      summary: Download verified Cloud Dynasty complete project ZIP archive
      responses:
        '200':
          description: Binary application/zip stream
`;
  const sampleDonkiEvents = JSON.stringify(
    {
      attribution: "NASA CCMC Space Weather Database Of Notifications, Knowledge, Information (DONKI)",
      license_note: "Public NASA Open Science reference records preserved with original timestamps.",
      events: [
        {
          id: "2024-05-14T16:46:00-FLR-001",
          category: "FLR",
          classType: "X8.7",
          activeRegionNum: 13664,
          beginTime: "2024-05-14T16:46:00Z",
          peakTime: "2024-05-14T16:51:00Z",
          sourceLocation: "S18W89"
        },
        {
          id: "2024-05-10T06:54:00-CME-001",
          category: "CME",
          speedKms: 1450,
          type: "Halo",
          beginTime: "2024-05-10T06:54:00Z",
          sourceLocation: "S18W17"
        }
      ]
    },
    null,
    2
  );
  const sampleNoaaScales = JSON.stringify(
    {
      attribution: "NOAA Space Weather Prediction Center (SWPC)",
      scales: {
        R: { min: 0, max: 5, metric: "GOES X-ray peak flux (W/m^2)" },
        S: { min: 0, max: 5, metric: ">=10 MeV proton flux (pfu)" },
        G: { min: 0, max: 5, metric: "Planetary Kp index (Kp 5 to Kp 9)" }
      }
    },
    null,
    2
  );
  const responsibleAiSpec = `# RESPONSIBLE AI & GEMINI EXPLANATION SPECIFICATION (TEAM 04)

## Grounding & Safety Rules
1. **Server-Side Execution Only:** All \`@google/genai\` / \`google-genai\` SDK calls execute exclusively inside \`server/geminiExplainer.ts\` (and \`backend-fastapi/gemini_explainer.py\`) using \`process.env.GEMINI_API_KEY\`.
2. **Model Selection:** \`gemini-4-hydrogen\` with \`responseMimeType: "application/json"\` and deterministic \`responseSchema\`.
3. **Zero Fabrication:** The prompt injects the exact JSON record from NASA DONKI / NOAA SWPC. The model is explicitly prohibited from inventing timestamps, Kp indices, flare classes, or operational forecasts.
4. **Distinction of Epistemic Categories:** Every response contains separate fields for \`plainLanguageSummary\`, \`scientificMechanism\`, \`observedVsForecast\`, \`technologyImpacts\`, and \`uncertaintyAndLimits\`.
5. **Transparent Fallback:** If \`GEMINI_API_KEY\` is unset or an upstream error occurs, the backend invokes the verified fallback and tags \`mode: "verified-fallback"\` with an explicit \`aiNotice\`.
`;
  const securityAuditMd = `# SECURITY, PRIVACY & COMPLIANCE AUDIT (TEAM 10)

## Verified Safeguards
1. **Secret Isolation:** \`GEMINI_API_KEY\` and optional \`NASA_API_KEY\` exist solely in server \`process.env\` and are excluded from browser bundles and the deliverable ZIP archive.
2. **Allowlisted Outbound Requests:** Backend telemetry ingestion exclusively queries hardcoded \`services.swpc.noaa.gov\` and \`api.nasa.gov\` HTTPS endpoints with \`AbortController\` / \`httpx\` timeouts (5.5s).
3. **Path Confinement in ZIP Builder:** \`server/packageBuilder.ts\` reads strictly from an explicit allowlist of workspace paths and verifies \`resolved.startsWith(rootDir + path.sep)\`.
4. **Input Validation & Safe Rendering:** \`POST /api/explain\` clamps question length and enforces strict enum validation; React JSX text binding is used without \`dangerouslySetInnerHTML\`.
`;
  const qaMatrixMd = `# EVIDENCE-BASED QA & VERIFICATION REPORT (TEAM 09)

## Verification Methodology
This matrix strictly separates checks executed in the build workspace from external runtime checks requiring Docker or Python virtual environments.

| Check ID | Scope | Reproduction Command | Verification Scope |
|---|---|---|---|
| QA-01 | ETL Normalization, Analytics & AI Impact Schema | \`npm test\` (\`tests/spaceWeather.test.ts\`) | Executed locally with Node/tsx test runner |
| QA-02 | Complete Reproducible ZIP & Secret Hygiene | \`npm test\` (\`tests/packageIntegrity.test.ts\`) | Executed locally; verifies all source, tests, FastAPI & docs exist inside ZIP |
| QA-03 | TypeScript Strict Typecheck | \`npm run lint\` (\`tsc --noEmit\`) | Executed locally across frontend, server, and tests |
| QA-04 | Production Frontend Bundle | \`npm run build\` (\`vite build\`) | Executed locally; compiles React + Tailwind v4 into \`dist/\` |
| QA-05 | FastAPI Python Unit Tests | \`cd backend-fastapi && pytest\` | Runnable externally in Python 3.11+ environment (not executed where Python/FastAPI venv is absent) |
| QA-06 | Container Build | \`docker build -t cloud-dynasty-space-weather .\` | Runnable externally on a host with Docker daemon running |
`;
  const masterplanMd = `# CLOUD DYNASTY UNIVERSAL INTELLIGENCE ARCHITECTURE (CD-UIA)
## 20-Part Project Masterplan \u2014 Space Weather Intelligence Observatory

### PART 01 \u2014 EXECUTIVE SUMMARY
Cloud Dynasty Space Weather Intelligence combines a complete full-stack production implementation (React 19 + TypeScript + Vite 8 + Express + Python FastAPI parity service + automated test suite) with the Cloud Dynasty Master Brand & 12-Team Architecture.

### PART 02\u201306 \u2014 PROJECT UNDERSTANDING, 12 TEAMS & ROLE DISCOVERY
All 12 Teams coordinate end-to-end across science, ETL, backend APIs, responsible Gemini briefings, analytics, UI/UX, DevOps, QA, security, education, and product management, supported by three discovered specialist roles (Ionospheric Scintillation Modeling Specialist, Heliophysics Responsible-AI Ethics Reviewer, WCAG 2.2 Telemetry Auditor).

### PART 07\u201312 \u2014 SYSTEM ARCHITECTURE, INNOVATION LAB & SIMULATION LAB
- **Parallel Workstream A:** Live NOAA SWPC & NASA DONKI ingestion with 5-minute TTL cache and Solar Cycle 25 fallback archive.
- **Parallel Workstream B:** Grounded Gemini explanation engine + Eternal Ivory Light Realm classroom simulator & quiz.
- **Resilience Simulations:** Covers NASA \`DEMO_KEY\` rate limits (429), SWPC timeouts (5.5s abort), missing \`GEMINI_API_KEY\` fallback transparency, and concurrent classroom load caching.

### PART 13\u201320 \u2014 REPRODUCIBLE DELIVERY & ROADMAP
- **Phase 1 (Implemented in This Archive):** Complete runnable Node/TS/React application, Python FastAPI parity backend, root \`Dockerfile\`, GitHub Actions CI/CD, executable \`tests/\` suite, and full Cloud Dynasty architectural & SVG asset library.
- **Phase 2 (Roadmap):** Persistent TimescaleDB historical archive, multi-region edge caching, and WSA-Enlil 3D solar wind cone visualization.
`;
  const readmeMd = `# Cloud Dynasty \u2014 Space Weather Intelligence (Complete Reproducible Project)

**Tagline:** Beyond Boundaries, Beyond Time.  
**Signature:** Built on Vision, United by Purpose, Defined by Infinity.

## Quick Start (Primary Node.js / TypeScript Full-Stack Runtime)
\`\`\`bash
cp .env.example .env
# Optional: set GEMINI_API_KEY and NASA_API_KEY in .env
npm install
npm run lint
npm test
npm run build
# Development server (Vite HMR + Express):
npm run dev
# Production server (compiled bundle):
NODE_ENV=production npm start
\`\`\`
Open \`http://localhost:3000\`.

## Alternative Backend Parity Runtime (Python FastAPI)
\`\`\`bash
cd backend-fastapi
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
pytest
uvicorn main:app --reload --port 8000
\`\`\`

## Container Deployment
\`\`\`bash
docker build -t cloud-dynasty-space-weather .
docker run -p 3000:3000 -e GEMINI_API_KEY=your_key cloud-dynasty-space-weather
\`\`\`

## Repository Structure
- \`src/\` \u2014 Complete React 19 + TypeScript + Tailwind CSS v4 frontend observatory & Light Realm UI
- \`server.ts\` & \`server/\` \u2014 Express API server, NOAA SWPC & NASA DONKI ETL pipeline, Gemini explainer & ZIP packager
- \`backend-fastapi/\` \u2014 Functional Python FastAPI + Pydantic v2 + httpx implementation & pytest suite
- \`tests/\` \u2014 Executable automated tests (\`npm test\`) verifying telemetry, AI fallback schema, and ZIP integrity
- \`docs/cloud-dynasty-architecture/\` \u2014 Complete Cloud Dynasty Master Brand, SVG Design Assets, 12-Team RACI, OpenAPI & Masterplan
- \`IMPLEMENTATION_TRACKER.md\` \u2014 Persistent phase-by-phase implementation & verification status
`;
  return [
    { path: "README.md", category: "Overview", description: "Complete setup, test, FastAPI, and Docker execution guide", content: readmeMd },
    { path: `${prefix}/00-BRAND-IDENTITY/CLOUD_DYNASTY_BRAND_CONSTITUTION.md`, category: "Brand & Design Docs", description: "Celestial Sovereignty philosophy, palette, typography & Seven Pillars spec", content: brandConstitution },
    { path: `${prefix}/00-BRAND-IDENTITY/design-tokens.css`, category: "Brand & Design Docs", description: "Permanent :root CSS custom properties for Cloud Dynasty surfaces", content: CLOUD_DYNASTY_CSS_TOKENS },
    { path: `${prefix}/00-BRAND-IDENTITY/design-tokens.json`, category: "Brand & Design Docs", description: "Structured JSON design tokens for cross-platform UI alignment", content: JSON.stringify(CLOUD_DYNASTY_JSON_TOKENS, null, 2) },
    { path: `${prefix}/01-DESIGN-ASSETS/svg/cloud-dynasty-emblem.svg`, category: "Vector Design Assets", description: "Original Cloud Dynasty celestial compass & orbital rings emblem SVG", content: EMBLEM_SVG },
    { path: `${prefix}/01-DESIGN-ASSETS/svg/cloud-dynasty-wordmark.svg`, category: "Vector Design Assets", description: "Silver-ivory editorial Cloud Dynasty wordmark lockup SVG", content: WORDMARK_SVG },
    { path: `${prefix}/01-DESIGN-ASSETS/svg/sun-earth-magnetosphere-diagram.svg`, category: "Vector Design Assets", description: "Educational Sun-L1-Magnetosphere-Ionosphere interaction vector diagram", content: SUN_EARTH_DIAGRAM_SVG },
    { path: `${prefix}/01-DESIGN-ASSETS/svg/noaa-rsg-scales-matrix.svg`, category: "Vector Design Assets", description: "NOAA R (Radio), S (Radiation), and G (Geomagnetic) visual scale sheet SVG", content: NOAA_SCALES_SVG },
    { path: `${prefix}/01-DESIGN-ASSETS/svg/system-architecture-diagram.svg`, category: "Vector Design Assets", description: "End-to-end 12-team data ingestion, Gemini AI & observatory architecture SVG", content: SYSTEM_ARCHITECTURE_SVG },
    { path: `${prefix}/02-TEAM-ARCHITECTURE/12_TEAM_CHARTER_AND_RACI.md`, category: "Team Governance", description: "All 12 teams, discovered specialist roles & cross-team RACI matrix", content: teamCharterMd },
    { path: `${prefix}/02-TEAM-ARCHITECTURE/KNOWLEDGE_GRAPH.mmd`, category: "Team Governance", description: "Editable Mermaid dependency graph linking data feeds, teams & modules", content: knowledgeGraphMmd },
    { path: `${prefix}/03-SPACE-SCIENCE/SCIENTIFIC_FOUNDATION_AND_GLOSSARY.md`, category: "Space Science", description: "NOAA R/S/G taxonomy, communication rules & multi-level glossary", content: scientificFoundationMd },
    { path: `${prefix}/04-DATA-AND-BACKEND/openapi-spec.yaml`, category: "API Specification", description: "OpenAPI 3.1 contract for telemetry, AI briefing & package endpoints", content: openApiYaml },
    { path: `${prefix}/04-DATA-AND-BACKEND/sample-datasets/donki-reference-events.json`, category: "Sample Datasets", description: "Verified NASA DONKI reference flare & CME dataset", content: sampleDonkiEvents },
    { path: `${prefix}/04-DATA-AND-BACKEND/sample-datasets/noaa-scales-reference.json`, category: "Sample Datasets", description: "Official NOAA Space Weather Scales threshold reference", content: sampleNoaaScales },
    { path: `${prefix}/05-AI-ENGINEERING/RESPONSIBLE_AI_PROMPT_SPEC.md`, category: "AI Engineering", description: "Gemini grounding instructions, structured schema rules & fallback protocol", content: responsibleAiSpec },
    { path: `${prefix}/06-DEVOPS-AND-SECURITY/SECURITY_AND_COMPLIANCE_AUDIT.md`, category: "Security & QA Docs", description: "Team 10 security controls, secret boundaries & path-confinement rules", content: securityAuditMd },
    { path: `${prefix}/06-DEVOPS-AND-SECURITY/QA_VERIFICATION_MATRIX.md`, category: "Security & QA Docs", description: "Evidence-based QA matrix separating executed vs external checks", content: qaMatrixMd },
    { path: `${prefix}/07-PRODUCT-AND-ROADMAP/ARCHITECTURE_AND_PROJECT_MASTERPLAN.md`, category: "Product Masterplan", description: "Complete 20-part Cloud Dynasty UIA blueprint, Innovation & Simulation Labs", content: masterplanMd }
  ];
}
var cachedZipBuffer = null;
var cachedManifest = null;
var inFlightPackagePromise = null;
async function buildDeliverablePackage() {
  const sourceEntries = readWorkspaceSourceFiles();
  const docEntries = buildArchitectureDocsEntries();
  const seen = /* @__PURE__ */ new Set();
  const allEntries = [];
  for (const entry of [...sourceEntries, ...docEntries]) {
    if (seen.has(entry.path)) continue;
    seen.add(entry.path);
    allEntries.push(entry);
  }
  const zip = new JSZip();
  const items = [];
  for (const entry of allEntries) {
    zip.file(entry.path, entry.content);
    items.push({
      path: entry.path,
      category: entry.category,
      description: entry.description,
      sizeBytes: Buffer.byteLength(entry.content, "utf8")
    });
  }
  const buffer = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 6 }
  });
  const outputDir = path2.resolve(process.cwd(), "public", "downloads");
  const filename = "cloud-dynasty-space-weather-package.zip";
  const outputPath = path2.join(outputDir, filename);
  const finalDownloadPath = path2.join(outputDir, "cloud-dynasty-space-weather-package-final.zip");
  const rootFinalPath = path2.resolve(process.cwd(), "cloud-dynasty-space-weather-package-final.zip");
  const manifest = {
    filename,
    downloadUrl: "/api/package/download",
    generatedAtUtc: (/* @__PURE__ */ new Date()).toISOString(),
    totalFiles: items.length,
    totalSizeBytes: buffer.length,
    items
  };
  try {
    fs2.mkdirSync(outputDir, { recursive: true });
    fs2.writeFileSync(outputPath, buffer);
    fs2.writeFileSync(finalDownloadPath, buffer);
    fs2.writeFileSync(rootFinalPath, buffer);
    fs2.writeFileSync(path2.join(outputDir, "package-manifest.json"), JSON.stringify(manifest, null, 2), "utf8");
  } catch (err) {
    const code = err?.code;
    if (code !== "EROFS" && code !== "EACCES") {
      throw err;
    }
  }
  cachedZipBuffer = buffer;
  cachedManifest = manifest;
  return { buffer, manifest, outputPath };
}
async function getDeliverablePackage() {
  if (cachedZipBuffer && cachedManifest) {
    return { buffer: cachedZipBuffer, manifest: cachedManifest };
  }
  if (process.env.NODE_ENV === "production") {
    const outputDir = path2.resolve(process.cwd(), "public", "downloads");
    const zipPath = path2.join(outputDir, "cloud-dynasty-space-weather-package.zip");
    const manifestPath = path2.join(outputDir, "package-manifest.json");
    if (fs2.existsSync(zipPath) && fs2.existsSync(manifestPath)) {
      cachedZipBuffer = fs2.readFileSync(zipPath);
      cachedManifest = JSON.parse(fs2.readFileSync(manifestPath, "utf8"));
      return { buffer: cachedZipBuffer, manifest: cachedManifest };
    }
  }
  if (inFlightPackagePromise) {
    return inFlightPackagePromise;
  }
  inFlightPackagePromise = buildDeliverablePackage().then((built) => ({ buffer: built.buffer, manifest: built.manifest })).finally(() => {
    inFlightPackagePromise = null;
  });
  return inFlightPackagePromise;
}

// server/logicDesignEngine.ts
var FSM_STATE_BITS = {
  S0_NOMINAL_WATCH: "000",
  S1_SOLAR_ELEVATED: "001",
  S2_STORM_ACTIVE: "010",
  S3_SEVERE_SAFEGUARD: "011",
  S4_TELEMETRY_HOLD: "100"
};
function evaluateCombinationalGates(input) {
  const telemetryHoldGate = !input.telemetryObserved;
  const hfRadioFadeGate = input.rGe1 && input.telemetryObserved;
  const polarRadiationGate = input.sGe1 && input.telemetryObserved;
  const gicGridWatchGate = (input.gGe2 || input.bzSouth) && input.telemetryObserved;
  const spacecraftSafeguardGate = (Boolean(input.severeFlag) || input.rGe1 && input.sGe1 && input.bzSouth) && input.telemetryObserved;
  let nextFsmState = "S0_NOMINAL_WATCH";
  if (telemetryHoldGate) {
    nextFsmState = "S4_TELEMETRY_HOLD";
  } else if (spacecraftSafeguardGate) {
    nextFsmState = "S3_SEVERE_SAFEGUARD";
  } else if (gicGridWatchGate) {
    nextFsmState = "S2_STORM_ACTIVE";
  } else if (hfRadioFadeGate || polarRadiationGate) {
    nextFsmState = "S1_SOLAR_ELEVATED";
  }
  return {
    hfRadioFadeGate,
    polarRadiationGate,
    gicGridWatchGate,
    spacecraftSafeguardGate,
    telemetryHoldGate,
    nextFsmState,
    rtlStateBits: FSM_STATE_BITS[nextFsmState],
    booleanEquations: {
      telemetryHoldGate: "Y_HOLD = ~OBS",
      hfRadioFadeGate: "Y_HF   = R1 & OBS",
      polarRadiationGate: "Y_SEP  = S1 & OBS",
      gicGridWatchGate: "Y_GIC  = (G2 | BZ_S) & OBS",
      spacecraftSafeguardGate: "Y_SAFE = (SEV | (R1 & S1 & BZ_S)) & OBS",
      tmrVoter: "Y_TMR  = (A & B) | (B & C) | (A & C)"
    }
  };
}
function evaluateTmrVoter(a, b, c) {
  const votedOutput = a & b | b & c | a & c;
  const seuFaultDetected = !(a === b && b === c);
  let faultedChannel = "None";
  if (seuFaultDetected) {
    if (b === c && a !== b) faultedChannel = "Channel A";
    else if (a === c && b !== a) faultedChannel = "Channel B";
    else if (a === b && c !== a) faultedChannel = "Channel C";
  }
  return {
    channels: [a, b, c],
    votedOutput,
    seuFaultDetected,
    faultedChannel,
    booleanEquation: "Y = (A \xB7 B) + (B \xB7 C) + (A \xB7 C)"
  };
}
function evaluateSnapshotLogic(snapshot) {
  const rLevel = snapshot.scales.r.level;
  const sLevel = snapshot.scales.s.level;
  const gLevel = snapshot.scales.g.level;
  const bz = snapshot.latestSolarWind?.bzNt ?? 0;
  const coreObserved = snapshot.datasets.noaaScales.provenance === "OBSERVED" && snapshot.datasets.noaaSolarWind.provenance === "OBSERVED" && snapshot.datasets.noaaKp.provenance === "OBSERVED";
  const inputs = {
    rGe1: rLevel >= 1,
    sGe1: sLevel >= 1,
    gGe2: gLevel >= 2,
    bzSouth: bz <= -5,
    telemetryObserved: coreObserved,
    severeFlag: sLevel >= 3 || gLevel >= 4 || rLevel >= 4
  };
  return {
    inputs,
    outputs: evaluateCombinationalGates(inputs),
    tmrHealthyVoter: evaluateTmrVoter(1, 1, 1),
    evaluatedAtUtc: (/* @__PURE__ */ new Date()).toISOString()
  };
}

// server/apiCatalog.ts
import fs3 from "node:fs";
import path3 from "node:path";
var SPACE_WEATHER_PROVIDERS = ["nasa", "noaa", "swpc", "amentum.space"];
var ADOPTED_PROVIDERS = {
  "open-meteo": "Cloud-cover / terrestrial weather for aurora visibility (server/auroraConditions.ts)."
};
var IN_USE_PROVIDERS = {
  nasa: "DONKI flare/CME/geomagnetic-storm events already ingested by spaceWeatherService."
};
function loadApiLibrary(filePath = path3.resolve(process.cwd(), "data", "api-library-2026-12-08.json")) {
  const raw = JSON.parse(fs3.readFileSync(filePath, "utf8"));
  if (!Array.isArray(raw)) throw new Error("api-library JSON must be an array");
  return raw.filter((e) => e && typeof e === "object" && typeof e.provider === "string" && typeof e.category === "string");
}
function displayNameOf(e) {
  return e.name?.trim() || e.provider;
}
function classify(e) {
  const provider = e.provider.toLowerCase();
  if (IN_USE_PROVIDERS[provider]) return { relevance: "IN_USE", relevanceReason: IN_USE_PROVIDERS[provider] };
  if (ADOPTED_PROVIDERS[provider]) return { relevance: "ADOPTED", relevanceReason: ADOPTED_PROVIDERS[provider] };
  if (SPACE_WEATHER_PROVIDERS.some((p) => provider.includes(p)) || e.category === "space") {
    return { relevance: "CANDIDATE", relevanceReason: "Space/atmosphere domain. Verified 2026-12-09: needs an API-Key header (key not held), models are mission-planning tools (AE9/AP9 trapped radiation; NRLMSISE00/JB2008 density), not real-time space weather. APIs.guru listing last updated 2023." };
  }
  return { relevance: "NOT_RELEVANT", relevanceReason: "Outside the space-weather scope." };
}
function buildCatalogReport(library) {
  const seen = /* @__PURE__ */ new Set();
  let duplicates = 0;
  const byCategory = {};
  const byRelevance = { IN_USE: 0, ADOPTED: 0, CANDIDATE: 0, NOT_RELEVANT: 0 };
  const entries = library.map((e) => {
    const key = `${e.provider}|${e.name}|${e.documentation_url ?? ""}`.toLowerCase();
    if (seen.has(key)) duplicates += 1;
    seen.add(key);
    byCategory[e.category] = (byCategory[e.category] ?? 0) + 1;
    const c = classify(e);
    byRelevance[c.relevance] += 1;
    return { ...e, displayName: displayNameOf(e), ...c, usable: Boolean(e.endpoint) && (e.auth_type === "none" || e.auth_type === "api_key") };
  });
  return {
    total: library.length,
    uniqueByProviderAndName: seen.size,
    duplicates,
    blankNames: library.filter((e) => !e.name?.trim()).length,
    withEndpoint: library.filter((e) => e.endpoint).length,
    healthUnknown: library.filter((e) => e.health === "unknown").length,
    byCategory,
    byRelevance,
    entries
  };
}
function relevantEntries(report) {
  return report.entries.filter((e) => e.relevance !== "NOT_RELEVANT");
}

// server/modelRegistry.ts
var LIC = "Check upstream license before commercial use";
var MODEL_REGISTRY = [
  // ---- Explainer (short grounded JSON narration) -------------------------
  { id: "qwen3-8b", family: "Qwen3", vendor: "Alibaba", task: "explain", tier: "small", paramsB: 8, licenseNote: LIC, ollamaTag: "qwen3:8b", verification: "LISTED_BY_OPERATOR", tagEvidence: "OLLAMA_LIBRARY_SEEN", rationale: "Laptop-class size. Emits <think> reasoning; client strips it. Quality on this task NOT measured." },
  { id: "llama-3.1-8b", family: "Llama 3.1", vendor: "Meta", task: "explain", tier: "small", paramsB: 8, licenseNote: "Llama community license", ollamaTag: "llama3.1:8b", verification: "LISTED_BY_OPERATOR", tagEvidence: "OLLAMA_LIBRARY_SEEN", rationale: "Widely supported baseline. Quality on this task NOT measured." },
  { id: "phi-4-mini", family: "Phi-4-mini", vendor: "Microsoft", task: "explain", tier: "edge", paramsB: 3.8, licenseNote: LIC, ollamaTag: "phi4-mini", verification: "LISTED_BY_OPERATOR", tagEvidence: "NOT_CONFIRMED", rationale: "Small footprint for CPU-only hosts. Tag unconfirmed; quality NOT measured." },
  { id: "gemma-3-4b", family: "Gemma 3", vendor: "Google", task: "explain", tier: "edge", paramsB: 4, licenseNote: "Gemma terms of use", ollamaTag: "gemma3:4b", verification: "LISTED_BY_OPERATOR", tagEvidence: "OLLAMA_LIBRARY_SEEN", rationale: "Low-memory option; multilingual claims untested here. Quality NOT measured." },
  { id: "gpt-oss-20b", family: "gpt-oss", vendor: "OpenAI", task: "explain", tier: "medium", paramsB: 20, licenseNote: "Apache-2.0 (verify)", ollamaTag: "gpt-oss:20b", verification: "LISTED_BY_OPERATOR", tagEvidence: "OLLAMA_LIBRARY_SEEN", rationale: "Larger option when a GPU is present. Quality NOT measured." },
  { id: "llama-3.3-70b", family: "Llama 3.3", vendor: "Meta", task: "explain", tier: "large", paramsB: 70, licenseNote: "Llama community license", ollamaTag: "llama3.3:70b", verification: "LISTED_BY_OPERATOR", tagEvidence: "OLLAMA_LIBRARY_SEEN", rationale: "Server-class only. Quality NOT measured." },
  // ---- Embeddings / retrieval over glossary + docs -----------------------
  { id: "bge-m3", family: "BGE-M3", vendor: "BAAI", task: "embed", tier: "small", paramsB: null, licenseNote: LIC, ollamaTag: "bge-m3", verification: "LISTED_BY_OPERATOR", tagEvidence: "OLLAMA_LIBRARY_SEEN", rationale: "Multilingual (English/Hindi) glossary retrieval." },
  { id: "nomic-embed-text", family: "Nomic Embed Text", vendor: "Nomic", task: "embed", tier: "edge", paramsB: null, licenseNote: LIC, ollamaTag: "nomic-embed-text", verification: "LISTED_BY_OPERATOR", tagEvidence: "NOT_CONFIRMED", rationale: "Very light English retrieval." },
  { id: "all-minilm-l6-v2", family: "all-MiniLM-L6-v2", vendor: "Sentence Transformers", task: "embed", tier: "edge", paramsB: null, licenseNote: LIC, ollamaTag: "all-minilm", verification: "LISTED_BY_OPERATOR", tagEvidence: "NOT_CONFIRMED", rationale: "Tiny fallback embedder." },
  // ---- Vision (roadmap: SUVI / coronagraph imagery captioning) -----------
  { id: "qwen2.5-vl", family: "Qwen2.5-VL", vendor: "Alibaba", task: "vision", tier: "medium", paramsB: null, licenseNote: LIC, ollamaTag: "qwen2.5vl", verification: "LISTED_BY_OPERATOR", tagEvidence: "NOT_CONFIRMED", rationale: "Roadmap: caption solar imagery; not wired in v2.1." },
  { id: "florence-2", family: "Florence-2", vendor: "Microsoft", task: "vision", tier: "edge", paramsB: null, licenseNote: LIC, ollamaTag: null, verification: "LISTED_BY_OPERATOR", tagEvidence: "NOT_CONFIRMED", rationale: "Roadmap: lightweight image tagging." },
  // ---- Speech (roadmap: spoken alerts / Hindi voice briefing) ------------
  { id: "whisper-large-v3", family: "Whisper", vendor: "OpenAI", task: "speech-to-text", tier: "medium", paramsB: null, licenseNote: "MIT (verify)", ollamaTag: null, verification: "LISTED_BY_OPERATOR", tagEvidence: "NOT_CONFIRMED", rationale: "Roadmap: voice questions." },
  { id: "kokoro-tts", family: "Kokoro", vendor: "Kokoro", task: "text-to-speech", tier: "edge", paramsB: null, licenseNote: LIC, ollamaTag: null, verification: "LISTED_BY_OPERATOR", tagEvidence: "NOT_CONFIRMED", rationale: "Roadmap: spoken storm alerts." },
  // ---- Code (developer tooling only; never in the runtime path) ----------
  { id: "qwen3-coder", family: "Qwen3-Coder", vendor: "Alibaba", task: "code", tier: "large", paramsB: null, licenseNote: LIC, ollamaTag: null, verification: "LISTED_BY_OPERATOR", tagEvidence: "NOT_CONFIRMED", rationale: "Dev-time assistant only." },
  // ---- Names that appear only in the Hindi chat answer: not verifiable ----
  { id: "gemma-4", family: "Gemma 4", vendor: "Google", task: "explain", tier: "small", paramsB: null, licenseNote: "Unknown", ollamaTag: "gemma4", verification: "LISTED_BY_OPERATOR", tagEvidence: "OLLAMA_LIBRARY_SEEN", rationale: "Gemma 4 appears in the Ollama library listing (2026-12-09); sizes and license still to confirm." },
  { id: "deepseek-v4", family: "DeepSeek-V4", vendor: "DeepSeek", task: "explain", tier: "large", paramsB: null, licenseNote: "Unknown", ollamaTag: null, verification: "UNVERIFIED_NAME", tagEvidence: "NOT_CONFIRMED", rationale: 'Only a "v4-flash" variant was seen in a third-party benchmark; open-weight status unconfirmed.' },
  { id: "qwen3.8-27b", family: "Qwen3.8", vendor: "Alibaba", task: "explain", tier: "medium", paramsB: 27, licenseNote: "Unknown", ollamaTag: null, verification: "UNVERIFIED_NAME", tagEvidence: "NOT_CONFIRMED", rationale: "No corroboration found (Qwen3.5 exists; Qwen3.8 not seen). Treat as non-existent until proven." }
];
var TIER_ORDER = ["edge", "small", "medium", "large"];
function estimateMemoryGb(paramsB) {
  return paramsB == null ? null : Math.round((paramsB * 0.6 + 1.5) * 10) / 10;
}
function listModels(filter = {}) {
  return MODEL_REGISTRY.filter(
    (m) => (!filter.task || m.task === filter.task) && (filter.includeUnverified || m.verification !== "UNVERIFIED_NAME")
  );
}
function recommendModel(task, host) {
  const maxTier = host.hasGpu ? "large" : "small";
  const candidates = listModels({ task }).filter((m) => {
    if (TIER_ORDER.indexOf(m.tier) > TIER_ORDER.indexOf(maxTier)) return false;
    const need = estimateMemoryGb(m.paramsB);
    return need == null ? host.memoryGb >= 8 : need <= host.memoryGb;
  });
  candidates.sort((a, b) => TIER_ORDER.indexOf(b.tier) - TIER_ORDER.indexOf(a.tier) || (b.paramsB ?? 0) - (a.paramsB ?? 0));
  return candidates[0] ?? null;
}

// server/auroraConditions.ts
var OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast";
var POLE_LAT = 80.7;
var POLE_LON = -72.7;
var rad = (d) => d * Math.PI / 180;
var deg = (r) => r * 180 / Math.PI;
function geomagneticLatitude(lat, lon) {
  const s = Math.sin(rad(lat)) * Math.sin(rad(POLE_LAT)) + Math.cos(rad(lat)) * Math.cos(rad(POLE_LAT)) * Math.cos(rad(lon - POLE_LON));
  return deg(Math.asin(Math.max(-1, Math.min(1, s))));
}
function auroralBoundaryGeomagLat(kp) {
  const k = Math.max(0, Math.min(9, kp));
  return 66.5 - 2.4 * k;
}
function describeWmoWeatherCode(code) {
  if (typeof code !== "number" || !Number.isFinite(code)) return "Unavailable";
  if (code === 0) return "Clear sky";
  if (code === 1) return "Mainly clear";
  if (code === 2) return "Partly cloudy";
  if (code === 3) return "Overcast";
  if (code === 45 || code === 48) return "Fog / rime fog";
  if (code >= 51 && code <= 57) return "Drizzle";
  if (code >= 61 && code <= 67) return "Rain";
  if (code >= 71 && code <= 77) return "Snowfall";
  if (code >= 80 && code <= 82) return "Rain showers";
  if (code >= 85 && code <= 86) return "Snow showers";
  if (code >= 95 && code <= 99) return "Thunderstorm";
  return `WMO Code ${code}`;
}
function validateCoordinates(lat, lon) {
  const la = Number(lat);
  const lo = Number(lon);
  if (lat === "" || lon === "" || lat == null || lon == null || !Number.isFinite(la) || !Number.isFinite(lo)) {
    throw new RangeError("lat and lon must be finite numbers");
  }
  if (la < -90 || la > 90 || lo < -180 || lo > 180) throw new RangeError("lat must be in [-90,90] and lon in [-180,180]");
  return { lat: la, lon: lo };
}
function assessGeomagneticVisibility(geomagLat, kp) {
  const boundary = auroralBoundaryGeomagLat(kp);
  const absLat = Math.abs(geomagLat);
  if (absLat >= boundary + 3) return "likely";
  if (absLat >= boundary - 3) return "possible";
  return "unlikely";
}
function assessSky(cloudPct) {
  if (cloudPct == null) return "unknown";
  if (cloudPct <= 30) return "clear";
  if (cloudPct <= 70) return "partly-cloudy";
  return "overcast";
}
var CLOUD_CACHE_TTL_MS = 5 * 60 * 1e3;
var MAX_CLOUD_CACHE_ENTRIES = 128;
var cloudCoverCache = /* @__PURE__ */ new Map();
var inFlightMeteo = /* @__PURE__ */ new Map();
async function fetchOpenMeteoCurrent(lat, lon, fetchImpl = fetch, baseUrl = OPEN_METEO_URL, timeoutMs = 8e3) {
  const useCache = fetchImpl === fetch && baseUrl === OPEN_METEO_URL;
  const cacheKey = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  if (useCache) {
    const cached = cloudCoverCache.get(cacheKey);
    if (cached && cached.expiresAtMs > Date.now()) {
      return cached.value;
    }
    const pending = inFlightMeteo.get(cacheKey);
    if (pending) {
      return pending;
    }
  }
  const unavailable = {
    cloudCoverPct: null,
    weather: {
      temperatureC: null,
      windSpeedKmh: null,
      humidityPct: null,
      isDay: null,
      weatherSummary: "Unavailable"
    }
  };
  const runFetch = async () => {
    const url = `${baseUrl}?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&current=cloud_cover,temperature_2m,wind_speed_10m,relative_humidity_2m,is_day,weather_code&timezone=UTC`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchImpl(url, { signal: controller.signal, headers: { Accept: "application/json" } });
      if (!res.ok) return unavailable;
      const body = await res.json();
      const cur = body?.current;
      const v = cur?.cloud_cover;
      const pct = typeof v === "number" && v >= 0 && v <= 100 ? v : null;
      const reading = {
        cloudCoverPct: pct,
        weather: {
          temperatureC: typeof cur?.temperature_2m === "number" && Number.isFinite(cur.temperature_2m) ? cur.temperature_2m : null,
          windSpeedKmh: typeof cur?.wind_speed_10m === "number" && Number.isFinite(cur.wind_speed_10m) ? cur.wind_speed_10m : null,
          humidityPct: typeof cur?.relative_humidity_2m === "number" && Number.isFinite(cur.relative_humidity_2m) ? cur.relative_humidity_2m : null,
          isDay: typeof cur?.is_day === "number" ? cur.is_day === 1 : null,
          weatherSummary: describeWmoWeatherCode(cur?.weather_code)
        }
      };
      if (useCache && (pct !== null || reading.weather.temperatureC !== null)) {
        const now = Date.now();
        for (const [k, entry] of cloudCoverCache) {
          if (entry.expiresAtMs <= now) cloudCoverCache.delete(k);
        }
        if (cloudCoverCache.size >= MAX_CLOUD_CACHE_ENTRIES) {
          const oldestKey = cloudCoverCache.keys().next().value;
          if (oldestKey) cloudCoverCache.delete(oldestKey);
        }
        cloudCoverCache.set(cacheKey, { expiresAtMs: now + CLOUD_CACHE_TTL_MS, value: reading });
      }
      return reading;
    } catch {
      return unavailable;
    } finally {
      clearTimeout(timer);
    }
  };
  if (!useCache) {
    return runFetch();
  }
  const promise = runFetch().finally(() => {
    inFlightMeteo.delete(cacheKey);
  });
  inFlightMeteo.set(cacheKey, promise);
  return promise;
}
async function computeAuroraConditions(params) {
  const { lat, lon, kp } = params;
  const reading = await fetchOpenMeteoCurrent(lat, lon, params.fetchImpl ?? fetch, params.openMeteoUrl ?? OPEN_METEO_URL);
  const cloud = reading.cloudCoverPct;
  const gl = geomagneticLatitude(lat, lon);
  const vis = assessGeomagneticVisibility(gl, kp);
  const sky = assessSky(cloud);
  let overall = "poor";
  if (vis === "unlikely") overall = "poor";
  else if (sky === "overcast") overall = "poor";
  else if (vis === "likely" && (sky === "clear" || sky === "unknown")) overall = "good";
  else overall = "fair";
  return {
    latitude: lat,
    longitude: lon,
    kp,
    geomagneticLatitude: Math.round(gl * 10) / 10,
    boundaryGeomagLat: Math.round(auroralBoundaryGeomagLat(kp) * 10) / 10,
    geomagneticVisibility: vis,
    cloudCoverPct: cloud,
    skyAssessment: sky,
    overall,
    weather: reading.weather,
    provenance: { kp: params.kpProvenance ?? "NOAA SWPC", cloud: cloud == null ? "Open-Meteo (unavailable)" : "Open-Meteo", model: "APPROXIMATE_HEURISTIC" },
    fetchedAtUtc: (/* @__PURE__ */ new Date()).toISOString()
  };
}

// server/localLlmClient.ts
var DEFAULT_LOCAL_BASE_URL = "http://127.0.0.1:11434/v1";
var LOOPBACK = /* @__PURE__ */ new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);
function resolveLocalConfig(env = process.env) {
  const model = (env.LOCAL_LLM_MODEL || "").trim();
  if (!model) return null;
  const baseUrl = validateLocalEndpoint(env.LOCAL_LLM_BASE_URL || DEFAULT_LOCAL_BASE_URL, env.LOCAL_LLM_ALLOWED_HOSTS);
  const timeoutMs = Math.min(Math.max(Number(env.LOCAL_LLM_TIMEOUT_MS) || 6e4, 2e3), 3e5);
  return { baseUrl, model, timeoutMs };
}
function validateLocalEndpoint(raw, allowedHostsCsv) {
  let u;
  try {
    u = new URL(raw);
  } catch {
    throw new Error("LOCAL_LLM_BASE_URL is not a valid URL");
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("LOCAL_LLM_BASE_URL must be http(s)");
  if (u.username || u.password) throw new Error("LOCAL_LLM_BASE_URL must not embed credentials");
  const allowed = new Set((allowedHostsCsv || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean));
  const host = u.hostname.toLowerCase();
  if (!LOOPBACK.has(host) && !allowed.has(host)) {
    throw new Error(`Host "${host}" is not loopback and not listed in LOCAL_LLM_ALLOWED_HOSTS`);
  }
  return u.toString().replace(/\/+$/, "");
}
function extractJson(raw) {
  const trimmed = raw.replace(/<think>[\s\S]*?<\/think>/gi, "").trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("No JSON object in model output");
  return JSON.parse(trimmed.slice(start, end + 1));
}
var str = (v) => typeof v === "string" && v.trim().length > 0;
function validateBriefing(p) {
  return Boolean(
    p && str(p.eventTitle) && str(p.plainLanguageSummary) && str(p.scientificMechanism) && str(p.observedVsForecast) && str(p.uncertaintyAndLimits) && p.technologyImpacts && ["hfRadio", "gpsGnss", "satelliteOps", "powerGrid"].every((k) => str(p.technologyImpacts[k])) && Array.isArray(p.sourcesCited) && p.sourcesCited.length > 0 && p.sourcesCited.every((s) => typeof s === "string")
  );
}
function kpClaimsAreGrounded(briefing, allowedKp) {
  const text = JSON.stringify(briefing);
  const claims = [...text.matchAll(/\bKp\s*(?:index\s*)?(?:of|=|:)?\s*(\d(?:\.\d+)?)/gi)].map((m) => Number(m[1]));
  return claims.every((c) => allowedKp.some((k) => Math.abs(k - c) <= 0.5));
}
var SYSTEM = "You are the Cloud Dynasty space-weather explainer. Use ONLY the telemetry JSON provided. Never invent numbers, never predict beyond the provided data, state uncertainty. Reply with JSON only.";
async function generateLocalExplanation(params) {
  const { config, telemetry, allowedKp, audienceLevel = "beginner", fetchImpl = fetch } = params;
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs);
  try {
    const res = await fetchImpl(`${config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        model: config.model,
        temperature: 0.2,
        stream: false,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM },
          {
            role: "user",
            content: `Audience: ${audienceLevel}. Telemetry:
${JSON.stringify(telemetry)}
Return ONLY JSON with keys: eventTitle, plainLanguageSummary, scientificMechanism, observedVsForecast, technologyImpacts{hfRadio,gpsGnss,satelliteOps,powerGrid}, uncertaintyAndLimits, sourcesCited[].`
          }
        ]
      })
    });
    if (!res.ok) throw new Error(`Local LLM HTTP ${res.status}`);
    const body = await res.json();
    const content = body?.choices?.[0]?.message?.content;
    if (typeof content !== "string") throw new Error("Local LLM returned no content");
    const parsed = extractJson(content);
    if (!validateBriefing(parsed)) throw new Error("Local LLM JSON failed schema validation");
    if (!kpClaimsAreGrounded(parsed, allowedKp)) throw new Error("Local LLM cited a Kp value not present in telemetry");
    return {
      mode: "local-open-weight",
      provider: "Local OpenAI-compatible runtime",
      model: config.model,
      latencyMs: Date.now() - started,
      briefing: parsed,
      disclaimer: "AI narration of NOAA/NASA telemetry. Numbers come from the deterministic engine; not an official forecast."
    };
  } finally {
    clearTimeout(timer);
  }
}

// server/catalogRoutes.ts
var TASKS = ["explain", "embed", "vision", "speech-to-text", "text-to-speech", "code"];
function latestKp(snapshot) {
  const series = Array.isArray(snapshot?.kpSeries) ? snapshot.kpSeries : [];
  for (let i = series.length - 1; i >= 0; i -= 1) {
    const s = series[i];
    if (s && typeof s.kpValue === "number" && s.status !== "Sample" && s.status !== "Simulated") {
      return { kp: s.kpValue, provenance: `NOAA SWPC (${s.status})` };
    }
  }
  return null;
}
function registerCatalogRoutes(app, deps) {
  const env = deps.env ?? process.env;
  let cachedCatalogPayload = null;
  const getCatalogPayload = () => {
    if (!cachedCatalogPayload) {
      const r = buildCatalogReport(loadApiLibrary(deps.libraryPath));
      const { entries: _all, ...summary } = r;
      cachedCatalogPayload = { summary, relevant: relevantEntries(r) };
    }
    return cachedCatalogPayload;
  };
  const limit = deps.limiter ?? ((_req, _res, next) => next && next());
  app.get("/api/models", (req, res) => {
    const task = TASKS.includes(req.query?.task) ? req.query.task : void 0;
    const hasGpu = req.query?.hasGpu === "true";
    const memoryGb = Math.min(Math.max(Number(req.query?.memoryGb) || 8, 1), 1024);
    const models = listModels({ task, includeUnverified: req.query?.includeUnverified === "true" });
    res.json({
      count: listModels({ task }).length,
      models: models.map((m) => ({ ...m, estMemoryGb: estimateMemoryGb(m.paramsB) })),
      recommendation: recommendModel(task ?? "explain", { hasGpu, memoryGb }),
      localRuntimeConfigured: resolveLocalConfigSafe(env) !== null,
      note: "No benchmark figures are bundled. Measure latency on your own host."
    });
  });
  app.get("/api/api-catalog", (_req, res) => {
    try {
      res.json(getCatalogPayload());
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "catalog unavailable" });
    }
  });
  app.get("/api/aurora", limit, async (req, res) => {
    try {
      const { lat, lon } = validateCoordinates(req.query?.lat, req.query?.lon);
      const kp = latestKp(await deps.getSnapshot());
      if (!kp) return res.status(503).json({ error: "No observed Kp available" });
      res.json(await computeAuroraConditions({ lat, lon, kp: kp.kp, kpProvenance: kp.provenance, fetchImpl: deps.fetchImpl, openMeteoUrl: deps.openMeteoUrl }));
    } catch (err) {
      if (err instanceof RangeError) return res.status(400).json({ error: err.message });
      res.status(500).json({ error: err instanceof Error ? err.message : "aurora conditions failed" });
    }
  });
  app.post("/api/explain-local", limit, async (req, res) => {
    const cfg = resolveLocalConfigSafe(env);
    if (!cfg) return res.status(503).json({ error: "Local LLM not configured (set LOCAL_LLM_MODEL). Use /api/explain instead." });
    try {
      const body = req.body ?? {};
      const audienceLevel = body.audienceLevel === "intermediate" || body.audienceLevel === "advanced" ? body.audienceLevel : "beginner";
      const snapshot = await deps.getSnapshot();
      const kp = latestKp(snapshot);
      const telemetry = {
        kp: kp?.kp ?? null,
        maxKp24h: snapshot?.analytics?.maxKp24h ?? null,
        scales: { r: snapshot?.scales?.r?.level ?? null, s: snapshot?.scales?.s?.level ?? null, g: snapshot?.scales?.g?.level ?? null },
        xrayClass: snapshot?.latestGoesXray?.flareClass ?? null,
        protonPfu: snapshot?.latestGoesProton?.fluxPfu ?? null,
        freshness: snapshot?.dataFreshnessStatus ?? null,
        topEvent: snapshot?.events?.[0]?.id ?? null
      };
      const allowedKp = [kp?.kp, snapshot?.analytics?.maxKp24h].filter((v) => typeof v === "number");
      res.json(await generateLocalExplanation({ config: cfg, telemetry, allowedKp, audienceLevel, fetchImpl: deps.fetchImpl }));
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : "local explanation failed", fallbackEndpoint: "/api/explain" });
    }
  });
}
function resolveLocalConfigSafe(env) {
  try {
    return resolveLocalConfig(env);
  } catch {
    return null;
  }
}

// server.ts
dotenv.config();
var PORT = Number(process.env.PORT) || 3e3;
function createRateLimiter(maxRequests, windowMs) {
  const buckets = /* @__PURE__ */ new Map();
  return (req, res, next) => {
    const ip = req.ip || req.socket.remoteAddress || "unknown";
    const now = Date.now();
    if (buckets.size > 1e3) {
      for (const [k, v] of buckets) {
        if (now >= v.resetAtMs) buckets.delete(k);
      }
    }
    const entry = buckets.get(ip);
    if (!entry || now >= entry.resetAtMs) {
      buckets.set(ip, { count: 1, resetAtMs: now + windowMs });
      return next();
    }
    if (entry.count >= maxRequests) {
      res.setHeader("Retry-After", String(Math.ceil((entry.resetAtMs - now) / 1e3)));
      return res.status(429).json({ error: "Rate limit exceeded. Please wait before retrying." });
    }
    entry.count += 1;
    return next();
  };
}
async function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "256kb" }));
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    next();
  });
  const allowedOrigins = new Set(
    (process.env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean)
  );
  if (process.env.APP_URL && process.env.APP_URL !== "MY_APP_URL") {
    allowedOrigins.add(process.env.APP_URL.trim());
  }
  if (process.env.VERCEL_URL) {
    allowedOrigins.add(`https://${process.env.VERCEL_URL.trim()}`);
  }
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    allowedOrigins.add(`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL.trim()}`);
  }
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    const isAllowed = !origin || process.env.NODE_ENV !== "production" || allowedOrigins.has(origin);
    if (origin && isAllowed) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    }
    if (req.method === "OPTIONS") {
      return res.status(isAllowed ? 204 : 403).end();
    }
    return next();
  });
  app.use((req, res, next) => {
    const start = Date.now();
    res.on("finish", () => {
      if (req.path.startsWith("/api/")) {
        console.log(
          JSON.stringify({
            ts: (/* @__PURE__ */ new Date()).toISOString(),
            method: req.method,
            path: req.path,
            status: res.statusCode,
            durationMs: Date.now() - start
          })
        );
      }
    });
    next();
  });
  initHistoryStore();
  if (!process.env.VERCEL && process.env.NODE_ENV !== "test") {
    void getDeliverablePackage().catch((err) => {
      console.error("Background package warm-up error:", err);
    });
  }
  const explainLimiter = createRateLimiter(20, 6e4);
  const refreshLimiter = createRateLimiter(12, 6e4);
  app.get("/api/health", (_req, res) => {
    res.json({
      status: "nominal",
      service: "cloud-dynasty-space-weather-intelligence",
      runtime: process.env.NODE_ENV === "production" ? "production-node" : "development",
      timestampUtc: (/* @__PURE__ */ new Date()).toISOString()
    });
  });
  app.get("/api/space-weather", (req, res, next) => {
    if (req.query.refresh === "true") {
      return refreshLimiter(req, res, next);
    }
    return next();
  }, async (req, res) => {
    try {
      const forceRefresh = req.query.refresh === "true";
      const snapshot = await getSpaceWeatherSnapshot(forceRefresh);
      res.json(snapshot);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unable to fetch telemetry";
      res.status(500).json({ error: msg });
    }
  });
  app.get("/api/history", (req, res) => {
    try {
      const rawLimit = Number(req.query.limit ?? 48);
      const limit = Number.isFinite(rawLimit) ? rawLimit : 48;
      res.json(queryRecentHistory(limit));
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unable to read historical observations";
      res.status(500).json({ error: msg });
    }
  });
  app.post("/api/explain", explainLimiter, async (req, res) => {
    try {
      const body = req.body ?? {};
      const eventId = typeof body.eventId === "string" ? body.eventId.slice(0, 140) : void 0;
      const rawQuestion = typeof body.question === "string" ? body.question.trim().slice(0, 400) : void 0;
      const audienceLevel = body.audienceLevel === "intermediate" || body.audienceLevel === "advanced" ? body.audienceLevel : "beginner";
      const providerPreference = body.providerPreference === "gemini" || body.providerPreference === "openai-free" ? body.providerPreference : "auto";
      const snapshot = await getSpaceWeatherSnapshot(false);
      const matchedEvent = eventId ? snapshot.events.find((e) => e.id === eventId) ?? snapshot.events[0] ?? null : snapshot.events[0] ?? null;
      const explanation = await generateSpaceWeatherExplanation({
        event: matchedEvent,
        snapshot,
        question: rawQuestion || void 0,
        audienceLevel,
        providerPreference
      });
      res.json(explanation);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Explanation generation failed";
      res.status(500).json({ error: msg });
    }
  });
  registerCatalogRoutes(app, { getSnapshot: () => getSpaceWeatherSnapshot(false), limiter: explainLimiter });
  app.get("/api/logic/evaluate", async (_req, res) => {
    try {
      const snapshot = await getSpaceWeatherSnapshot(false);
      res.json(evaluateSnapshotLogic(snapshot));
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Logic evaluation failed";
      res.status(500).json({ error: msg });
    }
  });
  app.get("/api/package/manifest", async (_req, res) => {
    try {
      const { manifest } = await getDeliverablePackage();
      res.json(manifest);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Manifest unavailable";
      res.status(500).json({ error: msg });
    }
  });
  app.get("/api/package/download", async (_req, res) => {
    try {
      const { buffer, manifest } = await getDeliverablePackage();
      res.setHeader("Content-Type", "application/zip");
      res.setHeader("Content-Disposition", `attachment; filename="${manifest.filename}"`);
      res.setHeader("Content-Length", String(buffer.length));
      res.send(buffer);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Archive download failed";
      res.status(500).json({ error: msg });
    }
  });
  app.use("/downloads", express.static(path4.resolve(process.cwd(), "public", "downloads")));
  const NOAA_IMAGERY_ALLOWLIST = {
    "suvi-195": {
      url: "https://services.swpc.noaa.gov/images/animations/suvi/primary/195/latest.png",
      contentType: "image/png"
    },
    "suvi-304": {
      url: "https://services.swpc.noaa.gov/images/animations/suvi/primary/304/latest.png",
      contentType: "image/png"
    },
    "aurora-north": {
      url: "https://services.swpc.noaa.gov/images/aurora-forecast-northern-hemisphere.jpg",
      contentType: "image/jpeg"
    },
    "aurora-south": {
      url: "https://services.swpc.noaa.gov/images/aurora-forecast-southern-hemisphere.jpg",
      contentType: "image/jpeg"
    }
  };
  const IMAGERY_FRESH_TTL_MS = 5 * 60 * 1e3;
  const IMAGERY_STALE_GRACE_MS = 15 * 60 * 1e3;
  const imageryCache = /* @__PURE__ */ new Map();
  const inFlightImagery = /* @__PURE__ */ new Map();
  app.get("/api/noaa-imagery/:channel", async (req, res) => {
    const channel = String(req.params.channel || "");
    const target = NOAA_IMAGERY_ALLOWLIST[channel];
    if (!target) {
      return res.status(404).json({ error: "Unknown NOAA imagery channel" });
    }
    const now = Date.now();
    const cached = imageryCache.get(channel);
    if (cached && cached.expiresAtMs > now) {
      res.setHeader("Content-Type", cached.contentType);
      res.setHeader("Cache-Control", "public, max-age=300");
      res.setHeader("X-Imagery-Status", "fresh-cache");
      return res.send(cached.buf);
    }
    let pending = inFlightImagery.get(channel);
    if (!pending) {
      pending = (async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 7e3);
        try {
          const upstream = await fetch(target.url, { signal: controller.signal });
          if (!upstream.ok) {
            throw new Error(`NOAA imagery HTTP ${upstream.status}`);
          }
          const rawCt = (upstream.headers.get("content-type") || target.contentType).split(";")[0].trim().toLowerCase();
          if (!rawCt.startsWith("image/")) {
            throw new Error(`Unexpected upstream content-type: ${rawCt}`);
          }
          const arrBuf = await upstream.arrayBuffer();
          const buf = Buffer.from(arrBuf);
          if (buf.length === 0 || buf.length > 10 * 1024 * 1024) {
            throw new Error("Invalid imagery payload size");
          }
          const fetchedNow = Date.now();
          imageryCache.set(channel, {
            expiresAtMs: fetchedNow + IMAGERY_FRESH_TTL_MS,
            staleUntilMs: fetchedNow + IMAGERY_FRESH_TTL_MS + IMAGERY_STALE_GRACE_MS,
            contentType: rawCt,
            buf
          });
          return { contentType: rawCt, buf };
        } finally {
          clearTimeout(timer);
        }
      })().finally(() => {
        inFlightImagery.delete(channel);
      });
      inFlightImagery.set(channel, pending);
    }
    try {
      const fresh = await pending;
      res.setHeader("Content-Type", fresh.contentType);
      res.setHeader("Cache-Control", "public, max-age=300");
      res.setHeader("X-Imagery-Status", "live");
      return res.send(fresh.buf);
    } catch {
      if (cached && cached.staleUntilMs > Date.now()) {
        res.setHeader("Content-Type", cached.contentType);
        res.setHeader("Cache-Control", "public, max-age=60");
        res.setHeader("X-Imagery-Status", "stale-grace");
        return res.send(cached.buf);
      }
      return res.status(503).json({ error: "NOAA imagery temporarily unavailable" });
    }
  });
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API route not found" });
  });
  if (process.env.NODE_ENV !== "production" && process.env.NODE_ENV !== "test") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else if (process.env.NODE_ENV === "production" && !process.env.VERCEL) {
    const distDir = path4.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path4.join(distDir, "index.html"));
    });
  }
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const syntaxErr = err;
    if (syntaxErr?.type === "entity.parse.failed" || syntaxErr?.status === 400) {
      return res.status(400).json({ error: "Malformed JSON request body." });
    }
    if (req.path.startsWith("/api/")) {
      return res.status(500).json({ error: "Internal server error." });
    }
    return next(err);
  });
  return app;
}
var isDirectExecution = typeof process.argv[1] === "string" && (process.argv[1].endsWith("server.ts") || process.argv[1].endsWith("server.mjs"));
if (isDirectExecution) {
  createApp().then((app) => {
    const server = app.listen(PORT, "0.0.0.0", () => {
      console.log(
        JSON.stringify({
          ts: (/* @__PURE__ */ new Date()).toISOString(),
          event: "server_started",
          port: PORT,
          env: process.env.NODE_ENV || "development"
        })
      );
    });
    const shutdown = (signal) => {
      console.log(JSON.stringify({ ts: (/* @__PURE__ */ new Date()).toISOString(), event: "shutdown_initiated", signal }));
      server.close(() => {
        closeHistoryStore();
        process.exit(0);
      });
      setTimeout(() => {
        closeHistoryStore();
        process.exit(0);
      }, 5e3).unref();
    };
    process.on("SIGTERM", () => shutdown("SIGTERM"));
    process.on("SIGINT", () => shutdown("SIGINT"));
  });
}
export {
  createApp
};
