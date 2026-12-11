import {
  COACH_BRIEFS,
  COACH_DOCUMENT_MAX_PER_MESSAGE,
  DAY_CATEGORIES,
  MEAL_SLOTS,
  MEMORY_CATEGORIES,
  RUNNING_SESSION_TYPES,
  SPORT_TYPES,
  STRENGTH_FORMATS,
  TENNIS_SESSION_TYPES,
} from '@tandem/domain';
import { z } from 'zod';

/**
 * Schémas du coach alimentaire (Phase 7) : requête de l'app vers l'Edge Function, et entrées
 * des outils de Claude. Les entrées d'outils sont revalidées ici même si l'API les contraint
 * déjà (strict: true) : une sortie de modèle reste une donnée non fiable (cahier § 16.1).
 */
const isoDate = z.iso.date();
const uuid = z.uuid();
const text = (min: number, max: number) => z.string().trim().min(min).max(max);

// ---------- Requête de l'app ----------
export const COACH_PRESETS = ['daily_review', 'weekly_review'] as const;
export type CoachPreset = (typeof COACH_PRESETS)[number];

export const COACH_ENDPOINTS = {
  nutrition: 'coach-nutrition',
  sport: 'coach-sport',
  global: 'coach-global',
} as const;

export const coachMessageRequestSchema = z.object({
  conversation_id: uuid.nullable().optional(),
  message: text(1, 2000),
  /** Écran d'où l'utilisateur parle au coach (contexte, cahier § 17). */
  screen: z
    .string()
    .regex(/^[a-z0-9/_-]{1,60}$/)
    .nullable()
    .optional(),
  /** Bilan demandé depuis un bouton : effort plus élevé, mêmes règles. */
  preset: z.enum(COACH_PRESETS).nullable().optional(),
  /** Documents importés (coach-document) joints à ce message. */
  document_ids: z.array(uuid).max(COACH_DOCUMENT_MAX_PER_MESSAGE).optional(),
  /** Bilan de la semaine demandé par l'app (pas par l'utilisateur) : une fois par semaine. */
  automatic: z.boolean().optional(),
  /** Avec automatic : synthèse du jour de l'Accueil (au lieu du bilan de la semaine). */
  brief: z.enum(COACH_BRIEFS).optional(),
  /**
   * Journée affichée à l'écran dont l'utilisateur parle (écran Nutrition, un autre jour
   * qu'aujourd'hui possible) : le coach lit les repas et les séances de ce jour-là.
   */
  day: isoDate.optional(),
  /** Avec brief 'session' : la séance enregistrée à analyser (et seulement avec lui). */
  activity_id: uuid.optional(),
});
export type CoachMessageRequest = z.infer<typeof coachMessageRequestSchema>;

export const coachMemoryInputSchema = z.object({
  category: z.enum(MEMORY_CATEGORIES),
  content: text(1, 500),
});
export type CoachMemoryInput = z.infer<typeof coachMemoryInputSchema>;

// ---------- Entrées des outils de Claude ----------
const dayRange = (maxDays: number) =>
  z
    .object({ from: isoDate, to: isoDate })
    .strict()
    .refine((r) => r.from <= r.to, 'from doit précéder to')
    .refine(
      (r) => (Date.parse(r.to) - Date.parse(r.from)) / 86_400_000 < maxDays,
      `au plus ${maxDays} jours`,
    );

export const proposalLineSchema = z
  .object({
    food_item_id: uuid.nullable(),
    recipe_id: uuid.nullable(),
    grams: z.number().min(1).max(1500),
  })
  .strict()
  .refine((l) => (l.food_item_id === null) !== (l.recipe_id === null), 'un aliment OU une recette');

const mealLabel = text(1, 40).nullable();
const plannedMealSchema = z
  .object({
    meal_slot: z.enum(MEAL_SLOTS),
    meal_label: mealLabel,
    items: z.array(proposalLineSchema).min(1).max(15),
  })
  .strict();

/** Plan alimentaire daté : 14 jours au plus, 150 lignes d'aliments au plus en tout. */
export const NUTRITION_PLAN_LIMITS = { maxDays: 14, maxMealsPerDay: 8, maxLines: 150 } as const;

