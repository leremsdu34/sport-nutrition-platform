import type {
  DayTypeRow,
  FoodEntryRow,
  FoodItemRow,
  FoodPortionRow,
  RecentFood,
  RecipeDetail,
} from '@tandem/api-client';
import {
  emptyNutrients,
  type FoodLike,
  type MealSlot,
  type Micronutrient,
  type NutrientValues,
  type QuantityUnit,
} from '@tandem/domain';
import {
  computeRecipe,
  entrySnapshot,
  foodLineNutrients,
  recipeLineNutrients,
  resolveQuantity,
  type DayTargets,
  type RecipeNutrition,
} from '@tandem/nutrition-engine';
import type { FoodEntryInput, FoodEntryUpdate, FoodLineInput } from '@tandem/validation';

/**
 * Passage des lignes de la base aux entrées du moteur nutritionnel. Aucun calcul nutritionnel
 * ici : tout passe par @tandem/nutrition-engine (déterministe, testé).
 */
export function asFood(row: FoodItemRow): FoodLike {
  return {
    id: row.id,
    name: row.name,
    brand: row.brand,
    basis: row.basis,
    density_g_per_ml: row.density_g_per_ml,
    energy_kcal: row.energy_kcal,
    protein_g: row.protein_g,
    carbs_g: row.carbs_g,
    sugars_g: row.sugars_g,
    fat_g: row.fat_g,
    sat_fat_g: row.sat_fat_g,
    fiber_g: row.fiber_g,
    salt_g: row.salt_g,
    alcohol_g: row.alcohol_g,
    micros: (row.micros ?? {}) as Partial<Record<Micronutrient, number>>,
  };
}

export interface RecipeBookEntry {
  detail: RecipeDetail;
  nutrition: RecipeNutrition | null;
  /** Ingrédients dont l'aliment n'est plus lisible (supprimé ou masqué). */
  missing: number;
}

/** Valeurs de chaque recette, calculées par le moteur (nutrition.recipe). */
export function recipeBook(
  recipes: readonly RecipeDetail[],
  foods: ReadonlyMap<string, FoodItemRow>,
): Map<string, RecipeBookEntry> {
  const out = new Map<string, RecipeBookEntry>();
  for (const detail of recipes) {
    const ingredients = detail.ingredients.flatMap((i) => {
      const f = foods.get(i.food_item_id);
      return f ? [{ food: asFood(f), grams: Number(i.grams) }] : [];
    });
    let nutrition: RecipeNutrition | null = null;
    try {
      nutrition = ingredients.length
        ? computeRecipe({
            ingredients,
            servings: Number(detail.recipe.servings),
            cookedWeightG: detail.recipe.cooked_weight_g,
          }).value
        : null;
    } catch {
      nutrition = null;
    }
    out.set(detail.recipe.id, {
      detail,
      nutrition,
      missing: detail.ingredients.length - ingredients.length,
    });
  }
  return out;
}

/** Source d'une ligne : un aliment ou une recette. */
export type LineSource =
  | { kind: 'food'; food: FoodItemRow; portions: FoodPortionRow[] }
  | { kind: 'recipe'; recipe: RecipeBookEntry };

export function sourceName(s: LineSource) {
  return s.kind === 'food' ? s.food.name : s.recipe.detail.recipe.name;
}

/** Unités proposées pour une source. */
export function unitsFor(s: LineSource): QuantityUnit[] {
  if (s.kind === 'recipe') return ['serving', 'g'];
  const base: QuantityUnit[] = s.food.basis === 'ml' ? ['ml', 'g'] : ['g', 'ml'];
  return s.portions.length ? ['portion', ...base] : base;
}

/**
 * Dernière quantité notée d'un aliment, si elle s'applique encore (unité proposée, portion
 * toujours définie) : elle préremplit la saisie et l'ajout direct depuis les récents.
 */
export function lastQuantityFor(
  s: LineSource,
  recent: RecentFood | undefined,
): { quantity: number; unit: QuantityUnit; portion: string | null } | null {
  if (!recent || s.kind !== 'food' || recent.foodItemId !== s.food.id || !(recent.quantity > 0)) return null;
  if (!unitsFor(s).includes(recent.unit)) return null;
  if (recent.unit === 'portion') {
    const p = s.portions.find((x) => x.label === recent.portionLabel);
    return p ? { quantity: recent.quantity, unit: 'portion', portion: p.label } : null;
  }
  return { quantity: recent.quantity, unit: recent.unit, portion: null };
}

export interface ResolvedLine {
  grams: number;
  nutrients: NutrientValues | null;
  warnings: string[];
}

