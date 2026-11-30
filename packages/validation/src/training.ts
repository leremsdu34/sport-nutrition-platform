import {
  BODY_AREAS,
  DATA_QUALITIES,
  EXERCISE_EQUIPMENT,
  EXERCISE_MEASURES,
  ISO_WEEKDAYS,
  MUSCLE_GROUPS,
  RUNNING_SESSION_TYPES,
  RUN_STEP_KINDS,
  SPORT_LEVELS,
  SPORT_TYPES,
  STRENGTH_FORMATS,
  TENNIS_SESSION_TYPES,
  addDays,
} from '@tandem/domain';
import { z } from 'zod';

/** Les bornes reprennent les contraintes CHECK de la migration 0003. */

const oneDecimal = (n: number) => Math.abs(n * 10 - Math.round(n * 10)) < 1e-9;
const intIn = (min: number, max: number) => z.number().int().min(min).max(max);
const nullableInt = (min: number, max: number) => intIn(min, max).nullable();
const tempo = z.string().regex(/^[0-9X]{4}$/, { message: 'Tempo sur 4 caractères, ex. 3010' });
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'Heure HH:MM' });

/** Cohérence du type de séance avec le sport (CHECK de la base). */
function subtypeMatchesSport(v: {
  sport: string;
  running_type?: string | null | undefined;
  strength_format?: string | null | undefined;
  tennis_type?: string | null | undefined;
}): boolean {
  return (
    (v.running_type == null || v.sport === 'running') &&
    (v.strength_format == null || v.sport === 'strength_training') &&
    (v.tennis_type == null || v.sport === 'tennis')
  );
}
const subtypeMessage = { message: 'Type de séance incompatible avec le sport', path: ['sport'] };

export const activityInputSchema = z
  .object({
    sport: z.enum(SPORT_TYPES),
    title: z.string().trim().min(1).max(80).nullable(),
    started_at: z.iso.datetime({ offset: true }),
    timezone: z.string().min(1).max(64),
    duration_s: intIn(60, 86400),
    distance_m: z.number().positive().max(1_000_000).refine(oneDecimal).nullable(),
    elevation_gain_m: z.number().min(0).max(20000).refine(oneDecimal).nullable(),
    avg_cadence_spm: nullableInt(60, 260),
    rpe: nullableInt(1, 10),
    fatigue_after: nullableInt(1, 5),
    energy_kcal: nullableInt(0, 20000),
    energy_quality: z.enum(DATA_QUALITIES).nullable(),
    running_type: z.enum(RUNNING_SESSION_TYPES).nullable(),
    strength_format: z.enum(STRENGTH_FORMATS).nullable(),
    tennis_type: z.enum(TENNIS_SESSION_TYPES).nullable(),
    notes: z.string().trim().max(1000).nullable(),
    planned_session_id: z.uuid().nullable(),
  })
  .refine(subtypeMatchesSport, subtypeMessage)
  .refine((v) => (v.energy_kcal == null) === (v.energy_quality == null), {
    message: 'Dépense énergétique : préciser si elle est mesurée, estimée ou déclarée',
    path: ['energy_quality'],
  });
export type ActivityInput = z.infer<typeof activityInputSchema>;

export const exerciseSetInputSchema = z
  .object({
    exercise_id: z.uuid(),
    position: intIn(1, 50),
    set_number: intIn(1, 50),
    reps: nullableInt(0, 1000),
    load_kg: z
      .number()
      .min(0)
      .max(1000)
      .refine(oneDecimal, { message: 'Charge au dixième' })
      .nullable(),
    duration_s: nullableInt(1, 7200),
    rest_s: nullableInt(0, 3600),
    tempo: tempo.nullable(),
    is_warmup: z.boolean(),
    round: nullableInt(1, 50),
  })
  .refine((s) => s.reps != null || s.duration_s != null, {
    message: 'Répétitions ou durée requises',
    path: ['reps'],
  });
export type ExerciseSetInput = z.infer<typeof exerciseSetInputSchema>;

export const exerciseSetsInputSchema = z
  .array(exerciseSetInputSchema)
  .max(300)
  .refine((l) => new Set(l.map((s) => `${s.position}:${s.set_number}`)).size === l.length, {
    message: 'Série en double',
  });

export const activityHealthInputSchema = z
  .object({
    avg_hr: nullableInt(30, 240),
    max_hr: nullableInt(30, 240),
    discomfort_area: z.enum(BODY_AREAS).nullable(),
    discomfort_level: nullableInt(1, 10),
    discomfort_note: z.string().trim().max(280).nullable(),
  })
  .refine((h) => h.avg_hr == null || h.max_hr == null || h.max_hr >= h.avg_hr, {
    message: 'La FC max doit être supérieure ou égale à la FC moyenne',
    path: ['max_hr'],
  })
  .refine((h) => h.discomfort_level == null || h.discomfort_area != null, {
    message: 'Indique la zone de la gêne',
    path: ['discomfort_area'],
  })
  .refine((h) => h.avg_hr != null || h.max_hr != null || h.discomfort_area != null, {
    message: 'Aucune donnée',
  });
