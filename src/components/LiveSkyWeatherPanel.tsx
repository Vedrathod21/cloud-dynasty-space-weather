import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Cloud, Compass, Crosshair, Droplets, Eye, MapPin, RefreshCw, Sun, Thermometer, Wind } from 'lucide-react';
import type { AuroraConditionsResponse } from '../types/spaceWeather';

interface PresetLocation {
  id: string;
  label: string;
  region: string;
  lat: number;
  lon: number;
}

const PRESET_LOCATIONS: PresetLocation[] = [
  { id: 'fairbanks', label: 'Fairbanks', region: 'Alaska, US', lat: 64.84, lon: -147.72 },
  { id: 'tromso', label: 'Tromsø', region: 'Norway', lat: 69.65, lon: 18.96 },
  { id: 'reykjavik', label: 'Reykjavík', region: 'Iceland', lat: 64.15, lon: -21.94 },
  { id: 'toronto', label: 'Toronto', region: 'Canada', lat: 43.65, lon: -79.38 },
  { id: 'london', label: 'London', region: 'United Kingdom', lat: 51.51, lon: -0.13 },
  { id: 'delhi', label: 'New Delhi', region: 'India', lat: 28.61, lon: 77.21 },
];

interface LiveSkyWeatherPanelProps {
  useLocalTime: boolean;
  onExploreAuroraCuriosity?: (prompt: string) => void;
}

function verdictTone(overall: AuroraConditionsResponse['overall']): { text: string; border: string; label: string } {
  if (overall === 'good') {
    return {
      text: 'text-emerald-300',
      border: 'border-emerald-500/40',
      label: 'Favorable Sky + Geomagnetic Alignment',
    };
  }
  if (overall === 'fair') {
    return {
      text: 'text-[#C8A96B]',
      border: 'border-[#C8A96B]/45',
      label: 'Marginal or Partially Obscured',
    };
  }
  return {
    text: 'text-[#AAB7C8]',
    border: 'border-[#252F3D]',
    label: 'Low Visibility / Overcast / Low Latitude',
  };
}

