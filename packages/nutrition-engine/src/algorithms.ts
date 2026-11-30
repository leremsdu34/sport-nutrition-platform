import type { AlgorithmRef } from '@tandem/domain';

/** Versions publiées (miroir de algorithm_versions, migration 0005). */
export const PORTION_ALGORITHM = { id: 'nutrition.portion', version: '1.0.0' } as const;
export const RECIPE_ALGORITHM = { id: 'nutrition.recipe', version: '1.0.0' } as const;
export const DAY_TOTALS_ALGORITHM = { id: 'nutrition.day_totals', version: '1.0.0' } as const;
export const ENERGY_CHECK_ALGORITHM = { id: 'nutrition.energy_check', version: '1.0.0' } as const;
export const NEEDS_ALGORITHM = { id: 'nutrition.needs', version: '1.0.0' } as const;
export const TARGETS_ALGORITHM = { id: 'nutrition.targets', version: '1.0.0' } as const;
export const CARB_CYCLING_ALGORITHM = { id: 'nutrition.carb_cycling', version: '1.0.0' } as const;
export const DAY_TYPE_SUGGESTION_ALGORITHM = {
  id: 'nutrition.day_type_suggestion',
  version: '1.0.0',
} as const;
export const PLAN_VS_ACTUAL_ALGORITHM = { id: 'nutrition.plan_vs_actual', version: '1.0.0' } as const;
export const REVIEW_ALGORITHM = { id: 'nutrition.review', version: '1.0.0' } as const;

export const NUTRITION_ALGORITHMS: readonly AlgorithmRef[] = [
  PORTION_ALGORITHM,
  RECIPE_ALGORITHM,
  DAY_TOTALS_ALGORITHM,
  ENERGY_CHECK_ALGORITHM,
  NEEDS_ALGORITHM,
  TARGETS_ALGORITHM,
  CARB_CYCLING_ALGORITHM,
  DAY_TYPE_SUGGESTION_ALGORITHM,
  PLAN_VS_ACTUAL_ALGORITHM,
  REVIEW_ALGORITHM,
];

/** Étiquette « id@version » stockée avec une valeur calculée (food_entries.algorithm_version). */
export const algorithmTag = (a: AlgorithmRef) => `${a.id}@${a.version}`;
