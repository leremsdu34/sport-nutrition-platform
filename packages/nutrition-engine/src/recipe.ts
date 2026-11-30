import { inputsHash } from '@tandem/shared';
import { nutrientsOf, type EngineResult, type EngineWarning, type FoodLike } from '@tandem/domain';
import { RECIPE_ALGORITHM } from './algorithms';
import { per100From, scaleNutrients, sumNutrients, type NutrientTotals } from './nutrients';

/**
 * Valeurs d'une recette (nutrition.recipe 1.0.0, cahier § 7.5).
 * Recalculées à chaque modification d'ingrédient ou de quantité : rien n'est stocké.
 *  - total : somme des ingrédients (quantités crues saisies) ;
 *  - par part : total / nombre de parts ;
 *  - pour 100 g : rapporté au poids cuit s'il est saisi (l'eau perdue ou absorbée à la cuisson
 *    change la densité nutritionnelle), sinon au poids cru total.
 */
export interface RecipeIngredientInput {
  food: Pick<FoodLike, 'energy_kcal' | 'protein_g' | 'carbs_g' | 'sugars_g' | 'fat_g' | 'sat_fat_g' | 'fiber_g' | 'salt_g' | 'alcohol_g' | 'micros'>;
  grams: number;
}

export interface RecipeInput {
  ingredients: readonly RecipeIngredientInput[];
  servings: number;
  cookedWeightG?: number | null;
}

export interface RecipeNutrition {
  total: NutrientTotals;
  perServing: NutrientTotals;
  per100g: NutrientTotals | null;
  rawWeightG: number;
  /** Poids de référence du plat (cuit si saisi, sinon cru). */
  weightG: number;
  servingWeightG: number;
  /** Poids cuit / poids cru ; null sans poids cuit. */
  yieldFactor: number | null;
}

const round = (v: number, d = 1) => Math.round((v + Number.EPSILON) * 10 ** d) / 10 ** d;

export function computeRecipe(input: RecipeInput): EngineResult<RecipeNutrition> {
  if (!(input.servings > 0)) throw new RangeError('nombre de parts invalide');
  const warnings: EngineWarning[] = [];
  const lines = input.ingredients.map((i) => scaleNutrients(nutrientsOf(i.food), i.grams));
  const total = sumNutrients(lines);
  const rawWeight = round(input.ingredients.reduce((s, i) => s + i.grams, 0));
  const cooked = input.cookedWeightG ?? null;
  const weight = cooked !== null && cooked > 0 ? cooked : rawWeight;
  if (input.ingredients.length === 0) {
    warnings.push({ code: 'empty_recipe', message: 'Ajoute au moins un ingrédient.' });
  }
  if (total.incomplete.length) {
    warnings.push({
      code: 'incomplete_values',
      message: 'Certains ingrédients n’ont pas toutes leurs valeurs : les totaux sont des minimums.',
    });
  }
  const yieldFactor = cooked !== null && cooked > 0 && rawWeight > 0 ? round(cooked / rawWeight, 3) : null;
  if (yieldFactor !== null && (yieldFactor < 0.2 || yieldFactor > 4)) {
    warnings.push({
      code: 'yield_unusual',
      message: 'Le poids cuit est très différent du poids cru : vérifie-le.',
    });
  }
  const scaleTotals = (factor: number): NutrientTotals => ({
    ...scaleNutrients(total, factor * 100),
    incomplete: total.incomplete,
    count: total.count,
  });
  const value: RecipeNutrition = {
    total,
    perServing: scaleTotals(1 / input.servings),
    per100g:
      weight > 0
        ? { ...per100From(total, weight), incomplete: total.incomplete, count: total.count }
        : null,
    rawWeightG: rawWeight,
    weightG: round(weight),
    servingWeightG: round(weight / input.servings),
    yieldFactor,
  };
  const known = lines.length
    ? lines.filter((l) => l.energy_kcal !== null && l.protein_g !== null && l.carbs_g !== null && l.fat_g !== null).length / lines.length
    : 0;
  return {
    value,
    algorithm: RECIPE_ALGORITHM,
    inputsHash: inputsHash(input),
    dataQuality: 'mixed',
    completeness: round(known, 2),
    warnings,
  };
}

/** Une recette vue comme un aliment « pour 100 g » (pour le journal et les modèles). */
export function recipeAsFood(
  nutrition: RecipeNutrition,
): Pick<FoodLike, 'energy_kcal' | 'protein_g' | 'carbs_g' | 'sugars_g' | 'fat_g' | 'sat_fat_g' | 'fiber_g' | 'salt_g' | 'alcohol_g' | 'micros'> | null {
  const p = nutrition.per100g;
  if (!p) return null;
  return {
    energy_kcal: p.energy_kcal,
    protein_g: p.protein_g,
    carbs_g: p.carbs_g,
    sugars_g: p.sugars_g,
    fat_g: p.fat_g,
    sat_fat_g: p.sat_fat_g,
    fiber_g: p.fiber_g,
    salt_g: p.salt_g,
    alcohol_g: p.alcohol_g,
    micros: p.micros,
  };
}
