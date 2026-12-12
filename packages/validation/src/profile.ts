import {
  ALLERGENS,
  BODY_AREAS,
  BUDGETS,
  CONSENT_TYPES,
  COACH_TONES,
  CONSTRAINT_CATEGORIES,
  DIETS,
  EATING_HABITS,
  EQUIPMENT,
  GOAL_TYPES,
  ISO_WEEKDAYS,
  LOAD_SENSITIVITIES,
  MAX_GOALS,
  MIN_AGE,
  NUTRITION_FOCUS,
  SEVERITIES,
  SPORT_LEVELS,
  SPORT_TYPES,
  THEME_PREFERENCES,
  TIME_SLOTS,
  UNIT_SYSTEMS,
  ageOn,
} from '@tandem/domain';
import { z } from 'zod';

/** Les bornes reprennent les contraintes CHECK des migrations 0001 et 0002. */

const unique = <T>(values: readonly T[]) => new Set(values).size === values.length;
const uniqueList = <T extends z.ZodType>(item: T, max: number) =>
  z.array(item).max(max).refine(unique, { message: 'Valeur en double' });

const ianaTimezone = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+)*$/, { message: 'Fuseau horaire invalide' });

export const profileUpdateSchema = z
  .object({
    display_name: z.string().trim().min(1).max(60).nullable(),
    birth_date: z.iso.date().nullable(),
    height_m: z.number().min(0.5).max(2.6).nullable(),
    biological_sex: z.enum(['female', 'male']).nullable(),
    timezone: ianaTimezone,
    sport_level: z.enum(SPORT_LEVELS).nullable(),
  })
  .partial();
export type ProfileUpdate = z.infer<typeof profileUpdateSchema>;

/**
 * Date de naissance saisie en JJ/MM/AAAA → AAAA-MM-JJ, âge entre MIN_AGE et 120 ans.
 * `today` est injecté pour rester déterministe (tests).
 */
export function birthDateInputSchema(today: string) {
  return z
    .string()
    .trim()
    .regex(/^\d{2}\/\d{2}\/\d{4}$/, { message: 'Format attendu : JJ/MM/AAAA' })
    .transform((v) => {
      const [d, m, y] = v.split('/');
      return `${y}-${m}-${d}`;
    })
    .refine(
      (iso) => {
        const dt = new Date(`${iso}T00:00:00Z`);
        return !Number.isNaN(dt.getTime()) && dt.toISOString().slice(0, 10) === iso;
      },
      { message: 'Date inexistante' },
    )
    .refine((iso) => iso <= today && ageOn(iso, today) >= MIN_AGE, {
      message: `Tandem est réservé aux personnes de ${MIN_AGE} ans et plus`,
    })
    .refine((iso) => ageOn(iso, today) <= 120, { message: 'Date de naissance improbable' });
}

/** Nombre saisi au clavier (virgule ou point décimal). */
export const decimalInputSchema = z
  .string()
  .trim()
  .regex(/^\d+([.,]\d+)?$/, { message: 'Nombre attendu' })
  .transform((v) => Number(v.replace(',', '.')));

/** Heure « HH:MM » (ou « HH:MM:SS » lue en base) comprise entre deux bornes incluses. */
const reminderTime = (min: string, max: string, message: string) =>
  z
    .string()
    .trim()
    .regex(/^([01]\d|2[0-3]):[0-5]\d(:00)?$/, { message: 'Heure attendue (ex. 08:00)' })
    .transform((v) => v.slice(0, 5))
    .refine((v) => v >= min && v <= max, { message });

