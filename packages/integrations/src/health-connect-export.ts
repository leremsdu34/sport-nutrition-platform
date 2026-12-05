import { utcToZoned, zonedTimeToUtc, type SportType } from '@tandem/domain';

/**
 * Tandem → Health Connect : les données saisies dans Tandem (repas, eau, pesées, séances)
 * sont écrites dans Health Connect, sauf celles qui en viennent déjà. Fonctions pures : l'app
 * lit les lignes Tandem, calcule ici les enregistrements voulus et la différence avec ce que
 * Tandem a déjà écrit, puis appelle la bibliothèque native.
 *
 * Chaque enregistrement porte un identifiant client stable (`tandem:<table>:<id>`) et une
 * version (date de modification) : Health Connect remplace l'enregistrement du même
 * identifiant, ce qui rend l'écriture idempotente (aucun doublon). Les enregistrements
 * relus depuis Health Connect avec ce préfixe sont écartés à l'import (pas d'aller-retour).
 */

/** Préfixe des identifiants client des enregistrements écrits par Tandem. */
export const HC_OWN_PREFIX = 'tandem:';

/** Enregistrement écrit par Tandem dans Health Connect, lu ou à écrire. */
export function isOwnHcRecord(metadata: { clientRecordId?: string | null } | undefined): boolean {
  return (metadata?.clientRecordId ?? '').startsWith(HC_OWN_PREFIX);
}

/** Types écrits par Tandem (autorisations d'écriture demandées). */
export const HC_WRITE_RECORD_TYPES = [
  'ExerciseSession',
  'TotalCaloriesBurned',
  'Distance',
  'Nutrition',
  'Hydration',
  'Weight',
  'BodyFat',
] as const;
export type HcWriteRecordType = (typeof HC_WRITE_RECORD_TYPES)[number];

export const HC_WRITE_LABELS: Record<HcWriteRecordType, string> = {
  ExerciseSession: 'Séances',
  TotalCaloriesBurned: 'Calories des séances',
  Distance: 'Distance des séances',
  Nutrition: 'Repas',
  Hydration: 'Hydratation',
  Weight: 'Poids',
  BodyFat: 'Masse grasse',
};

/** Profondeur de la synchronisation sortante (créations, modifications, suppressions). */
export const HC_EXPORT_DAYS = 30;

interface Meta {
  clientRecordId: string;
  clientRecordVersion: number;
  /** 3 = saisie manuelle (RecordingMethod.RECORDING_METHOD_MANUAL_ENTRY). */
  recordingMethod: number;
}
interface Interval {
  startTime: string;
  endTime: string;
  metadata: Meta;
}
interface Instant {
  time: string;
  metadata: Meta;
}
type Mass = { value: number; unit: 'grams' | 'kilograms' };
type Energy = { value: number; unit: 'kilocalories' };

/** Enregistrement à écrire, à la forme attendue par react-native-health-connect. */
export type HcWriteRecord =
  | (Interval & {
      recordType: 'ExerciseSession';
      exerciseType: number;
      title?: string;
      notes?: string;
    })
  | (Interval & { recordType: 'TotalCaloriesBurned'; energy: Energy })
  | (Interval & { recordType: 'Distance'; distance: { value: number; unit: 'meters' } })
  | (Interval & {
      recordType: 'Nutrition';
      name?: string;
      mealType: number;
      energy?: Energy;
      protein?: Mass;
      totalCarbohydrate?: Mass;
      sugar?: Mass;
      totalFat?: Mass;
      saturatedFat?: Mass;
      dietaryFiber?: Mass;
      sodium?: Mass;
    })
  | (Interval & { recordType: 'Hydration'; volume: { value: number; unit: 'milliliters' } })
  | (Instant & { recordType: 'Weight'; weight: Mass })
  | (Instant & { recordType: 'BodyFat'; percentage: number });

// ---------- Lignes Tandem utiles (sous-ensemble des tables) ----------

export interface ExportActivity {
  id: string;
  sport: SportType;
  title: string | null;
  started_at: string;
  duration_s: number;
  distance_m: number | null;
  energy_kcal: number | null;
  notes: string | null;
  source_type: string;
  updated_at: string;
}
export interface ExportMeasurement {
  id: string;
  measured_at: string;
  weight_kg: number | null;
  body_fat_pct: number | null;
  source_type: string;
  created_at: string;
}
export interface ExportFoodEntry {
  id: string;
  local_date: string;
  meal_slot: string;
  consumed_time: string | null;
  name: string;
  energy_kcal: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  sugars_g: number | null;
  fat_g: number | null;
  sat_fat_g: number | null;
  fiber_g: number | null;
  salt_g: number | null;
  validation_status: string;
  updated_at: string;
}
export interface ExportHydration {
  id: string;
  local_date: string;
  volume_ml: number;
  created_at: string;
}

