/**
 * Météo du rappel du matin (demande de Remi du 12/12/2026) : prévisions quotidiennes
 * d'Open-Meteo (https://open-meteo.com), service gratuit et sans clé. Seules les coordonnées de
 * la ville choisie dans Paramètres sont envoyées, jamais l'identité ni une donnée de santé.
 *
 * Ce module est pur : construction des adresses et lecture des réponses. L'appel réseau est fait
 * par l'app.
 */

export const WEATHER_FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
export const WEATHER_GEOCODING_URL = 'https://geocoding-api.open-meteo.com/v1/search';
/** Jours lus : aujourd'hui et la semaine des rappels. */
export const WEATHER_FORECAST_DAYS = 8;

export interface WeatherPlace {
  name: string;
  latitude: number;
  longitude: number;
}

export interface DailyWeather {
  /** AAAA-MM-JJ, dans le fuseau demandé. */
  date: string;
  /** Code météo OMM (WMO 4677) donné par Open-Meteo. */
  code: number;
  tempMin: number | null;
  tempMax: number | null;
  /** Probabilité maximale de pluie de la journée (%). */
  rainChance: number | null;
}

export interface PlaceSuggestion extends WeatherPlace {
  /** « Montpellier, Occitanie, France ». */
  label: string;
}

const round = (n: number, d = 4) => Math.round(n * 10 ** d) / 10 ** d;
/** Paramètres d'adresse (le domaine n'a pas URLSearchParams, propre aux environnements web). */
const query = (params: Record<string, string>) =>
  Object.entries(params)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');

export function forecastUrl(
  place: Pick<WeatherPlace, 'latitude' | 'longitude'>,
  timeZone: string,
): string {
  const q = query({
    latitude: String(round(place.latitude)),
    longitude: String(round(place.longitude)),
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    timezone: timeZone,
    forecast_days: String(WEATHER_FORECAST_DAYS),
  });
  return `${WEATHER_FORECAST_URL}?${q}`;
}

export function geocodingUrl(name: string): string {
  const q = query({ name: name.trim(), count: '5', language: 'fr', format: 'json' });
  return `${WEATHER_GEOCODING_URL}?${q}`;
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** Lecture tolérante de la réponse « daily » d'Open-Meteo. */
export function parseForecast(json: unknown): DailyWeather[] {
  const daily = (json as { daily?: Record<string, unknown> } | null)?.daily;
  if (!daily) return [];
  const codes = list(daily.weather_code);
  const max = list(daily.temperature_2m_max);
  const min = list(daily.temperature_2m_min);
  const rain = list(daily.precipitation_probability_max);
  return list(daily.time).flatMap((t, i) => {
    const code = num(codes[i]);
    if (typeof t !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(t) || code === null) return [];
    return [
      { date: t, code, tempMax: num(max[i]), tempMin: num(min[i]), rainChance: num(rain[i]) },
    ];
  });
}

export function parsePlaces(json: unknown): PlaceSuggestion[] {
  return list((json as { results?: unknown } | null)?.results).flatMap((r) => {
    const o = r as Record<string, unknown>;
    const lat = num(o.latitude);
    const lon = num(o.longitude);
    if (typeof o.name !== 'string' || lat === null || lon === null) return [];
    const parts = [o.name, o.admin1, o.country].filter(
      (x, i, a): x is string => typeof x === 'string' && x !== '' && a.indexOf(x) === i,
    );
    return [{ name: o.name, latitude: lat, longitude: lon, label: parts.join(', ') }];
  });
}

/** Emoji et libellé d'un code météo OMM. */
export function weatherLabel(code: number): { emoji: string; label: string } {
  if (code === 0) return { emoji: '☀️', label: 'Grand soleil' };
  if (code === 1) return { emoji: '🌤️', label: 'Plutôt ensoleillé' };
  if (code === 2) return { emoji: '⛅', label: 'Éclaircies' };
  if (code === 3) return { emoji: '☁️', label: 'Couvert' };
  if (code === 45 || code === 48) return { emoji: '🌫️', label: 'Brouillard' };
  if (code >= 51 && code <= 55) return { emoji: '🌦️', label: 'Bruine' };
  if (code === 56 || code === 57 || code === 66 || code === 67)
    return { emoji: '🧊', label: 'Pluie verglaçante' };
  if (code >= 61 && code <= 65) return { emoji: '🌧️', label: 'Pluie' };
  if (code >= 71 && code <= 77) return { emoji: '❄️', label: 'Neige' };
  if (code >= 80 && code <= 82) return { emoji: '🌦️', label: 'Averses' };
  if (code === 85 || code === 86) return { emoji: '🌨️', label: 'Averses de neige' };
  if (code === 95) return { emoji: '⛈️', label: 'Orages' };
  if (code === 96 || code === 99) return { emoji: '⛈️', label: 'Orages et grêle' };
  return { emoji: '🌡️', label: 'Météo' };
}

/** « ⛅ Éclaircies, 6° → 14°, ☔ 30 % » (pluie affichée à partir de 20 %). */
export function weatherLine(w: DailyWeather): string {
  const { emoji, label } = weatherLabel(w.code);
  const deg = (n: number) => `${Math.round(n)}°`;
  const temps =
    w.tempMin !== null && w.tempMax !== null
      ? `${deg(w.tempMin)} → ${deg(w.tempMax)}`
      : w.tempMax !== null
        ? deg(w.tempMax)
        : null;
  const rain =
    w.rainChance !== null && w.rainChance >= 20 ? `☔ ${Math.round(w.rainChance)} %` : null;
  return [`${emoji} ${label}`, temps, rain].filter(Boolean).join(', ');
}