export const preferencesUpdateSchema = z
  .object({
    unit_system: z.enum(UNIT_SYSTEMS),
    locale: z.string().min(2).max(16),
    coach_tone: z.enum(COACH_TONES),
    theme: z.enum(THEME_PREFERENCES),
    reduce_motion: z.boolean(),
    notify_training: z.boolean(),
    notify_nutrition: z.boolean(),
    notify_weekly_review: z.boolean(),
    notify_checkin: z.boolean(),
    coach_auto_review: z.boolean(),
    notify_morning_summary: z.boolean(),
    weather_place: z.string().trim().min(1).max(120).nullable(),
    weather_latitude: z.number().min(-90).max(90).nullable(),
    weather_longitude: z.number().min(-180).max(180).nullable(),
    weather_use_location: z.boolean(),
    reminder_morning: reminderTime('05:00', '11:59', 'Rappel du matin : entre 05:00 et 11:59'),
    reminder_evening: reminderTime('17:00', '22:59', 'Rappel du soir : entre 17:00 et 22:59'),
    week_starts_on: z.union([z.literal(1), z.literal(7)]),
    progression_layout: z.enum(['feed', 'tabs']),
    home_body_chart: z.boolean(),
    weight_trend: z.boolean(),
  })
  .partial();
export type PreferencesUpdate = z.infer<typeof preferencesUpdateSchema>;

export const consentInputSchema = z.object({
  consent_type: z.enum(CONSENT_TYPES),
  document_version: z.string().min(1).max(32),
  granted: z.boolean(),
});
export type ConsentInput = z.infer<typeof consentInputSchema>;

/** Objectifs dans l'ordre de priorité (le premier est l'objectif principal). */
export const goalsInputSchema = uniqueList(z.enum(GOAL_TYPES), MAX_GOALS);
export type GoalsInput = z.infer<typeof goalsInputSchema>;

export const userSportInputSchema = z.object({
  sport: z.enum(SPORT_TYPES),
  level: z.enum(SPORT_LEVELS).nullable(),
  sessions_per_week: z.number().min(0).max(21).multipleOf(0.5).nullable(),
  usual_duration_min: z.number().int().min(5).max(600).nullable(),
});
export type UserSportInput = z.infer<typeof userSportInputSchema>;

export const trainingPreferencesUpdateSchema = z
  .object({
    available_days: uniqueList(z.union(ISO_WEEKDAYS.map((d) => z.literal(d))), 7),
    preferred_slots: uniqueList(z.enum(TIME_SLOTS), TIME_SLOTS.length),
    equipment: uniqueList(z.enum(EQUIPMENT), EQUIPMENT.length),
    load_sensitivity: z.enum(LOAD_SENSITIVITIES),
    /** Niveau décrit librement (Profil > Sport), lu par les coachs ; vide = null. */
    level_description: z
      .string()
      .trim()
      .max(1000)
      .transform((v) => v || null)
      .nullable(),
  })
  .partial();
export type TrainingPreferencesUpdate = z.infer<typeof trainingPreferencesUpdateSchema>;

const foodList = z
  .array(z.string().trim().min(1).max(40))
  .max(50)
  .refine((l) => unique(l.map((f) => f.toLocaleLowerCase('fr-FR'))), {
    message: 'Aliment en double',
  });

/** Liste d'aliments saisie séparée par des virgules → tableau nettoyé. */
export const foodListInputSchema = z
  .string()
  .transform((v) =>
    v
      .split(/[,;\n]/)
      .map((s) => s.trim())
      .filter(Boolean),
  )
  .pipe(foodList);

const mealTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'Horaire HH:MM' });

export const nutritionPreferencesUpdateSchema = z
  .object({
    diet: z.enum(DIETS).nullable(),
    meals_per_day: z.number().int().min(1).max(8).nullable(),
    meal_times: z
      .array(mealTime)
      .max(8)
      .refine((l) => unique(l), { message: 'Horaire en double' }),
    cooking_time_min: z.number().int().min(0).max(240).nullable(),
    budget: z.enum(BUDGETS).nullable(),
    habits: uniqueList(z.enum(EATING_HABITS), EATING_HABITS.length),
    liked_foods: foodList,
    excluded_foods: foodList,
    nutrition_focus: uniqueList(z.enum(NUTRITION_FOCUS), NUTRITION_FOCUS.length),
  })
  .partial();
export type NutritionPreferencesUpdate = z.infer<typeof nutritionPreferencesUpdateSchema>;