/** Quantité saisie → quantité de référence et valeurs (nutrition.portion). */
export function resolveLine(
  s: LineSource,
  quantity: number,
  unit: QuantityUnit,
  portionLabel: string | null,
): ResolvedLine | null {
  if (!(quantity > 0)) return null;
  try {
    if (s.kind === 'recipe') {
      const n = s.recipe.nutrition;
      if (!n) return null;
      const r = resolveQuantity({
        quantity,
        unit,
        basis: 'g',
        servingGrams: n.servingWeightG,
      });
      return {
        grams: r.grams,
        nutrients: recipeLineNutrients(n, r.grams),
        warnings: r.warnings.map((w) => w.message),
      };
    }
    const portion = s.portions.find((p) => p.label === portionLabel) ?? null;
    const r = resolveQuantity({
      quantity,
      unit,
      basis: s.food.basis,
      densityGPerMl: s.food.density_g_per_ml,
      portionGrams: portion ? Number(portion.grams) : null,
    });
    return {
      grams: r.grams,
      nutrients: foodLineNutrients(asFood(s.food), r.grams),
      warnings: r.warnings.map((w) => w.message),
    };
  } catch {
    return null;
  }
}

/** Saisie du journal : instantané des valeurs au moment de la saisie. */
export function entryInput(
  s: LineSource,
  line: { quantity: number; unit: QuantityUnit; portionLabel: string | null; resolved: ResolvedLine },
  meal: { date: string; slot: MealSlot; label: string | null; planItemId?: string | null },
): FoodEntryInput {
  const n = line.resolved.nutrients;
  const snapshot = n ? entrySnapshot(n) : { ...entrySnapshot(emptyNutrients()), algorithm_version: null };
  return {
    local_date: meal.date,
    meal_slot: meal.slot,
    meal_label: meal.slot === 'custom' ? meal.label : null,
    consumed_time: null,
    food_item_id: s.kind === 'food' ? s.food.id : null,
    recipe_id: s.kind === 'recipe' ? s.recipe.detail.recipe.id : null,
    plan_item_id: meal.planItemId ?? null,
    quantity: line.quantity,
    unit: line.unit,
    portion_label: line.unit === 'portion' ? line.portionLabel : null,
    grams: Math.max(0.1, Math.round(line.resolved.grams * 10) / 10),
    name: sourceName(s).slice(0, 200),
    brand: s.kind === 'food' ? s.food.brand : null,
    source_code: s.kind === 'food' ? s.food.source_code : 'user',
    ...snapshot,
  };
}

/** Ligne de modèle ou de plan. */
export function lineInput(
  s: LineSource,
  line: { quantity: number; unit: QuantityUnit; portionLabel: string | null; grams: number },
  meal: { slot: MealSlot; label: string | null },
): FoodLineInput {
  return {
    meal_slot: meal.slot,
    meal_label: meal.slot === 'custom' ? meal.label : null,
    food_item_id: s.kind === 'food' ? s.food.id : null,
    recipe_id: s.kind === 'recipe' ? s.recipe.detail.recipe.id : null,
    position: 1,
    quantity: line.quantity,
    unit: line.unit,
    portion_label: line.unit === 'portion' ? line.portionLabel : null,
    grams: Math.max(0.1, Math.round(line.grams * 10) / 10),
  };
}

/** Valeurs d'une ligne déjà enregistrée (modèle, plan) d'après son aliment ou sa recette. */
export function storedLineNutrients(
  line: { food_item_id: string | null; recipe_id: string | null; grams: number },
  foods: ReadonlyMap<string, FoodItemRow>,
  recipes: ReadonlyMap<string, RecipeBookEntry>,
): NutrientValues | null {
  if (line.food_item_id) {
    const f = foods.get(line.food_item_id);
    return f ? foodLineNutrients(asFood(f), Number(line.grams)) : null;
  }
  const r = line.recipe_id ? recipes.get(line.recipe_id) : undefined;
  return r?.nutrition ? recipeLineNutrients(r.nutrition, Number(line.grams)) : null;
}

export function lineName(
  line: { food_item_id: string | null; recipe_id: string | null },
  foods: ReadonlyMap<string, FoodItemRow>,
  recipes: ReadonlyMap<string, RecipeBookEntry>,
): string {
  if (line.food_item_id) return foods.get(line.food_item_id)?.name ?? 'Aliment indisponible';
  return (line.recipe_id && recipes.get(line.recipe_id)?.detail.recipe.name) || 'Recette indisponible';
}

