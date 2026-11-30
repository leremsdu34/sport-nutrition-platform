/**
 * Profil utilisateur (cahier § 4, migration 0002).
 * Les énumérations PostgreSQL sont vérifiées par test (profile.test.ts) ;
 * les listes contrôlées par CHECK le sont aussi.
 */

export const GOAL_TYPES = [
  'fat_loss',
  'muscle_gain',
  'recomposition',
  'maintenance',
  'performance',
  'endurance',
  'strength',
  'mobility',
  'recovery',
] as const;
export type GoalType = (typeof GOAL_TYPES)[number];
export const MAX_GOALS = 9;

export const SPORT_TYPES = [
  'running',
  'strength_training',
  'tennis',
  'cycling',
  'swimming',
  'hiking',
  'team_sports',
  'yoga_mobility',
  'other',
] as const;
export type SportType = (typeof SPORT_TYPES)[number];

export const SPORT_LEVELS = ['beginner', 'intermediate', 'advanced', 'competitive'] as const;
export type SportLevel = (typeof SPORT_LEVELS)[number];

export const CONSTRAINT_CATEGORIES = [
  'injury',
  'medical',
  'allergy',
  'intolerance',
  'schedule',
  'other',
] as const;
export type ConstraintCategory = (typeof CONSTRAINT_CATEGORIES)[number];

/** Catégories relevant de l'article 9 du RGPD : consentement health_data requis. */
export const HEALTH_CONSTRAINT_CATEGORIES = [
  'injury',
  'medical',
  'allergy',
  'intolerance',
] as const satisfies readonly ConstraintCategory[];

export function isHealthConstraint(category: ConstraintCategory): boolean {
  return (HEALTH_CONSTRAINT_CATEGORIES as readonly ConstraintCategory[]).includes(category);
}

/** Allergènes du règlement UE 1169/2011 (annexe II) et intolérances usuelles. */
export const ALLERGENS = [
  'gluten',
  'crustaceans',
  'eggs',
  'fish',
  'peanuts',
  'soy',
  'milk',
  'tree_nuts',
  'celery',
  'mustard',
  'sesame',
  'sulphites',
  'lupin',
  'molluscs',
  'lactose',
  'fructose',
  'other',
] as const;
export type Allergen = (typeof ALLERGENS)[number];

export const BODY_AREAS = [
  'neck',
  'shoulder',
  'elbow',
  'wrist_hand',
  'back',
  'hip',
  'knee',
  'ankle_foot',
  'thigh',
  'calf',
  'other',
] as const;
export type BodyArea = (typeof BODY_AREAS)[number];

export const SEVERITIES = ['mild', 'moderate', 'severe'] as const;
export type Severity = (typeof SEVERITIES)[number];

export const TIME_SLOTS = ['early_morning', 'morning', 'midday', 'afternoon', 'evening'] as const;
export type TimeSlot = (typeof TIME_SLOTS)[number];

export const EQUIPMENT = [
  'none',
  'dumbbells',
  'barbell',
  'kettlebell',
  'resistance_bands',
  'pull_up_bar',
  'bench',
  'gym_access',
  'treadmill',
  'home_trainer',
  'pool_access',
  'tennis_court',
  'heart_rate_monitor',
] as const;
export type Equipment = (typeof EQUIPMENT)[number];

export const DIETS = ['omnivore', 'flexitarian', 'pescatarian', 'vegetarian', 'vegan'] as const;
export type Diet = (typeof DIETS)[number];

export const BUDGETS = ['tight', 'moderate', 'comfortable'] as const;
export type Budget = (typeof BUDGETS)[number];

export const EATING_HABITS = [
  'skips_breakfast',
  'intermittent_fasting',
  'eats_out_often',
  'batch_cooking',
  'late_dinner',
  'snacks_often',
  'shift_work',
] as const;
export type EatingHabit = (typeof EATING_HABITS)[number];

export const NUTRITION_FOCUS = [
  'more_protein',
  'more_fiber',
  'less_added_sugar',
  'more_vegetables',
  'hydration',
  'regular_meals',
  'sport_fueling',
] as const;
export type NutritionFocus = (typeof NUTRITION_FOCUS)[number];

/** Jours ISO : 1 = lundi … 7 = dimanche. */
export const ISO_WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;
export type IsoWeekday = (typeof ISO_WEEKDAYS)[number];

/** Âge révolu à une date donnée (dates ISO AAAA-MM-JJ, sans fuseau). */
export function ageOn(birthDate: string, onDate: string): number {
  const [by, bm, bd] = birthDate.split('-').map(Number) as [number, number, number];
  const [y, m, d] = onDate.split('-').map(Number) as [number, number, number];
  if ([by, bm, bd, y, m, d].some((n) => !Number.isInteger(n))) {
    throw new RangeError('ageOn: date invalide');
  }
  const beforeBirthday = m < bm || (m === bm && d < bd);
  return y - by - (beforeBirthday ? 1 : 0);
}

/** Âge minimal pour utiliser l'application seul (RGPD, consentement numérique en France). */
export const MIN_AGE = 15;

export interface ProfileSnapshot {
  birthDate: string | null;
  heightM: number | null;
  sportLevel: SportLevel | null;
  hasWeight: boolean;
  goals: number;
  sports: number;
  availableDays: number;
  diet: string | null;
  mealsPerDay: number | null;
}

export const PROFILE_SECTIONS = ['general', 'goals', 'sport', 'nutrition'] as const;
export type ProfileSection = (typeof PROFILE_SECTIONS)[number];

/**
 * Complétude du profil, par section. Les contraintes sont facultatives et
 * le poids n'est pas exigé (il dépend du consentement santé).
 */
export function profileCompletion(p: ProfileSnapshot): {
  sections: Record<ProfileSection, boolean>;
  ratio: number;
} {
  const sections: Record<ProfileSection, boolean> = {
    general: p.birthDate !== null && p.heightM !== null && p.sportLevel !== null,
    goals: p.goals > 0,
    sport: p.sports > 0 && p.availableDays > 0,
    nutrition: p.diet !== null && p.mealsPerDay !== null,
  };
  const done = Object.values(sections).filter(Boolean).length;
  return { sections, ratio: done / PROFILE_SECTIONS.length };
}