export const constraintInputSchema = z
  .object({
    category: z.enum(CONSTRAINT_CATEGORIES),
    label: z.string().trim().min(1, { message: 'Intitulé requis' }).max(80),
    details: z.string().trim().max(500).nullable(),
    allergen: z.enum(ALLERGENS).nullable(),
    body_area: z.enum(BODY_AREAS).nullable(),
    severity: z.enum(SEVERITIES).nullable(),
    starts_on: z.iso.date().nullable(),
    ends_on: z.iso.date().nullable(),
    is_active: z.boolean(),
  })
  .refine((c) => !c.allergen || c.category === 'allergy' || c.category === 'intolerance', {
    message: 'Allergène réservé aux allergies et intolérances',
    path: ['allergen'],
  })
  .refine((c) => !c.body_area || c.category === 'injury', {
    message: 'Zone du corps réservée aux blessures',
    path: ['body_area'],
  })
  .refine((c) => !c.starts_on || !c.ends_on || c.ends_on >= c.starts_on, {
    message: 'La fin précède le début',
    path: ['ends_on'],
  });
export type ConstraintInput = z.infer<typeof constraintInputSchema>;

export const weightInputSchema = z.object({
  weight_kg: z.number().min(20).max(400),
  measured_at: z.iso.datetime({ offset: true }).optional(),
});
export type WeightInput = z.infer<typeof weightInputSchema>;

/** Méthodes de mesure de la masse grasse (miroir de la contrainte CHECK de la migration). */
export const BODY_FAT_METHOD_VALUES = ['smart_scale', 'skinfold', 'dexa', 'tape', 'other'] as const;

/**
 * Mesure corporelle complète (module composition corporelle). Bornes = contraintes CHECK de
 * la migration 20261208143000 ; au moins une valeur.
 */
export const bodyMeasurementInputSchema = z
  .object({
    measured_at: z.iso.datetime({ offset: true }).optional(),
    weight_kg: z.number().min(20).max(400).nullable(),
    body_fat_pct: z.number().min(2).max(70).nullable(),
    body_fat_method: z.enum(BODY_FAT_METHOD_VALUES).nullable(),
    muscle_mass_kg: z.number().min(5).max(200).nullable(),
    waist_cm: z.number().min(30).max(250).nullable(),
    hip_cm: z.number().min(40).max(250).nullable(),
    chest_cm: z.number().min(40).max(250).nullable(),
    arm_cm: z.number().min(10).max(100).nullable(),
    thigh_cm: z.number().min(20).max(150).nullable(),
  })
  .refine(
    (v) =>
      [
        v.weight_kg,
        v.body_fat_pct,
        v.muscle_mass_kg,
        v.waist_cm,
        v.hip_cm,
        v.chest_cm,
        v.arm_cm,
        v.thigh_cm,
      ].some((x) => x != null),
    { message: 'Renseigne au moins une valeur', path: ['weight_kg'] },
  )
  .refine((v) => v.body_fat_method == null || v.body_fat_pct != null, {
    message: 'Indique la masse grasse mesurée',
    path: ['body_fat_pct'],
  })
  .refine(
    (v) => v.muscle_mass_kg == null || v.weight_kg == null || v.muscle_mass_kg < v.weight_kg,
    {
      message: 'La masse musculaire dépasse le poids',
      path: ['muscle_mass_kg'],
    },
  );
export type BodyMeasurementInput = z.infer<typeof bodyMeasurementInputSchema>;

/** Cibles de composition corporelle : au moins une. */
export const bodyGoalInputSchema = z
  .object({
    target_weight_kg: z.number().min(20).max(400).nullable(),
    target_body_fat_pct: z.number().min(3).max(60).nullable(),
    target_waist_cm: z.number().min(30).max(250).nullable(),
    target_date: z.iso.date().nullable(),
  })
  .refine(
    (v) => [v.target_weight_kg, v.target_body_fat_pct, v.target_waist_cm].some((x) => x != null),
    { message: 'Fixe au moins une cible', path: ['target_weight_kg'] },
  );
export type BodyGoalInput = z.infer<typeof bodyGoalInputSchema>;