export interface ExportInput {
  activities: readonly ExportActivity[];
  /** Séances liées à un import Health Connect (créées, complétées ou reconnues). */
  hcLinkedActivityIds: ReadonlySet<string> | readonly string[];
  measurements: readonly ExportMeasurement[];
  foodEntries: readonly ExportFoodEntry[];
  hydration: readonly ExportHydration[];
  timeZone: string;
  /** Rien n'est écrit dans le futur (repas du soir noté le matin : écrit plus tard). */
  now?: number;
}

/** Sport Tandem → type d'exercice Health Connect (ExerciseSessionRecord.EXERCISE_TYPE_*). */
export function sportToHcExercise(sport: SportType): number {
  switch (sport) {
    case 'running':
      return 56;
    case 'cycling':
      return 8;
    case 'swimming':
      return 74;
    case 'tennis':
      return 76;
    case 'strength_training':
      return 70;
    case 'hiking':
      return 37;
    case 'yoga_mobility':
      return 83;
    default:
      return 0; // OTHER_WORKOUT (sports collectifs, autres)
  }
}

/** Heure locale par défaut d'un repas sans heure notée. */
const SLOT_TIME: Record<string, string> = {
  breakfast: '08:00',
  lunch: '12:30',
  snack: '16:30',
  pre_workout: '17:30',
  post_workout: '19:00',
  dinner: '19:30',
  custom: '12:00',
};
/** Créneau Tandem → MealType Health Connect (1 petit déjeuner, 2 déjeuner, 3 dîner, 4 collation). */
const SLOT_MEAL_TYPE: Record<string, number> = {
  breakfast: 1,
  lunch: 2,
  dinner: 3,
  snack: 4,
  pre_workout: 4,
  post_workout: 4,
  custom: 0,
};

const MIN = 60_000;
const iso = (t: number) => new Date(t).toISOString();
const version = (s: string) => {
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : 0;
};
const meta = (clientRecordId: string, v: string): Meta => ({
  clientRecordId,
  clientRecordVersion: version(v),
  recordingMethod: 3,
});
const grams = (g: number | null | undefined, max = 100_000): Mass | undefined =>
  g !== null && g !== undefined && g >= 0 && g <= max
    ? { value: Math.round(g * 100) / 100, unit: 'grams' }
    : undefined;
/** Retire les champs absents (la bibliothèque native refuse les valeurs nulles). */
function compact(o: {
  recordType: HcWriteRecordType;
  metadata: Meta;
  [k: string]: unknown;
}): HcWriteRecord {
  return Object.fromEntries(
    Object.entries(o).filter(([, v]) => v !== undefined),
  ) as unknown as HcWriteRecord;
}

