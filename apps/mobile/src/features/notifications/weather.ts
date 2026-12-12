import {
  forecastUrl,
  geocodingUrl,
  parseForecast,
  parsePlaces,
  type DailyWeather,
  type PlaceSuggestion,
  type WeatherPlace,
} from '@tandem/domain';
// DIAGNOSTIC : module natif expo-location retiré pour isoler le plantage au démarrage.
const Location = {
  Accuracy: { Low: 2 },
  getForegroundPermissionsAsync: async () => ({ granted: false, status: 'denied', canAskAgain: false }),
  requestForegroundPermissionsAsync: async () => ({ granted: false, status: 'denied', canAskAgain: false }),
  getLastKnownPositionAsync: async (_o?: unknown) => null as null | { coords: { latitude: number; longitude: number } },
  getCurrentPositionAsync: async (_o?: unknown) => null as null | { coords: { latitude: number; longitude: number } },
  reverseGeocodeAsync: async (_o?: unknown) => [] as { city?: string | null; subregion?: string | null; region?: string | null }[],
};
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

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

// ---------- Position du téléphone (réglage weather_use_location) ----------

/** Dernière position connue, gardée sur le téléphone seulement (jamais envoyée en base). */
const POSITION_KEY = 'tandem.weather.position';
const POSITION_MAX_AGE_MS = 6 * 60 * 60 * 1000;
const native = Platform.OS === 'android' || Platform.OS === 'ios';
/** Arrondi à 0,01° (environ 1 km) : assez pour la météo, sans adresse précise. */
const coarse = (n: number) => Math.round(n * 100) / 100;

export type LocationPermission = 'granted' | 'denied' | 'undetermined';

export async function locationPermission(): Promise<LocationPermission> {
  if (!native) return 'denied';
  const p = await Location.getForegroundPermissionsAsync();
  if (p.granted) return 'granted';
  return p.canAskAgain ? 'undetermined' : 'denied';
}

export async function requestLocationPermission(): Promise<LocationPermission> {
  if (!native) return 'denied';
  const p = await Location.requestForegroundPermissionsAsync();
  if (p.granted) return 'granted';
  return p.canAskAgain ? 'undetermined' : 'denied';
}

async function storedPosition(): Promise<WeatherPlace | null> {
  try {
    const raw = await SecureStore.getItemAsync(POSITION_KEY);
    return raw ? (JSON.parse(raw) as WeatherPlace) : null;
  } catch {
    return null;
  }
}

/**
 * Position approximative pour la météo : dernière position connue du téléphone, sinon une
 * nouvelle mesure (app ouverte), sinon la dernière gardée. Null sans autorisation.
 */
export async function phonePosition(): Promise<WeatherPlace | null> {
  if ((await locationPermission()) !== 'granted') {
    await SecureStore.deleteItemAsync(POSITION_KEY).catch(() => undefined);
    return null;
  }
  try {
    const fix =
      (await Location.getLastKnownPositionAsync({ maxAge: POSITION_MAX_AGE_MS })) ??
      (await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low }),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), TIMEOUT_MS)),
      ]));
    if (!fix) return await storedPosition();
    const latitude = coarse(fix.coords.latitude);
    const longitude = coarse(fix.coords.longitude);
    const previous = await storedPosition();
    let name = previous?.name ?? 'Ma position';
    if (!previous || previous.latitude !== latitude || previous.longitude !== longitude) {
      // Nom de la ville par le géocodeur du téléphone (best effort).
      const [a] = await Location.reverseGeocodeAsync({ latitude, longitude }).catch(() => []);
      name = a?.city ?? a?.subregion ?? 'Ma position';
    }
    const place = { name, latitude, longitude };
    await SecureStore.setItemAsync(POSITION_KEY, JSON.stringify(place));
    return place;
  } catch {
    return await storedPosition();
  }
}
