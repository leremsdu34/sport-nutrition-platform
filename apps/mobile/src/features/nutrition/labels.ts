import type { CarbLevel, DayCategory, FoodSourceCode, MealSlot, QuantityUnit } from '@tandem/domain';
import type { ActivityLevel, EnergyDirection } from '@tandem/nutrition-engine';

export const mealSlotLabels: Record<MealSlot, string> = {
  breakfast: 'Petit-déjeuner',
  snack: 'Collation',
  lunch: 'Déjeuner',
  pre_workout: 'Avant l’effort',
  post_workout: 'Après l’effort',
  dinner: 'Dîner',
  custom: 'Autre prise',
};

/** Prises affichées par défaut dans le journal (les autres apparaissent dès qu'elles ont une saisie). */
export const DEFAULT_SLOTS: readonly MealSlot[] = ['breakfast', 'lunch', 'snack', 'dinner'];

export const dayCategoryLabels: Record<DayCategory, string> = {
  rest: 'Repos',
  running: 'Course',
  strength: 'Musculation',
  tennis: 'Tennis',
  recovery: 'Récupération',
  custom: 'Personnalisée',
};

export const carbLevelLabels: Record<CarbLevel, string> = {
  low: 'Glucides bas (LOW)',
  moderate: 'Glucides modérés (MODERATE)',
  high: 'Glucides élevés (HIGH)',
};
export const carbLevelShort: Record<CarbLevel, string> = { low: 'LOW', moderate: 'MODERATE', high: 'HIGH' };

export const unitLabels: Record<QuantityUnit, string> = {
  g: 'g',
  ml: 'ml',
  portion: 'portion',
  serving: 'part',
};

export const sourceLabels: Record<FoodSourceCode, string> = {
  ciqual: 'CIQUAL',
  off: 'Open Food Facts',
  user: 'Mon aliment',
};

export const activityLevelLabels: Record<ActivityLevel, string> = {
  sedentary: 'Sédentaire (bureau)',
  light: 'Peu actif',
  moderate: 'Actif (debout, marche)',
  active: 'Très actif (métier physique)',
};

export const directionLabels: Record<EnergyDirection, string> = {
  loss: 'Perte de masse grasse',
  maintain: 'Maintien',
  gain: 'Prise de muscle',
};

export const kcal = (v: number | null | undefined) => (v == null ? '—' : `${Math.round(v)} kcal`);
export const grams = (v: number | null | undefined) =>
  v == null ? '—' : `${(Math.abs(v) >= 10 ? Math.round(v) : Math.round(v * 10) / 10).toLocaleString('fr-FR')} g`;