/** Enregistrements Health Connect voulus pour les données Tandem fournies. */
export function buildHealthConnectExport(input: ExportInput): HcWriteRecord[] {
  const now = input.now ?? Date.now();
  const linked = new Set(input.hcLinkedActivityIds);
  const out: HcWriteRecord[] = [];

  // Séances saisies dans Tandem ou importées d'un fichier, jamais celles venues de Health Connect.
  for (const a of input.activities) {
    if (a.source_type === 'health_connect' || linked.has(a.id)) continue;
    const start = Date.parse(a.started_at);
    const end = start + a.duration_s * 1000;
    if (!Number.isFinite(start) || a.duration_s < 60 || end > now) continue;
    const startTime = iso(start);
    const endTime = iso(end);
    const id = `${HC_OWN_PREFIX}activity:${a.id}`;
    out.push(
      compact({
        recordType: 'ExerciseSession' as const,
        startTime,
        endTime,
        exerciseType: sportToHcExercise(a.sport),
        title: a.title?.slice(0, 80) || undefined,
        notes: a.notes?.slice(0, 500) || undefined,
        metadata: meta(id, a.updated_at),
      }),
    );
    if (a.energy_kcal !== null && a.energy_kcal > 0 && a.energy_kcal < 100_000) {
      out.push({
        recordType: 'TotalCaloriesBurned',
        startTime,
        endTime,
        energy: { value: Math.round(a.energy_kcal), unit: 'kilocalories' },
        metadata: meta(`${id}:energy`, a.updated_at),
      });
    }
    if (a.distance_m !== null && a.distance_m > 0 && a.distance_m < 1_000_000) {
      out.push({
        recordType: 'Distance',
        startTime,
        endTime,
        distance: { value: Math.round(a.distance_m * 10) / 10, unit: 'meters' },
        metadata: meta(`${id}:distance`, a.updated_at),
      });
    }
  }

  // Pesées et masse grasse saisies dans Tandem (ou importées d'un fichier).
  for (const m of input.measurements) {
    if (m.source_type === 'health_connect') continue;
    const t = Date.parse(m.measured_at);
    if (!Number.isFinite(t) || t > now) continue;
    const id = `${HC_OWN_PREFIX}body:${m.id}`;
    if (m.weight_kg !== null && m.weight_kg >= 20 && m.weight_kg <= 400) {
      out.push({
        recordType: 'Weight',
        time: iso(t),
        weight: { value: m.weight_kg, unit: 'kilograms' },
        metadata: meta(id, m.created_at),
      });
    }
    if (m.body_fat_pct !== null && m.body_fat_pct > 0 && m.body_fat_pct <= 100) {
      out.push({
        recordType: 'BodyFat',
        time: iso(t),
        percentage: m.body_fat_pct,
        metadata: meta(`${id}:fat`, m.created_at),
      });
    }
  }

  // Repas : un enregistrement par aliment noté, à l'heure notée ou à l'heure type du repas.
  for (const f of input.foodEntries) {
    if (f.validation_status !== 'validated') continue;
    const time = f.consumed_time?.slice(0, 5) || SLOT_TIME[f.meal_slot] || '12:00';
    const start = Date.parse(zonedTimeToUtc(f.local_date, time, input.timeZone));
    const end = start + 10 * MIN;
    if (!Number.isFinite(start) || end > now) continue;
    const kcal = f.energy_kcal;
    out.push(
      compact({
        recordType: 'Nutrition' as const,
        startTime: iso(start),
        endTime: iso(end),
        name: f.name.slice(0, 100) || undefined,
        mealType: SLOT_MEAL_TYPE[f.meal_slot] ?? 0,
        energy:
          kcal !== null && kcal >= 0 && kcal <= 100_000
            ? { value: Math.round(kcal * 10) / 10, unit: 'kilocalories' as const }
            : undefined,
        protein: grams(f.protein_g),
        totalCarbohydrate: grams(f.carbs_g),
        sugar: grams(f.sugars_g),
        totalFat: grams(f.fat_g),
        saturatedFat: grams(f.sat_fat_g),
        dietaryFiber: grams(f.fiber_g),
        // Sel → sodium (1 g de sodium pour 2,5 g de sel).
        sodium: grams(f.salt_g !== null ? f.salt_g / 2.5 : null, 100),
        metadata: meta(`${HC_OWN_PREFIX}food:${f.id}`, f.updated_at),
      }),
    );
  }

  // Eau : à l'heure de la saisie si elle tombe le jour noté, sinon à midi.
  for (const h of input.hydration) {
    if (!(h.volume_ml > 0 && h.volume_ml <= 100_000)) continue;
    const created = Date.parse(h.created_at);
    const sameDay =
      Number.isFinite(created) && utcToZoned(h.created_at, input.timeZone).date === h.local_date;
    const start = sameDay
      ? created
      : Date.parse(zonedTimeToUtc(h.local_date, '12:00', input.timeZone));
    const end = start + MIN;
    if (!Number.isFinite(start) || end > now) continue;
    out.push({
      recordType: 'Hydration',
      startTime: iso(start),
      endTime: iso(end),
      volume: { value: h.volume_ml, unit: 'milliliters' },
      metadata: meta(`${HC_OWN_PREFIX}hydration:${h.id}`, h.created_at),
    });
  }
  return out;
}

/** Enregistrement écrit par Tandem, relu dans Health Connect. */
export interface HcOwnRecord {
  recordType: HcWriteRecordType;
  clientRecordId: string;
  clientRecordVersion: number;
}

/**
 * Différence entre les enregistrements voulus et ceux que Tandem a déjà écrits sur la même
 * période : à écrire (nouveaux ou modifiés) et à supprimer (supprimés dans Tandem, ou dont
 * la donnée vient désormais de Health Connect).
 */
export function planHealthConnectExport(
  wanted: readonly HcWriteRecord[],
  existing: readonly HcOwnRecord[],
): { write: HcWriteRecord[]; remove: Map<HcWriteRecordType, string[]> } {
  const have = new Map(existing.map((e) => [`${e.recordType}|${e.clientRecordId}`, e]));
  const write = wanted.filter((w) => {
    const e = have.get(`${w.recordType}|${w.metadata.clientRecordId}`);
    return !e || e.clientRecordVersion < w.metadata.clientRecordVersion;
  });
  const keep = new Set(wanted.map((w) => `${w.recordType}|${w.metadata.clientRecordId}`));
  const remove = new Map<HcWriteRecordType, string[]>();
  for (const e of existing) {
    if (keep.has(`${e.recordType}|${e.clientRecordId}`)) continue;
    const list = remove.get(e.recordType) ?? [];
    list.push(e.clientRecordId);
    remove.set(e.recordType, list);
  }
  return { write, remove };
}