export type ActivityHealthInput = z.infer<typeof activityHealthInputSchema>;

/** Séance structurée (planned_sessions.structure). */
const runStepSchema = z
  .object({
    kind: z.enum(RUN_STEP_KINDS),
    duration_s: intIn(10, 14400).optional(),
    distance_m: z.number().positive().max(100_000).optional(),
    pace_min_s_per_km: intIn(120, 1200).optional(),
    pace_max_s_per_km: intIn(120, 1200).optional(),
    note: z.string().trim().max(120).optional(),
  })
  .refine((s) => s.duration_s != null || s.distance_m != null, {
    message: 'Durée ou distance requise',
  })
  .refine(
    (s) =>
      s.pace_min_s_per_km == null ||
      s.pace_max_s_per_km == null ||
      s.pace_max_s_per_km >= s.pace_min_s_per_km,
    { message: 'Plage d’allure inversée' },
  );
const repeatSchema = z.object({
  kind: z.literal('repeat'),
  times: intIn(2, 50),
  steps: z.array(runStepSchema).min(1).max(10),
});
const prescriptionSchema = z
  .object({
    kind: z.literal('exercise'),
    exercise_id: z.uuid(),
    sets: intIn(1, 20),
    reps: intIn(1, 1000).optional(),
    duration_s: intIn(1, 7200).optional(),
    load_kg: z.number().min(0).max(1000).optional(),
    rest_s: intIn(0, 3600).optional(),
    tempo: tempo.optional(),
  })
  .refine((p) => p.reps != null || p.duration_s != null, {
    message: 'Répétitions ou durée requises',
  });
export const plannedStructureSchema = z
  .array(z.union([runStepSchema, repeatSchema, prescriptionSchema]))
  .max(60);

export const plannedSessionInputSchema = z
  .object({
    sport: z.enum(SPORT_TYPES),
    title: z.string().trim().min(1).max(80).nullable(),
    scheduled_on: z.iso.date(),
    start_time: hhmm.nullable(),
    planned_duration_min: nullableInt(5, 600),
    planned_distance_m: z.number().positive().max(1_000_000).nullable(),
    target_rpe: nullableInt(1, 10),
    running_type: z.enum(RUNNING_SESSION_TYPES).nullable(),
    strength_format: z.enum(STRENGTH_FORMATS).nullable(),
    tennis_type: z.enum(TENNIS_SESSION_TYPES).nullable(),
    structure: plannedStructureSchema,
    notes: z.string().trim().max(1000).nullable(),
  })
  .refine(subtypeMatchesSport, subtypeMessage)
  .refine((s) => JSON.stringify(s.structure).length <= 20000, {
    message: 'Séance structurée trop longue',
    path: ['structure'],
  });
export type PlannedSessionInput = z.infer<typeof plannedSessionInputSchema>;

/** Programme récurrent : jours de la semaine entre deux dates, 26 semaines au plus. */
export const recurrenceInputSchema = z
  .object({
    weekdays: z
      .array(z.union(ISO_WEEKDAYS.map((d) => z.literal(d))))
      .min(1, { message: 'Choisis au moins un jour' })
      .max(7)
      .refine((l) => new Set(l).size === l.length, { message: 'Jour en double' }),
    from: z.iso.date(),
    to: z.iso.date(),
  })
  .refine((r) => r.to >= r.from, { message: 'La fin précède le début', path: ['to'] })
  .refine((r) => r.to <= addDays(r.from, 26 * 7), {
    message: '26 semaines au plus',
    path: ['to'],
  });
export type RecurrenceInput = z.infer<typeof recurrenceInputSchema>;

export const exerciseInputSchema = z.object({
  name: z.string().trim().min(1, { message: 'Nom requis' }).max(80),
  muscle_group: z.enum(MUSCLE_GROUPS),
  secondary_muscles: z
    .array(z.enum(MUSCLE_GROUPS))
    .max(MUSCLE_GROUPS.length)
    .refine((l) => new Set(l).size === l.length),
  required_equipment: z
    .array(z.enum(EXERCISE_EQUIPMENT))
    .max(EXERCISE_EQUIPMENT.length)
    .refine((l) => new Set(l).size === l.length),
  level: z.enum(SPORT_LEVELS),
  measure: z.enum(EXERCISE_MEASURES),
  description: z.string().trim().max(500).nullable(),
  instructions: z.string().trim().max(1500).nullable(),
  default_sets: nullableInt(1, 20),
  default_reps: nullableInt(1, 100),
  default_rest_s: nullableInt(0, 600),
});
export type ExerciseInput = z.infer<typeof exerciseInputSchema>;