export const LiveSkyWeatherPanel: React.FC<LiveSkyWeatherPanelProps> = ({
  useLocalTime,
  onExploreAuroraCuriosity,
}) => {
  const [selectedPresetId, setSelectedPresetId] = useState<string>('fairbanks');
  const [activeLabel, setActiveLabel] = useState<string>('Fairbanks, Alaska, US');
  const [coords, setCoords] = useState<{ lat: number; lon: number }>({ lat: 64.84, lon: -147.72 });
  const [latInput, setLatInput] = useState<string>('64.84');
  const [lonInput, setLonInput] = useState<string>('-147.72');

  const [data, setData] = useState<AuroraConditionsResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [geoPending, setGeoPending] = useState<boolean>(false);

  const abortRef = useRef<AbortController | null>(null);

  const loadConditions = useCallback(async (lat: number, lon: number, label: string) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);
    setActiveLabel(label);
    try {
      const res = await fetch(`/api/aurora?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`, {
        signal: controller.signal,
      });
      const body = await res.json();
      if (!res.ok) {
        throw new Error(body?.error || 'Unable to fetch live sky & aurora conditions.');
      }
      if (!controller.signal.aborted) {
        setData(body as AuroraConditionsResponse);
      }
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (!controller.signal.aborted) {
        setError(err instanceof Error ? err.message : 'Unable to reach live weather/aurora service.');
      }
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    loadConditions(coords.lat, coords.lon, activeLabel);
    return () => {
      abortRef.current?.abort();
    };
    // Initial fetch on mount for default station
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectPreset = (loc: PresetLocation) => {
    setSelectedPresetId(loc.id);
    setCoords({ lat: loc.lat, lon: loc.lon });
    setLatInput(String(loc.lat));
    setLonInput(String(loc.lon));
    loadConditions(loc.lat, loc.lon, `${loc.label}, ${loc.region}`);
  };

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const lat = Number(latInput);
    const lon = Number(lonInput);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      setError('Enter valid coordinates: Latitude between -90 and 90, Longitude between -180 and 180.');
      return;
    }
    setSelectedPresetId('custom');
    const roundedLat = Math.round(lat * 100) / 100;
    const roundedLon = Math.round(lon * 100) / 100;
    setCoords({ lat: roundedLat, lon: roundedLon });
    loadConditions(roundedLat, roundedLon, `Custom Coordinates (${roundedLat}°, ${roundedLon}°)`);
  };

  const handleUseMyLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setError('Browser geolocation is unavailable in this environment. Enter coordinates or pick a station.');
      return;
    }
    setGeoPending(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeoPending(false);
        const lat = Math.round(pos.coords.latitude * 100) / 100;
        const lon = Math.round(pos.coords.longitude * 100) / 100;
        setSelectedPresetId('geolocation');
        setCoords({ lat, lon });
        setLatInput(String(lat));
        setLonInput(String(lon));
        loadConditions(lat, lon, `Your Location (${lat}°, ${lon}°)`);
      },
      () => {
        setGeoPending(false);
        setError('Location permission denied or timed out. Select a preset station or enter latitude/longitude.');
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  };

  const weather = data?.weather;
  const verdict = data ? verdictTone(data.overall) : null;

  return (
    <section
      id="sky-weather"
      aria-labelledby="sky-weather-heading"
      className="mt-12 rounded-[14px] border border-[#252F3D] bg-[#080F1D]/90 p-6 md:p-8 cd-glow-surface"
    >
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 pb-6 border-b border-[#252F3D]">
        <div>
          <p className="font-cd-mono text-xs tracking-[0.18em] text-[#C8A96B] mb-2">
            LIVE SKY &amp; AURORA OBSERVATORY · OPEN-METEO + NOAA KP
          </p>
          <h2 id="sky-weather-heading" className="font-cd-heading text-2xl md:text-3xl font-semibold text-[#F4F3EF]">
            Real-Time Local Weather &amp; Geomagnetic Viewing Horizon
          </h2>
          <p className="text-xs md:text-sm text-[#929CAB] mt-2 max-w-2xl leading-relaxed">
            Combines live atmospheric weather from Open-Meteo with current NOAA Planetary Kp to estimate whether skies and geomagnetic latitude align. Aurora boundary calculations are clearly tagged as approximate heuristics.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-end">
          <button
            type="button"
            onClick={handleUseMyLocation}
            disabled={geoPending || loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-[9px] cd-btn-metallic text-[#F4F3EF] whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Crosshair className="w-3.5 h-3.5 text-[#C8A96B]" />
            {geoPending ? 'Locating...' : 'Use My Location'}
          </button>
          <button
            type="button"
            onClick={() => loadConditions(coords.lat, coords.lon, activeLabel)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-[9px] border border-[#252F3D] bg-[#030509] text-[#D9E0E8] hover:border-[#C8A96B]/60 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh Sky
          </button>
        </div>
      </div>

      {/* Station Presets + Coordinate Form */}
      <div className="pt-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {PRESET_LOCATIONS.map((loc) => (
            <button
              key={loc.id}
              type="button"
              onClick={() => handleSelectPreset(loc)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-[8px] border transition-colors whitespace-nowrap ${
                selectedPresetId === loc.id
                  ? 'border-[#C8A96B] bg-[#101827] text-[#F4F3EF]'
                  : 'border-[#252F3D] bg-[#030509] text-[#929CAB] hover:text-[#F4F3EF] hover:border-[#AAB7C8]/50'
              }`}
            >
              <MapPin className="w-3 h-3 text-[#C8A96B]" />
              {loc.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleCustomSubmit} className="flex flex-wrap items-center gap-2">
          <label htmlFor="sky-lat" className="font-cd-mono text-[11px] text-[#929CAB]">
            Lat
          </label>
          <input
            id="sky-lat"
            type="number"
            step="0.01"
            min={-90}
            max={90}
            value={latInput}
            onChange={(e) => setLatInput(e.target.value)}
            className="w-24 px-2.5 py-1.5 text-xs font-cd-mono rounded-[8px] bg-[#030509] border border-[#252F3D] text-[#F4F3EF] focus:border-[#C8A96B]"
          />
          <label htmlFor="sky-lon" className="font-cd-mono text-[11px] text-[#A3ADBB]">
            Lon
          </label>
          <input
            id="sky-lon"
            type="number"
            step="0.01"
            min={-180}
            max={180}
            value={lonInput}
            onChange={(e) => setLonInput(e.target.value)}
            className="w-24 px-2.5 py-1.5 text-xs font-cd-mono rounded-[8px] bg-[#030509] border border-[#252F3D] text-[#F4F3EF] focus:border-[#C8A96B]"
          />
          <button
            type="submit"
            disabled={loading}
            className="px-3 py-1.5 text-xs font-medium rounded-[8px] border border-[#252F3D] bg-[#101827] text-[#F4F3EF] hover:border-[#C8A96B] transition-colors whitespace-nowrap"
          >
            Check Coordinates
          </button>
        </form>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-4 rounded-[10px] border border-rose-500/40 bg-rose-950/30 p-3.5 text-xs text-rose-200 flex flex-wrap items-center justify-between gap-3"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => loadConditions(coords.lat, coords.lon, activeLabel)}
            className="px-3 py-1 rounded-[7px] border border-rose-400/50 bg-rose-900/40 text-rose-100 hover:bg-rose-800/50 transition-colors whitespace-nowrap"
          >
            Retry Weather Check
          </button>
        </div>
      )}

      {loading && !data ? (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mt-6">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-28 rounded-[12px] bg-[#030509] border border-[#252F3D] animate-pulse" />
          ))}
        </div>
      ) : data ? (
        <div className="mt-6 space-y-5">
          {/* Active Station Banner + Overall Heuristic Verdict */}
          <div className={`rounded-[12px] border ${verdict?.border ?? 'border-[#252F3D]'} bg-[#030509] p-4 flex flex-col md:flex-row md:items-center justify-between gap-4`}>
            <div>
              <div className="flex flex-wrap items-center gap-2 font-cd-mono text-[11px]">
                <span className="text-[#A3ADBB]">OBSERVING STATION · {activeLabel.toUpperCase()}</span>
                <span aria-hidden="true" className="text-[#A3ADBB]">·</span>
                <span className="text-[#C8A96B]">Our explanation</span>
              </div>
              <div className="flex flex-wrap items-baseline gap-3 mt-1">
                <p className={`text-lg font-semibold ${verdict?.text ?? 'text-[#F4F3EF]'}`}>
                  Overall Viewing Window: <span className="uppercase">{data.overall}</span>
                </p>
                <span className="text-xs text-[#D9E0E8]">— {verdict?.label}</span>
              </div>
            </div>

            {onExploreAuroraCuriosity && (
              <button
                type="button"
                onClick={() =>
                  onExploreAuroraCuriosity(
                    `At ${activeLabel} (geomagnetic latitude ${data.geomagneticLatitude}°), current Kp is ${data.kp} and cloud cover is ${data.cloudCoverPct ?? 'unknown'}%. Explain why geomagnetic latitude and local clouds both affect aurora visibility without exaggerating storm impacts.`
                  )
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-[9px] border border-[#C8A96B]/45 bg-[#080F1D] text-[#C8A96B] hover:border-[#C8A96B] transition-colors whitespace-nowrap shrink-0"
              >
                <Eye className="w-3.5 h-3.5" />
                Explain These Sky Conditions
              </button>
            )}
          </div>

          {/* Live Open-Meteo Atmospheric Weather + Geomagnetic Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Temperature & WMO Summary */}
            <div className="rounded-[12px] border border-[#252F3D] bg-[#030509] p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between font-cd-mono text-[11px] text-[#A3ADBB]">
                <span className="inline-flex items-center gap-1.5">
                  <Thermometer className="w-3.5 h-3.5 text-[#C8A96B]" /> SURFACE WEATHER
                </span>
                <span className="text-[#86EFAC]">
                  {weather?.temperatureC !== null && weather?.temperatureC !== undefined ? 'Observed' : 'Observed · Unavailable'}
                </span>
              </div>
              <p className="font-cd-mono text-2xl font-semibold text-[#F4F3EF] mt-2">
                {weather?.temperatureC !== null && weather?.temperatureC !== undefined ? `${weather.temperatureC} °C` : 'Unavailable'}
              </p>
              <p className="text-xs text-[#A3ADBB] mt-2">
                {weather?.weatherSummary ?? 'Unavailable'} ·{' '}
                {weather?.isDay === true ? 'Daylight' : weather?.isDay === false ? 'Nighttime' : 'Solar phase unknown'}
              </p>
            </div>

            {/* Cloud Cover & Sky Assessment */}
            <div className="rounded-[12px] border border-[#252F3D] bg-[#030509] p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between font-cd-mono text-[11px] text-[#A3ADBB]">
                <span className="inline-flex items-center gap-1.5">
                  <Cloud className="w-3.5 h-3.5 text-[#38BDF8]" /> CLOUD COVER
                </span>
                <span className="text-[#86EFAC]">
                  {data.cloudCoverPct !== null ? 'Observed' : 'Observed · Unavailable'}
                </span>
              </div>
              <p className="font-cd-mono text-2xl font-semibold text-[#F4F3EF] mt-2">
                {data.cloudCoverPct !== null ? `${data.cloudCoverPct}%` : 'Unavailable'}
              </p>
              <p className="text-xs text-[#A3ADBB] mt-2 capitalize">
                Sky condition: <strong className="text-[#D9E0E8] font-medium">{data.skyAssessment.replace('-', ' ')}</strong>
              </p>
            </div>

            {/* Wind & Humidity */}
            <div className="rounded-[12px] border border-[#252F3D] bg-[#030509] p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between font-cd-mono text-[11px] text-[#A3ADBB]">
                <span className="inline-flex items-center gap-1.5">
                  <Wind className="w-3.5 h-3.5 text-[#34D399]" /> WIND &amp; HUMIDITY
                </span>
                <span className="text-[#86EFAC]">
                  {weather?.windSpeedKmh !== null && weather?.windSpeedKmh !== undefined ? 'Observed' : 'Observed · Unavailable'}
                </span>
              </div>
              <p className="font-cd-mono text-2xl font-semibold text-[#F4F3EF] mt-2">
                {weather?.windSpeedKmh !== null && weather?.windSpeedKmh !== undefined ? `${weather.windSpeedKmh} km/h` : 'Unavailable'}
              </p>
              <p className="text-xs text-[#A3ADBB] mt-2 inline-flex items-center gap-1.5">
                <Droplets className="w-3.5 h-3.5 text-[#AAB7C8]" />
                Relative humidity:{' '}
                <strong className="text-[#D9E0E8] font-medium">
                  {weather?.humidityPct !== null && weather?.humidityPct !== undefined ? `${weather.humidityPct}%` : 'Unavailable'}
                </strong>
              </p>
            </div>

            {/* Geomagnetic Latitude vs Oval Boundary */}
            <div className="rounded-[12px] border border-[#252F3D] bg-[#030509] p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between font-cd-mono text-[11px] text-[#A3ADBB]">
                <span className="inline-flex items-center gap-1.5">
                  <Compass className="w-3.5 h-3.5 text-[#A78BFA]" /> AURORAL OVAL
                </span>
                <span className="text-[#C8A96B]">Our explanation</span>
              </div>
              <div className="flex items-baseline gap-2 mt-2">
                <span className="font-cd-mono text-2xl font-semibold text-[#C8A96B]">Kp {data.kp}</span>
                <span className="font-cd-mono text-xs text-[#A3ADBB]">
                  · {data.geomagneticLatitude}° mag
                </span>
              </div>
              <p className="text-xs text-[#A3ADBB] mt-2">
                Est. oval edge ~{data.boundaryGeomagLat}° ({data.geomagneticVisibility})
              </p>
            </div>
          </div>

          {/* Transparent Scientific Provenance Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 font-cd-mono text-[11px] text-[#929CAB]">
            <span className="inline-flex items-center gap-1.5">
              <Sun className="w-3.5 h-3.5 text-[#C8A96B]" />
              Sources: {data.provenance.kp} · {data.provenance.cloud} · Model: {data.provenance.model}
            </span>
            <span>
              Checked{' '}
              {useLocalTime
                ? new Date(data.fetchedAtUtc).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                    hour12: false,
                  })
                : `${data.fetchedAtUtc.slice(11, 19)} UTC`}
            </span>
          </div>
        </div>
      ) : null}
    </section>
  );
};
