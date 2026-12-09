-- Cloud Dynasty Space Weather Intelligence — SQLite Historical Schema (Migration 001)
-- Enforces UTC timestamps, source provenance, and primary-key deduplication.

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at_utc TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS solar_wind_history (
  timestamp_utc TEXT NOT NULL,
  source TEXT NOT NULL,
  speed_kms INTEGER NOT NULL,
  density_cm3 REAL NOT NULL,
  bz_nt REAL NOT NULL,
  bt_nt REAL NOT NULL,
  provenance TEXT NOT NULL CHECK (provenance IN ('OBSERVED', 'STALE')),
  ingested_at_utc TEXT NOT NULL,
  PRIMARY KEY (timestamp_utc, source)
);

CREATE INDEX IF NOT EXISTS idx_solar_wind_ts ON solar_wind_history (timestamp_utc DESC);

CREATE TABLE IF NOT EXISTS kp_history (
  timestamp_utc TEXT NOT NULL,
  source TEXT NOT NULL,
  kp_value REAL NOT NULL,
  status TEXT NOT NULL,
  g_scale TEXT NOT NULL,
  provenance TEXT NOT NULL CHECK (provenance IN ('OBSERVED', 'FORECAST', 'STALE')),
  ingested_at_utc TEXT NOT NULL,
  PRIMARY KEY (timestamp_utc, source)
);

CREATE INDEX IF NOT EXISTS idx_kp_ts ON kp_history (timestamp_utc DESC);

CREATE TABLE IF NOT EXISTS goes_xray_history (
  timestamp_utc TEXT NOT NULL,
  satellite INTEGER NOT NULL,
  energy_channel TEXT NOT NULL,
  flux_wm2 REAL NOT NULL,
  flare_class TEXT NOT NULL,
  r_scale_level INTEGER NOT NULL,
  provenance TEXT NOT NULL CHECK (provenance IN ('OBSERVED', 'STALE')),
  ingested_at_utc TEXT NOT NULL,
  PRIMARY KEY (timestamp_utc, satellite, energy_channel)
);

CREATE INDEX IF NOT EXISTS idx_goes_xray_ts ON goes_xray_history (timestamp_utc DESC);

CREATE TABLE IF NOT EXISTS goes_proton_history (
  timestamp_utc TEXT NOT NULL,
  satellite INTEGER NOT NULL,
  energy_channel TEXT NOT NULL,
  flux_pfu REAL NOT NULL,
  s_scale_level INTEGER NOT NULL,
  provenance TEXT NOT NULL CHECK (provenance IN ('OBSERVED', 'STALE')),
  ingested_at_utc TEXT NOT NULL,
  PRIMARY KEY (timestamp_utc, satellite, energy_channel)
);

CREATE INDEX IF NOT EXISTS idx_goes_proton_ts ON goes_proton_history (timestamp_utc DESC);

CREATE TABLE IF NOT EXISTS solar_events_history (
  event_id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  official_classification TEXT NOT NULL,
  severity_scale TEXT NOT NULL,
  severity_rank INTEGER NOT NULL,
  start_time_utc TEXT NOT NULL,
  peak_time_utc TEXT,
  measured_speed_kms INTEGER,
  kp_index REAL,
  summary_note TEXT NOT NULL,
  source_url TEXT NOT NULL,
  provenance TEXT NOT NULL CHECK (provenance IN ('OBSERVED', 'FORECAST', 'STALE')),
  ingested_at_utc TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_events_start_ts ON solar_events_history (start_time_utc DESC);

CREATE TABLE IF NOT EXISTS ingestion_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fetched_at_utc TEXT NOT NULL,
  freshness_status TEXT NOT NULL,
  datasets_json TEXT NOT NULL
);
