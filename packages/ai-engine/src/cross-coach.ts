import type { CoachToolbox } from './nutrition-coach/loop';
import type { ToolDefinition } from './nutrition-coach/tools';

/**
 * Chaque coach gère l'alimentation ET l'entraînement (spécialisé dans les deux domaines, demande
 * de Remi du 08/12/2026) : le coach alimentaire peut aussi créer,
 * modifier ou annuler des séances (propose_training_change), et le coach sportif préparer les
 * repas assortis au programme (propose_nutrition_plan). Chacun garde sa spécialité (prompt,
 * lectures d'office, contrôle des chiffres) et emprunte à l'autre les outils listés ici, avec
 * le même code serveur et les mêmes contrôles.
 */

/** Outils du coach sportif prêtés au coach alimentaire. */
export const TRAINING_TOOLS_FOR_NUTRITION = [
  'get_training_status',
  'get_recovery_data',
  'get_training_calendar',
  'get_training_history',
  'get_exercise_library',
  'propose_training_change',
] as const;

/** Outils du coach alimentaire prêtés au coach sportif. */
export const NUTRITION_TOOLS_FOR_SPORT = [
  'get_meal_analysis',
  'get_food_diary',
  'get_weekly_nutrition_summary',
  'get_body_composition',
  'get_nutrition_plan',
  'get_nutrition_library',
  'get_nutrition_targets',
  'search_foods',
  'calculate_nutrition_summary',
  'create_meal_proposal',
  'propose_nutrition_plan',
] as const;

/** Définitions des outils nommés, dans l'ordre demandé (erreur si l'un manque). */
export function pickTools(
  from: readonly ToolDefinition[],
  names: readonly string[],
): ToolDefinition[] {
  return names.map((name) => {
    const t = from.find((x) => x.name === name);
    if (!t) throw new Error(`outil ${name} introuvable`);
    return t;
  });
}

/**
 * Boîte à outils d'un coach augmentée d'outils empruntés : les noms empruntés vont à la
 * seconde boîte (créée seulement au premier appel), tout le reste à la boîte du coach.
 */
export function combineToolboxes(
  own: CoachToolbox,
  borrowed: () => CoachToolbox,
  borrowedNames: readonly string[],
): CoachToolbox {
  const names = new Set(borrowedNames);
  let other: CoachToolbox | null = null;
  const lend = () => (other ??= borrowed());
  return {
    label: (name) => (names.has(name) ? lend().label(name) : own.label(name)),
    run: (name, input) => (names.has(name) ? lend().run(name, input) : own.run(name, input)),
  };
}
