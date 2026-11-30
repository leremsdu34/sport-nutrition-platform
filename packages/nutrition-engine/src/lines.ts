import { nutrientsOf, type FoodLike, type NutrientValues } from '@tandem/domain';
import { algorithmTag, PORTION_ALGORITHM } from './algorithms';
import { scaleNutrients } from './nutrients';
import { recipeAsFood, type RecipeNutrition } from './recipe';

/**
 * Valeurs d'une ligne (journal, modèle, plan) : un aliment ou une recette, une quantité résolue
 * (nutrition.portion 1.0.0). C'est ce calcul qui fige les valeurs d'une saisie du journal.
 */
export type Per100Source = Pick<
  FoodLike,
  'energy_kcal' | 'protein_g' | 'carbs_g' | 'sugars_g' | 'fat_g' | 'sat_fat_g' | 'fiber_g' | 'salt_g' | 'alcohol_g' | 'micros'
>;

export function foodLineNutrients(food: Per100Source, grams: number): NutrientValues {
  return scaleNutrients(nutrientsOf(food), grams);
}

export function recipeLineNutrients(recipe: RecipeNutrition, grams: number): NutrientValues | null {
  const per100 = recipeAsFood(recipe);
  return per100 ? foodLineNutrients(per100, grams) : null;
}

/** Colonnes figées d'une saisie du journal. */
export function entrySnapshot(values: NutrientValues) {
  return {
    energy_kcal: values.energy_kcal,
    protein_g: values.protein_g,
    carbs_g: values.carbs_g,
    sugars_g: values.sugars_g,
    fat_g: values.fat_g,
    sat_fat_g: values.sat_fat_g,
    fiber_g: values.fiber_g,
    salt_g: values.salt_g,
    alcohol_g: values.alcohol_g,
    micros: values.micros,
    algorithm_version: algorithmTag(PORTION_ALGORITHM),
  };
}
