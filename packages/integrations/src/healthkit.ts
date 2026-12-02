import { emptyBatch, utcToZoned, type NormalizedBatch, type SportType } from '@tandem/domain';
import { median } from './normalize';

/**
 * Apple Santé (HealthKit) → lot normalisé. Fonctions pures, prêtes pour le module natif
 * (@kingstinct/react-native-healthkit) qui sera branché dès qu'un compte Apple Developer
 * permettra de signer un build iOS. Les types reprennent la forme des échantillons de la
 * bibliothèque (champs utiles uniquement).
 *
 * VFC : Apple Santé ne fournit que la SDNN, pas la rMSSD utilisée par Tandem. Les deux ne sont
 * pas comparables : la SDNN n'est pas importée (aucune conversion inventée).
 */

interface HkSource {
  sourceRevision?: { source?: { name?: string; bundleIdentifier?: string } };
  device?: { name?: string; model?: string } | null;
}
interface HkSample extends HkSource {
  uuid: string;
  startDate: Date | string;
  endDate: Date | string;
}
export interface HkQuantity {
  quantity: number;
  unit: string;
}
export interface HkWorkout extends HkSample {
  workoutActivityType: number;
  duration: HkQuantity;
  totalDistance?: HkQuantity;
  totalEnergyBurned?: HkQuantity;
}
export interface HkQuantitySample extends HkSample {
  quantity: number;
  unit: string;
}
export interface HkCategorySample extends HkSample {
  value: number;
}

export interface HkRecords {
  workouts: HkWorkout[];
  /** Échantillons de FC (count/min) couvrant les séances. */
  heartRate: HkQuantitySample[];
  restingHeartRate: HkQuantitySample[];
  /** Analyse du sommeil (HKCategoryTypeIdentifierSleepAnalysis). */
  sleep: HkCategorySample[];
  /** Masse corporelle, en kg. */
  bodyMass: HkQuantitySample[];
}

/** Identifiants HealthKit lus (lecture seule). */
export const HK_READ_TYPES = [
  'HKWorkoutTypeIdentifier',
  'HKQuantityTypeIdentifierHeartRate',
  'HKQuantityTypeIdentifierRestingHeartRate',
  'HKCategoryTypeIdentifierSleepAnalysis',
  'HKQuantityTypeIdentifierBodyMass',
] as const;

/** HKWorkoutActivityType → sport Tandem. */
export function hkWorkoutToSport(type: number): SportType {
  switch (type) {
    case 37: // running
      return 'running';
    case 13: // cycling
    case 74: // handCycling
      return 'cycling';
    case 46: // swimming
      return 'swimming';
    case 48: // tennis
      return 'tennis';
    case 50: // traditionalStrengthTraining
    case 20: // functionalStrengthTraining
    case 59: // coreTraining
      return 'strength_training';
    case 24: // hiking
      return 'hiking';
    case 57: // yoga
    case 66: // pilates
    case 62: // flexibility
    case 29: // mindAndBody
      return 'yoga_mobility';
    case 1: // americanFootball
    case 3: // australianFootball
    case 5: // baseball
    case 6: // basketball
    case 10: // cricket
    case 23: // handball
    case 25: // hockey
    case 36: // rugby
    case 41: // soccer
    case 42: // softball
    case 51: // volleyball
    case 54: // waterPolo
      return 'team_sports';
    default:
      return 'other';
  }
}

const iso = (d: Date | string) => new Date(d).toISOString();
const ms = (d: Date | string) => new Date(d).getTime();

function toMeters(q: HkQuantity | undefined): number | null {
  if (!q) return null;
  const f: Record<string, number> = { m: 1, km: 1000, mi: 1609.344, ft: 0.3048, yd: 0.9144 };
  const k = f[q.unit];
  return k ? q.quantity * k : null;
}
function toKcal(q: HkQuantity | undefined): number | null {
  if (!q) return null;
  const f: Record<string, number> = { kcal: 1, Cal: 1, cal: 0.001, kJ: 1 / 4.184, J: 1 / 4184 };
  const k = f[q.unit];
  return k ? q.quantity * k : null;
}
function toSeconds(q: HkQuantity): number | null {
  const f: Record<string, number> = { s: 1, min: 60, hr: 3600, h: 3600, ms: 0.001 };
  const k = f[q.unit];
  return k ? q.quantity * k : null;
}
function toKg(s: HkQuantitySample): number | null {
  const f: Record<string, number> = { kg: 1, g: 0.001, lb: 0.45359237, st: 6.35029318 };
  const k = f[s.unit];
  return k ? s.quantity * k : null;
}

export function hkOrigin(s: HkSource): string | null {
  const app = s.sourceRevision?.source?.bundleIdentifier ?? s.sourceRevision?.source?.name;
  const device = s.device?.model ?? s.device?.name;
  const o = [app, device].filter(Boolean).join(' · ');
  return o ? o.slice(0, 120) : null;
}

