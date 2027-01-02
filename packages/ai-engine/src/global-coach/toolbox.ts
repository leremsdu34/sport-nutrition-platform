import type { CoachToolbox } from '../nutrition-coach/loop';
import type { ToolOutcome } from '../nutrition-coach/toolbox';

/** Outils du programme sportif donnés au coach unique, en plus de ceux du coach alimentaire. */
export const TRAINING_TOOLS_FOR_GLOBAL = [
  'get_training_status',
  'get_recovery_data',
  'get_training_calendar',
  'get_training_history',
  'get_session_analysis',
  'get_exercise_library',
  'propose_training_change',
] as const;

/** Profil réuni : celui du coach alimentaire, complété par les champs du profil sportif. */
export function mergeProfiles(nutrition: ToolOutcome, sport: ToolOutcome): ToolOutcome {
  if (nutrition.isError) return nutrition;
  if (sport.isError) return nutrition;
  try {
    const n = JSON.parse(nutrition.content) as Record<string, unknown>;
    const s = JSON.parse(sport.content) as Record<string, unknown>;
    return { isError: false, content: JSON.stringify({ ...s, ...n }) };
  } catch {
    return nutrition;
  }
}

/**
 * Boîte à outils du coach unique : celle du coach alimentaire, plus les outils du programme
 * sportif (boîte créée au premier appel) ; le profil réunit les deux lectures.
 */
export function globalToolbox(food: CoachToolbox, sportBox: () => CoachToolbox): CoachToolbox {
  let sport: CoachToolbox | null = null;
  const training = () => (sport ??= sportBox());
  const borrowed = new Set<string>(TRAINING_TOOLS_FOR_GLOBAL);
  return {
    label: (name) => (borrowed.has(name) ? training().label(name) : food.label(name)),
    async run(name, input) {
      if (borrowed.has(name)) return training().run(name, input);
      if (name === 'get_user_profile') {
        const [n, s] = await Promise.all([food.run(name, input), training().run(name, input)]);
        return mergeProfiles(n, s);
      }
      return food.run(name, input);
    },
  };
}
