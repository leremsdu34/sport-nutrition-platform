import {
  emptyBatch,
  utcToZoned,
  type NormalizedActivity,
  type NormalizedBatch,
  type NormalizedWeight,
  type SportType,
} from '@tandem/domain';
import { isOwnHcRecord } from './health-connect-export';
import { median } from './normalize';

/**
 * Android Health Connect → lot normalisé. Fonctions pures : l'app lit les enregistrements
 * avec react-native-health-connect et les passe ici. Les types ci-dessous reprennent la
 * forme des résultats de lecture de la bibliothèque (champs utiles uniquement).
 */

export interface HcMetadata {
  id?: string;
  /** Identifiant client : préfixé « tandem: » pour les enregistrements écrits par Tandem. */
  clientRecordId?: string;
  dataOrigin?: string;
  lastModifiedTime?: string;
  device?: { manufacturer?: string; model?: string };
}
interface HcInterval {
  startTime: string;
  endTime: string;
  metadata?: HcMetadata;
}
interface HcInstant {
  time: string;
  metadata?: HcMetadata;
}
export interface HcExerciseSession extends HcInterval {
  exerciseType: number;
  title?: string;
}
export interface HcHeartRate extends HcInterval {
  samples: { time: string; beatsPerMinute: number }[];
}
export interface HcDistance extends HcInterval {
  distance: { inMeters: number };
}
export interface HcEnergy extends HcInterval {
  energy: { inKilocalories: number };
}
export interface HcElevation extends HcInterval {
  elevation: { inMeters: number };
}
export interface HcRestingHeartRate extends HcInstant {
  beatsPerMinute: number;
}
export interface HcHrvRmssd extends HcInstant {
  heartRateVariabilityMillis: number;
}
export interface HcSleepSession extends HcInterval {
  stages?: { startTime: string; endTime: string; stage: number }[];
}
export interface HcWeight extends HcInstant {
  weight: { inKilograms: number };
}
/** Masse grasse en % (0 à 100), écrite par les balances à impédance. */
export interface HcBodyFat extends HcInstant {
  percentage: number;
}

export interface HcRecords {
  sessions: HcExerciseSession[];
  heartRate: HcHeartRate[];
  distance: HcDistance[];
  totalCalories: HcEnergy[];
  activeCalories: HcEnergy[];
  elevation: HcElevation[];
  restingHeartRate: HcRestingHeartRate[];
  hrv: HcHrvRmssd[];
  sleep: HcSleepSession[];
  weight: HcWeight[];
  /** Absent des lectures faites avant l'autorisation masse grasse. */
  bodyFat?: HcBodyFat[];
  /** Pas par jour local (agrégat Health Connect, dédoublonné entre appareils). */
  steps?: HcDailySteps[];
}

/** Total des pas d'un jour : `date` = début du jour local (AAAA-MM-JJ…). */
export interface HcDailySteps {
  date: string;
  count: number;
}

/**
 * Fenêtres de lecture des mesures liées aux séances (FC, distance, énergie, dénivelé) :
 * les intervalles des séances, élargis d'une marge et fusionnés quand ils se chevauchent.
 * Health Connect limite le volume lu : lire la FC de toute la période (Garmin, montres)
 * peut dépasser ce quota, alors que seule la FC pendant les séances sert.
 */