export function normalizeHealthKit(records: HkRecords, timeZone: string): NormalizedBatch {
  const batch = emptyBatch();
  for (const w of records.workouts) {
    const externalId = `hk:${w.uuid}`.slice(0, 128);
    const durationS = toSeconds(w.duration) ?? (ms(w.endDate) - ms(w.startDate)) / 1000;
    if (!(durationS >= 60 && durationS <= 86400)) {
      batch.rejected.push({ kind: 'activity', externalId, reason: 'Durée invalide.' });
      continue;
    }
    const start = ms(w.startDate);
    const end = ms(w.endDate);
    const bpm = records.heartRate
      .filter((h) => ms(h.startDate) >= start && ms(h.startDate) <= end)
      .map((h) => h.quantity)
      .filter((b) => b >= 30 && b <= 240);
    const distance = toMeters(w.totalDistance);
    const kcal = toKcal(w.totalEnergyBurned);
    batch.activities.push({
      source: 'healthkit',
      externalId,
      origin: hkOrigin(w),
      sport: hkWorkoutToSport(w.workoutActivityType),
      sourceSport: `hk:${w.workoutActivityType}`,
      title: w.workoutActivityType === 52 ? 'Marche' : null,
      startedAt: iso(w.startDate),
      durationS: Math.round(durationS),
      distanceM: distance !== null && distance > 0 ? Math.round(distance * 10) / 10 : null,
      elevationGainM: null,
      avgCadenceSpm: null,
      energyKcal: kcal !== null ? Math.round(kcal) : null,
      avgHr: bpm.length ? Math.round(bpm.reduce((a, b) => a + b, 0) / bpm.length) : null,
      maxHr: bpm.length ? Math.round(Math.max(...bpm)) : null,
    });
  }

  // Sommeil : les échantillons d'une nuit sont regroupés par source et par jour de réveil.
  // 0 au lit, 1 endormi (non précisé), 2 éveillé, 3 léger (core), 4 profond, 5 paradoxal.
  const nights = new Map<string, HkCategorySample[]>();
  for (const s of records.sleep) {
    const key = `${hkOrigin(s) ?? ''}|${utcToZoned(iso(s.endDate), timeZone).date}`;
    nights.set(key, [...(nights.get(key) ?? []), s]);
  }
  for (const [key, list] of nights) {
    const minutes = (values: number[]) =>
      list
        .filter((x) => values.includes(x.value))
        .reduce((a, x) => a + (ms(x.endDate) - ms(x.startDate)) / 60000, 0);
    const asleep = minutes([1, 3, 4, 5]);
    const sorted = [...list].sort((a, b) => ms(a.startDate) - ms(b.startDate));
    const first = sorted[0] as HkCategorySample;
    const lastEnd = Math.max(...list.map((x) => ms(x.endDate)));
    const externalId = `hk:${first.uuid}`.slice(0, 128);
    if (!(asleep >= 30 && asleep <= 1080)) {
      batch.rejected.push({ kind: 'sleep', externalId, reason: 'Durée de sommeil invalide.' });
      continue;
    }
    const detailed = list.some((x) => [3, 4, 5].includes(x.value));
    batch.sleep.push({
      source: 'healthkit',
      externalId,
      origin: hkOrigin(first),
      localDate: key.split('|')[1] as string,
      startedAt: iso(first.startDate),
      endedAt: new Date(lastEnd).toISOString(),
      asleepMin: Math.round(asleep),
      awakeMin: Math.round(minutes([2])),
      deepMin: detailed ? Math.round(minutes([4])) : null,
      lightMin: detailed ? Math.round(minutes([3])) : null,
      remMin: detailed ? Math.round(minutes([5])) : null,
    });
  }

  const days = new Map<string, HkQuantitySample[]>();
  for (const r of records.restingHeartRate) {
    if (r.quantity < 25 || r.quantity > 150) continue;
    const d = utcToZoned(iso(r.startDate), timeZone).date;
    days.set(d, [...(days.get(d) ?? []), r]);
  }
  for (const [localDate, list] of [...days.entries()].sort(([a], [b]) => (a < b ? -1 : 1))) {
    batch.daily.push({
      source: 'healthkit',
      localDate,
      origin: hkOrigin(list[0] as HkQuantitySample),
      restingHr: Math.round(median(list.map((r) => r.quantity)) as number),
      hrvRmssdMs: null,
      externalId: `hk:${(list[0] as HkQuantitySample).uuid}`.slice(0, 128),
    });
  }

  for (const w of records.bodyMass) {
    const externalId = `hk:${w.uuid}`.slice(0, 128);
    const kg = toKg(w);
    if (kg === null || kg < 20 || kg > 400) {
      batch.rejected.push({ kind: 'weight', externalId, reason: 'Poids hors limites.' });
      continue;
    }
    batch.weights.push({
      source: 'healthkit',
      externalId,
      origin: hkOrigin(w),
      measuredAt: iso(w.startDate),
      weightKg: Math.round(kg * 100) / 100,
      bodyFatPct: null,
    });
  }
  return batch;
}