export const nutritionPlanDaySchema = z
  .object({
    date: isoDate,
    day_type_id: uuid.nullable(),
    template_id: uuid.nullable(),
    replace_meals: z.boolean(),
    meals: z.array(plannedMealSchema).max(NUTRITION_PLAN_LIMITS.maxMealsPerDay),
    notes: text(1, 1000).nullable(),
  })
  .strict()
  .refine((d) => !(d.template_id && d.meals.length), 'une journée type OU des repas, pas les deux')
  .refine(
    (d) =>
      d.day_type_id !== null || d.template_id !== null || d.meals.length > 0 || d.notes !== null,
    'aucun changement pour cette date',
  )
  .refine(
    (d) => !d.replace_meals || d.template_id !== null || d.meals.length > 0,
    'replace_meals demande des repas ou une journée type',
  );

export const nutritionPlanInputSchema = z
  .object({
    title: text(1, 120),
    rationale: text(1, 1500),
    days: z.array(nutritionPlanDaySchema).min(1).max(NUTRITION_PLAN_LIMITS.maxDays),
  })
  .strict()
  .refine((v) => new Set(v.days.map((d) => d.date)).size === v.days.length, 'dates en double')
  .refine(
    (v) =>
      v.days.reduce((n, d) => n + d.meals.reduce((m, x) => m + x.items.length, 0), 0) <=
      NUTRITION_PLAN_LIMITS.maxLines,
    `au plus ${NUTRITION_PLAN_LIMITS.maxLines} lignes d’aliments en tout`,
  );
export type NutritionPlanInput = z.infer<typeof nutritionPlanInputSchema>;

export const coachToolInputSchemas = {
  get_user_profile: z.object({}).strict(),
  get_coach_memory: z.object({}).strict(),
  get_nutrition_library: z.object({}).strict(),
  get_training_schedule: dayRange(31),
  get_nutrition_targets: z.object({ date: isoDate }).strict(),
  get_food_diary: dayRange(14),
  get_weekly_nutrition_summary: dayRange(31),
  get_body_composition: z.object({}).strict(),
  get_recovery_status: z.object({}).strict(),
  get_meal_analysis: z.object({ date: isoDate.nullable().optional() }).strict(),
  search_foods: z
    .object({ query: text(2, 80), limit: z.number().int().min(1).max(15).nullable() })
    .strict(),
  calculate_nutrition_summary: z
    .object({ items: z.array(proposalLineSchema).min(1).max(40) })
    .strict(),
  create_meal_proposal: z
    .object({
      title: text(1, 120),
      rationale: text(1, 1500),
      date: isoDate,
      meal_slot: z.enum(MEAL_SLOTS),
      meal_label: mealLabel,
      items: z.array(proposalLineSchema).min(1).max(15),
    })
    .strict(),
  create_day_template_proposal: z
    .object({
      title: text(1, 120),
      rationale: text(1, 1500),
      name: text(1, 60),
      category: z.enum(DAY_CATEGORIES),
      notes: text(1, 1000).nullable(),
      meals: z
        .array(
          z
            .object({
              meal_slot: z.enum(MEAL_SLOTS),
              meal_label: mealLabel,
              items: z.array(proposalLineSchema).min(1).max(15),
            })
            .strict(),
        )
        .min(2)
        .max(8),
    })
    .strict(),
  propose_target_change: z
    .object({
      title: text(1, 120),
      rationale: text(1, 1500),
      day_type_id: uuid,
      energy_kcal: z.number().int().min(800).max(8000).nullable(),
      protein_g: z.number().min(0).max(500).nullable(),
      carbs_g: z.number().min(0).max(1500).nullable(),
      fat_g: z.number().min(0).max(400).nullable(),
      fiber_g: z.number().min(0).max(150).nullable(),
    })
    .strict(),
  propose_memory_update: z
    .object({
      category: z.enum(MEMORY_CATEGORIES),
      content: text(1, 300),
      replaces_id: uuid.nullable(),
    })
    .strict(),
  get_nutrition_plan: dayRange(NUTRITION_PLAN_LIMITS.maxDays),
  propose_nutrition_plan: nutritionPlanInputSchema,
} as const;

export type CoachToolName = keyof typeof coachToolInputSchemas;
export type CoachToolInput<N extends CoachToolName> = z.infer<(typeof coachToolInputSchemas)[N]>;
export type ProposalLineInput = z.infer<typeof proposalLineSchema>;