export function quantityText(l: { quantity: number; unit: QuantityUnit; portion_label: string | null; grams: number }) {
  const q = Number(l.quantity).toLocaleString('fr-FR', { maximumFractionDigits: 2 });
  if (l.unit === 'portion') return `${q} × ${l.portion_label ?? 'portion'} (${Math.round(Number(l.grams))} g)`;
  if (l.unit === 'serving') return `${q} part${Number(l.quantity) > 1 ? 's' : ''} (${Math.round(Number(l.grams))} g)`;
  return `${q} ${l.unit}`;
}

export function targetsOf(t: DayTypeRow | null | undefined): DayTargets | null {
  if (!t) return null;
  return {
    energy_kcal: t.energy_kcal,
    protein_g: t.protein_g,
    carbs_g: t.carbs_g,
    fat_g: t.fat_g,
    fiber_g: t.fiber_g,
    water_ml: t.water_ml,
  };
}

/** Type de journée effectif d'une date : celui du plan, sinon le type par défaut. */
export function dayTypeFor(
  planDayTypeId: string | null | undefined,
  dayTypes: readonly DayTypeRow[],
): { type: DayTypeRow | null; fromPlan: boolean } {
  const planned = planDayTypeId ? dayTypes.find((t) => t.id === planDayTypeId) : undefined;
  if (planned) return { type: planned, fromPlan: true };
  return { type: dayTypes.find((t) => t.is_default) ?? null, fromPlan: false };
}

export const entriesOf = (entries: readonly FoodEntryRow[], date: string) =>
  entries.filter((e) => e.local_date === date);

/** Modification d'une saisie : seuls la date, le repas, la quantité et l'instantané changent. */
export function entryUpdate(i: FoodEntryInput): FoodEntryUpdate {
  return {
    local_date: i.local_date,
    meal_slot: i.meal_slot,
    meal_label: i.meal_label,
    quantity: i.quantity,
    unit: i.unit,
    portion_label: i.portion_label,
    grams: i.grams,
    energy_kcal: i.energy_kcal,
    protein_g: i.protein_g,
    carbs_g: i.carbs_g,
    sugars_g: i.sugars_g,
    fat_g: i.fat_g,
    sat_fat_g: i.sat_fat_g,
    fiber_g: i.fiber_g,
    salt_g: i.salt_g,
    alcohol_g: i.alcohol_g,
    micros: i.micros,
    algorithm_version: i.algorithm_version,
  };
}

/** Ligne enregistrée (plan, modèle) : aliment ou recette, quantité et repas. */
export interface StoredLine {
  id?: string;
  food_item_id: string | null;
  recipe_id: string | null;
  quantity: number;
  unit: QuantityUnit;
  portion_label: string | null;
  grams: number;
  meal_slot: MealSlot;
  meal_label: string | null;
}

/**
 * Saisies du journal à partir de lignes enregistrées (repas prévu, repas favori). Les lignes
 * dont l'aliment ou la recette n'est plus disponible sont ignorées.
 */
export function storedLinesToEntries(
  lines: readonly StoredLine[],
  library: { foods: ReadonlyMap<string, FoodItemRow>; recipes: ReadonlyMap<string, RecipeBookEntry> },
  meal: (l: StoredLine) => { date: string; slot: MealSlot; label: string | null; planItemId?: string | null },
): FoodEntryInput[] {
  return lines.flatMap((l) => {
    const food = l.food_item_id ? library.foods.get(l.food_item_id) : undefined;
    const recipe = l.recipe_id ? library.recipes.get(l.recipe_id) : undefined;
    const src: LineSource | null = food
      ? { kind: 'food', food, portions: [] }
      : recipe
        ? { kind: 'recipe', recipe }
        : null;
    if (!src) return [];
    const n = storedLineNutrients(l, library.foods, library.recipes);
    return [
      entryInput(
        src,
        {
          quantity: Number(l.quantity),
          unit: l.unit,
          portionLabel: l.portion_label,
          resolved: { grams: Number(l.grams), nutrients: n, warnings: [] },
        },
        meal(l),
      ),
    ];
  });
}

/** Lignes d'un repas favori à partir des saisies d'un repas (celles sans aliment ni recette sont écartées). */
export function favoriteLinesFromEntries(entries: readonly FoodEntryRow[]): FoodLineInput[] {
  return entries.flatMap((e, i) =>
    (e.food_item_id === null) === (e.recipe_id === null)
      ? []
      : [
          {
            meal_slot: e.meal_slot,
            meal_label: e.meal_slot === 'custom' ? e.meal_label : null,
            food_item_id: e.food_item_id,
            recipe_id: e.recipe_id,
            position: i + 1,
            quantity: Number(e.quantity),
            unit: e.unit,
            portion_label: e.unit === 'portion' ? e.portion_label : null,
            grams: Number(e.grams),
          },
        ],
  );
}
