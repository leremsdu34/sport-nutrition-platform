import {
  forecastUrl,
  geocodingUrl,
  parseForecast,
  parsePlaces,
  type DailyWeather,
  type PlaceSuggestion,
  type WeatherPlace,
} from '@tandem/domain';

/**
 * Météo du résumé du matin : Open-Meteo (gratuit, sans clé), appelé depuis le téléphone avec
 * les seules coordonnées de la ville choisie. Une panne du service n'empêche aucun rappel : le
 * résumé part alors sans la ligne météo.
 */
const TIMEOUT_MS = 8_000;
const CACHE_MS = 60 * 60 * 1000;

let cache: { key: string; at: number; days: DailyWeather[] } | null = null;

async function getJson(url: string): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`Open-Meteo ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

/** Prévisions quotidiennes (8 jours), gardées une heure. */
export async function fetchForecast(
  place: WeatherPlace,
  timeZone: string,
): Promise<DailyWeather[]> {
  const url = forecastUrl(place, timeZone);
  if (cache && cache.key === url && Date.now() - cache.at < CACHE_MS) return cache.days;
  const days = parseForecast(await getJson(url));
  cache = { key: url, at: Date.now(), days };
  return days;
}

/** Villes correspondant à un nom (au moins deux lettres). */
export async function searchPlaces(name: string): Promise<PlaceSuggestion[]> {
  if (name.trim().length < 2) return [];
  return parsePlaces(await getJson(geocodingUrl(name)));
}