// ---------- Coach sportif ----------
/** Type de séance unique pour le modèle ; le serveur le range selon le sport. */
export const SESSION_TYPES = [
  ...RUNNING_SESSION_TYPES,
  ...STRENGTH_FORMATS,
  ...TENNIS_SESSION_TYPES,
] as const;
export const STEP_KINDS = ['warmup', 'run', 'recovery', 'cooldown', 'repeat', 'exercise'] as const;

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Heure HH:MM');
const nInt = (min: number, max: number) => z.number().int().min(min).max(max).nullable();

/** Étape « à plat » (sans union) : plus simple pour le modèle, rangée par le serveur. */
const stepFields = {
  duration_s: nInt(10, 14400),
  distance_m: z.number().positive().max(100_000).nullable(),
  pace_min_s_per_km: nInt(120, 1200),
  pace_max_s_per_km: nInt(120, 1200),
  note: text(1, 120).nullable(),
};
export const subStepSchema = z
  .object({ kind: z.enum(['warmup', 'run', 'recovery', 'cooldown']), ...stepFields })
  .strict();
export const stepSchema = z
  .object({
    kind: z.enum(STEP_KINDS),
    ...stepFields,
    times: nInt(2, 50),
    steps: z.array(subStepSchema).min(1).max(10).nullable(),
    exercise_id: uuid.nullable(),
    sets: nInt(1, 20),
    reps: nInt(1, 1000),
    load_kg: z.number().min(0).max(1000).nullable(),
    rest_s: nInt(0, 3600),
  })
  .strict();
export type StepInput = z.infer<typeof stepSchema>;

const sessionFields = {
  sport: z.enum(SPORT_TYPES),
  title: text(1, 80).nullable(),
  scheduled_on: isoDate,
  start_time: hhmm.nullable(),
  planned_duration_min: nInt(5, 600),
  planned_distance_m: z.number().positive().max(1_000_000).nullable(),
  target_rpe: nInt(1, 10),
  session_type: z.enum(SESSION_TYPES).nullable(),
  steps: z.array(stepSchema).max(30),
  notes: text(1, 1000).nullable(),
};
export const sessionSpecSchema = z.object(sessionFields).strict();
export type SessionSpec = z.infer<typeof sessionSpecSchema>;

export const sessionUpdateSchema = z
  .object({
    planned_session_id: uuid,
    sport: sessionFields.sport.nullable(),
    title: sessionFields.title,
    scheduled_on: isoDate.nullable(),
    start_time: sessionFields.start_time,
    planned_duration_min: sessionFields.planned_duration_min,
    planned_distance_m: sessionFields.planned_distance_m,
    target_rpe: sessionFields.target_rpe,
    session_type: sessionFields.session_type,
    steps: sessionFields.steps.nullable(),
    notes: sessionFields.notes,
  })
  .strict();
export type SessionUpdate = z.infer<typeof sessionUpdateSchema>;

/** Type de journée (carb cycling) à inscrire à une date du plan alimentaire. */
export const dayTypeAssignmentSchema = z.object({ date: isoDate, day_type_id: uuid }).strict();
export type DayTypeAssignment = z.infer<typeof dayTypeAssignmentSchema>;

export const trainingChangeInputSchema = z
  .object({
    title: text(1, 120),
    rationale: text(1, 1500),
    block: z.boolean(),
    creates: z.array(sessionSpecSchema).max(40),
    updates: z.array(sessionUpdateSchema).max(20),
    cancels: z.array(uuid).max(20),
    /** Types de journée de la période (HIGH / MODERATE / LOW), inscrits avec les séances. */
    day_types: z.array(dayTypeAssignmentSchema).max(28).default([]),
  })
  .strict()
  .refine(
    (v) => v.creates.length + v.updates.length + v.cancels.length + v.day_types.length > 0,
    'aucun changement',
  );
export type TrainingChangeInput = z.infer<typeof trainingChangeInputSchema>;

export const sportToolInputSchemas = {
  get_user_profile: z.object({}).strict(),
  get_coach_memory: z.object({}).strict(),
  get_exercise_library: z.object({}).strict(),
  get_training_status: z.object({}).strict(),
  get_recovery_data: z.object({}).strict(),
  get_training_calendar: dayRange(62),
  get_training_history: dayRange(92),
  get_session_analysis: z.object({ date: isoDate }).strict(),
  propose_training_change: trainingChangeInputSchema,
  propose_memory_update: coachToolInputSchemas.propose_memory_update,
} as const;

export type SportToolName = keyof typeof sportToolInputSchemas;
export type SportToolInput<N extends SportToolName> = z.infer<(typeof sportToolInputSchemas)[N]>;