export function sessionWindows(
  sessions: readonly { startTime: string; endTime: string }[],
  marginMs = 5 * 60 * 1000,
): { startTime: string; endTime: string }[] {
  const spans = sessions
    .map((s) => [Date.parse(s.startTime) - marginMs, Date.parse(s.endTime) + marginMs] as const)
    .filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && b > a)
    .sort((x, y) => x[0] - y[0]);
  const out: [number, number][] = [];
  for (const [a, b] of spans) {
    const last = out[out.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out.map(([a, b]) => ({
    startTime: new Date(a).toISOString(),
    endTime: new Date(b).toISOString(),
  }));
}

/** Types lus seulement pendant les séances (voir sessionWindows). */
export const HC_SESSION_RECORD_TYPES = [
  'HeartRate',
  'Distance',
  'TotalCaloriesBurned',
  'ActiveCaloriesBurned',
  'ElevationGained',
] as const;

/** Types de lecture demandés à Health Connect (écriture : voir health-connect-export.ts). */
export const HC_READ_RECORD_TYPES = [
  'ExerciseSession',
  'HeartRate',
  'Distance',
  'TotalCaloriesBurned',
  'ActiveCaloriesBurned',
  'ElevationGained',
  'RestingHeartRate',
  'HeartRateVariabilityRmssd',
  'SleepSession',
  'Weight',
  'BodyFat',
  'Steps',
] as const;
export type HcRecordType = (typeof HC_READ_RECORD_TYPES)[number];

/** Libellé de chaque autorisation, pour l'écran des sources. */
export const HC_RECORD_LABELS: Record<HcRecordType, string> = {
  ExerciseSession: 'Séances d’exercice',
  HeartRate: 'Fréquence cardiaque',
  Distance: 'Distance',
  TotalCaloriesBurned: 'Calories totales',
  ActiveCaloriesBurned: 'Calories actives',
  ElevationGained: 'Dénivelé',
  RestingHeartRate: 'FC de repos',
  HeartRateVariabilityRmssd: 'Variabilité cardiaque',
  SleepSession: 'Sommeil',
  Weight: 'Poids',
  BodyFat: 'Masse grasse',
  Steps: 'Pas',
};

/** Types lus sur une période plus longue quand l'autorisation vient d'être accordée. */
export const HC_BODY_RECORD_TYPES: readonly HcRecordType[] = ['Weight', 'BodyFat'];

/** Écart maximal entre une pesée et la masse grasse de la même balance (même mesure). */
const BODY_FAT_PAIRING_MS = 10 * 60 * 1000;

/** Les autorisations sans lesquelles la synchronisation n'a pas de sens. */
export const HC_REQUIRED_RECORD_TYPES: readonly HcRecordType[] = ['ExerciseSession'];

/** Health Connect est utilisable : au moins une autorisation de lecture accordée. */
export function hcCanSync(granted: readonly string[]): boolean {
  return granted.some((g) => (HC_READ_RECORD_TYPES as readonly string[]).includes(g));
}

/** Retire les enregistrements écrits par Tandem lui-même (pas d'aller-retour). */
function external<T extends { metadata?: HcMetadata }>(list: readonly T[] | undefined): T[] {
  return (list ?? []).filter((r) => !isOwnHcRecord(r.metadata));
}

/** Type d'exercice Health Connect (ExerciseType) → sport Tandem. */
export function hcExerciseToSport(type: number): SportType {
  switch (type) {
    case 56: // RUNNING
    case 57: // RUNNING_TREADMILL
      return 'running';
    case 8: // BIKING
    case 9: // BIKING_STATIONARY
      return 'cycling';
    case 73: // SWIMMING_OPEN_WATER
    case 74: // SWIMMING_POOL
      return 'swimming';
    case 76: // TENNIS
      return 'tennis';
    case 70: // STRENGTH_TRAINING
    case 81: // WEIGHTLIFTING
    case 13: // CALISTHENICS
    case 1: // BACK_EXTENSION
    case 3: // BARBELL_SHOULDER_PRESS
    case 6: // BENCH_PRESS
    case 17: // DEADLIFT
    case 42: // LAT_PULL_DOWN
    case 43: // LUNGE
    case 67: // SQUAT
      return 'strength_training';
    case 37: // HIKING
    case 63: // SNOWSHOEING
      return 'hiking';
    case 83: // YOGA
    case 48: // PILATES
    case 71: // STRETCHING
      return 'yoga_mobility';
    case 4: // BASEBALL
    case 5: // BASKETBALL
    case 14: // CRICKET
    case 28: // FOOTBALL_AMERICAN
    case 29: // FOOTBALL_AUSTRALIAN
    case 35: // HANDBALL
    case 38: // ICE_HOCKEY
    case 52: // ROLLER_HOCKEY
    case 55: // RUGBY
    case 64: // SOCCER
    case 65: // SOFTBALL
    case 78: // VOLLEYBALL
    case 80: // WATER_POLO
      return 'team_sports';
    default:
      return 'other';
  }
}

const HC_DEFAULT_TITLES: Record<number, string> = {
  79: 'Marche',
  25: 'Elliptique',
  54: 'Rameur',
  53: 'Aviron',
  36: 'HIIT',
  61: 'Ski',
};

const ms = (iso: string) => Date.parse(iso);
const within = (r: HcInterval | HcInstant, start: number, end: number) => {
  const t = 'time' in r ? ms(r.time) : (ms(r.startTime) + ms(r.endTime)) / 2;
  return t >= start && t <= end;
};
const sameOrigin = (a: HcMetadata | undefined, b: HcMetadata | undefined) =>
  (a?.dataOrigin ?? null) === (b?.dataOrigin ?? null);

/**
 * Enregistrements d'une même famille rattachés à une séance : ceux de la même application
 * d'origine si elle en a écrit (pas de double comptage entre applications), sinon tous.
 */
function forSession<T extends HcInterval>(list: readonly T[], s: HcExerciseSession): T[] {
  const start = ms(s.startTime);
  const end = ms(s.endTime);
  const inside = list.filter((r) => within(r, start, end));
  const own = inside.filter((r) => sameOrigin(r.metadata, s.metadata));
  return own.length ? own : inside;
}
const sum = <T>(list: readonly T[], f: (x: T) => number) =>
  list.length ? list.reduce((a, x) => a + f(x), 0) : null;

export function originLabel(m: HcMetadata | undefined): string | null {
  const device = [m?.device?.manufacturer, m?.device?.model].filter(Boolean).join(' ');
  const origin = [m?.dataOrigin, device || null].filter(Boolean).join(' · ');
  return origin ? origin.slice(0, 120) : null;
}

export function normalizeHealthConnect(all: HcRecords, timeZone: string): NormalizedBatch {
  const batch = emptyBatch();
  const records: HcRecords = {
    sessions: external(all.sessions),
    heartRate: external(all.heartRate),
    distance: external(all.distance),
    totalCalories: external(all.totalCalories),
    activeCalories: external(all.activeCalories),
    elevation: external(all.elevation),
    restingHeartRate: external(all.restingHeartRate),
    hrv: external(all.hrv),
    sleep: external(all.sleep),
    weight: external(all.weight),
    bodyFat: external(all.bodyFat),
    steps: all.steps ?? [],
  };

  for (const s of records.sessions) {
    const externalId = `hc:${s.metadata?.id ?? `${s.startTime}`}`;
    const start = ms(s.startTime);
    const end = ms(s.endTime);
    const durationS = Math.round((end - start) / 1000);
    if (!Number.isFinite(durationS) || durationS < 60 || durationS > 86400) {
      batch.rejected.push({
        kind: 'activity',
        externalId,
        reason: durationS < 60 ? 'Séance de moins d’une minute.' : 'Durée invalide.',
      });
      continue;
    }
    const samples = forSession(records.heartRate, s)
      .flatMap((h) => h.samples)
      .filter((x) => {
        const t = ms(x.time);
        return t >= start && t <= end && x.beatsPerMinute >= 30 && x.beatsPerMinute <= 240;
      });
    const bpm = samples.map((x) => x.beatsPerMinute);
    const distance = sum(forSession(records.distance, s), (d) => d.distance.inMeters);
    const total = sum(forSession(records.totalCalories, s), (e) => e.energy.inKilocalories);
    const active = sum(forSession(records.activeCalories, s), (e) => e.energy.inKilocalories);
    const elevation = sum(forSession(records.elevation, s), (e) => e.elevation.inMeters);
    const sport = hcExerciseToSport(s.exerciseType);
    const energy = total ?? active;
    const activity: NormalizedActivity = {
      source: 'health_connect',
      externalId: externalId.slice(0, 128),
      origin: originLabel(s.metadata),
      sport,
      sourceSport: `hc:${s.exerciseType}`,
      title: (s.title?.trim() || HC_DEFAULT_TITLES[s.exerciseType] || null)?.slice(0, 80) ?? null,
      startedAt: new Date(start).toISOString(),
      durationS,
      distanceM: distance !== null && distance > 0 ? Math.round(distance * 10) / 10 : null,
      elevationGainM: elevation !== null ? Math.round(elevation) : null,
      avgCadenceSpm: null,
      energyKcal: energy !== null ? Math.round(energy) : null,
      avgHr: bpm.length ? Math.round(bpm.reduce((a, b) => a + b, 0) / bpm.length) : null,
      maxHr: bpm.length ? Math.max(...bpm) : null,
    };
    batch.activities.push(activity);
  }

  // Sommeil : temps endormi = phases de sommeil (léger, profond, paradoxal, non précisé).
  for (const s of records.sleep) {
    const externalId = `hc:${s.metadata?.id ?? s.startTime}`.slice(0, 128);
    const start = ms(s.startTime);
    const end = ms(s.endTime);
    const totalMin = (end - start) / 60000;
    if (!(totalMin >= 30 && totalMin <= 1080)) {
      batch.rejected.push({ kind: 'sleep', externalId, reason: 'Durée de sommeil invalide.' });
      continue;
    }
    const minutes = (stage: number[]) =>
      (s.stages ?? [])
        .filter((x) => stage.includes(x.stage))
        .reduce((a, x) => a + (ms(x.endTime) - ms(x.startTime)) / 60000, 0);
    const hasStages = (s.stages ?? []).length > 0;
    const asleep = hasStages ? minutes([2, 4, 5, 6]) : totalMin;
    const detailed = (s.stages ?? []).some((x) => [4, 5, 6].includes(x.stage));
    batch.sleep.push({
      source: 'health_connect',
      externalId,
      origin: originLabel(s.metadata),
      localDate: utcToZoned(new Date(end).toISOString(), timeZone).date,
      startedAt: new Date(start).toISOString(),
      endedAt: new Date(end).toISOString(),
      asleepMin: Math.round(asleep),
      awakeMin: hasStages ? Math.round(minutes([1, 3])) : null,
      deepMin: detailed ? Math.round(minutes([5])) : null,
      lightMin: detailed ? Math.round(minutes([4])) : null,
      remMin: detailed ? Math.round(minutes([6])) : null,
    });
  }

  // FC de repos et VFC : une valeur par jour (médiane des mesures du jour).
  const days = new Map<
    string,
    { rhr: number[]; hrv: number[]; steps: number | null; ids: string[]; origin: string | null }
  >();
  const dayOf = (d: string) => {
    if (!days.has(d)) days.set(d, { rhr: [], hrv: [], steps: null, ids: [], origin: null });
    return days.get(d)!;
  };
  const day = (iso: string) => dayOf(utcToZoned(iso, timeZone).date);
  for (const r of records.restingHeartRate) {
    if (r.beatsPerMinute < 25 || r.beatsPerMinute > 150) continue;
    const d = day(r.time);
    d.rhr.push(r.beatsPerMinute);
    d.ids.push(r.metadata?.id ?? r.time);
    d.origin ??= originLabel(r.metadata);
  }
  for (const r of records.hrv) {
    if (!(r.heartRateVariabilityMillis > 0 && r.heartRateVariabilityMillis <= 500)) continue;
    const d = day(r.time);
    d.hrv.push(r.heartRateVariabilityMillis);
    d.ids.push(r.metadata?.id ?? r.time);
    d.origin ??= originLabel(r.metadata);
  }
  // Pas : l'agrégat est déjà calculé par jour local de l'appareil.
  for (const s of records.steps ?? []) {
    const date = s.date.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !(s.count > 0 && s.count <= 200000)) continue;
    dayOf(date).steps = Math.round(s.count);
  }
  for (const [localDate, d] of [...days.entries()].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const rhr = median(d.rhr);
    const hrv = median(d.hrv);
    batch.daily.push({
      source: 'health_connect',
      localDate,
      origin: d.origin,
      restingHr: rhr === null ? null : Math.round(rhr),
      hrvRmssdMs: hrv === null ? null : Math.round(hrv * 10) / 10,
      steps: d.steps,
      externalId: `hc:${d.ids[0] ?? `steps:${localDate}`}`.slice(0, 128),
    });
  }

  // Pesées et masse grasse : une balance écrit les deux au même instant. La masse grasse est
  // rattachée à la pesée de la même application la plus proche (10 min au plus), pour que
  // masse grasse et masse maigre se calculent sur le poids de la même mesure ; sinon elle
  // forme une mesure à part, sans poids.
  const weights: NormalizedWeight[] = [];
  for (const w of records.weight) {
    const externalId = `hc:${w.metadata?.id ?? w.time}`.slice(0, 128);
    const kg = w.weight.inKilograms;
    if (!(kg >= 20 && kg <= 400)) {
      batch.rejected.push({ kind: 'weight', externalId, reason: 'Poids hors limites.' });
      continue;
    }
    weights.push({
      source: 'health_connect',
      externalId,
      origin: originLabel(w.metadata),
      measuredAt: new Date(ms(w.time)).toISOString(),
      weightKg: Math.round(kg * 100) / 100,
      bodyFatPct: null,
    });
  }
  const dataOrigin = new Map(
    records.weight.map((w) => [
      `hc:${w.metadata?.id ?? w.time}`.slice(0, 128),
      w.metadata?.dataOrigin ?? null,
    ]),
  );
  const fats = [...(records.bodyFat ?? [])].sort((a, b) => ms(a.time) - ms(b.time));
  for (const f of fats) {
    const externalId = `hc:${f.metadata?.id ?? f.time}`.slice(0, 128);
    const pct = f.percentage;
    if (!(pct >= 2 && pct <= 70)) {
      batch.rejected.push({ kind: 'body_fat', externalId, reason: 'Masse grasse hors limites.' });
      continue;
    }
    const value = Math.round(pct * 10) / 10;
    const t = ms(f.time);
    const pair = weights
      .filter(
        (w) =>
          w.bodyFatPct === null &&
          dataOrigin.get(w.externalId) === (f.metadata?.dataOrigin ?? null) &&
          Math.abs(ms(w.measuredAt) - t) <= BODY_FAT_PAIRING_MS,
      )
      .sort((a, b) => Math.abs(ms(a.measuredAt) - t) - Math.abs(ms(b.measuredAt) - t))[0];
    if (pair) {
      pair.bodyFatPct = value;
      continue;
    }
    weights.push({
      source: 'health_connect',
      externalId,
      origin: originLabel(f.metadata),
      measuredAt: new Date(t).toISOString(),
      weightKg: null,
      bodyFatPct: value,
    });
  }
  batch.weights.push(...weights);
  return batch;
}
