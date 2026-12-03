import {
  createBodyService,
  createNutritionService,
  createProfileService,
  createRecoveryService,
  createTrainingService,
  type ActivityRow,
  type BodyGoalRow,
  type BodyMeasurementRow,
  type CheckinRow,
  type ConstraintRow,
  type DayTypeRow,
  type FoodEntryRow,
  type FoodItemRow,
  type HydrationRow,
  type PlanDay,
  type PlannedSessionRow,
  type ProfileBundle,
  type RecipeDetail,
  type RecoveryMetricRow,
  type TandemClient,
  type TemplateDetail,
} from '@tandem/api-client';
import type { DayTypeInfo, CatalogRecipe, FoodSafetyProfile } from '@tandem/coach-coordination';
import {
  ALLERGENS,
  DIETS,
  type Allergen,
  type Database,
  type Diet,
  type FoodLike,
  type Micronutrient,
} from '@tandem/domain';
import {
  computeRecipe,
  type DayTargets,
  type RecipeNutrition,
  type SessionLike,
} from '@tandem/nutrition-engine';

export type MemoryRow = Database['public']['Tables']['coach_memory_items']['Row'];

/**
 * Lectures du coach, toujours avec le jeton de l'utilisateur : la RLS s'applique (le coach ne
 * voit que ce que l'utilisateur voit ; allergies seulement avec le consentement santé).
 * Interface injectable : le jeu d'évaluation la remplace par des données fixes.
 */
export interface CoachData {
  profile(): Promise<ProfileBundle>;
  constraints(): Promise<ConstraintRow[]>;
  memory(): Promise<MemoryRow[]>;
  dayTypes(): Promise<DayTypeRow[]>;
  recipes(): Promise<RecipeDetail[]>;
  templates(): Promise<TemplateDetail[]>;
  foods(ids: readonly string[]): Promise<FoodItemRow[]>;
  searchFoods(query: string, limit: number): Promise<FoodItemRow[]>;
  entries(from: string, to: string): Promise<FoodEntryRow[]>;
  hydration(from: string, to: string): Promise<HydrationRow[]>;
  plan(from: string, to: string): Promise<PlanDay[]>;
  activities(from: string, to: string): Promise<ActivityRow[]>;
  planned(from: string, to: string): Promise<PlannedSessionRow[]>;
  /** Pesées et mensurations depuis `fromIso` (vides sans consentement santé : RLS). */
  bodyMeasurements(fromIso: string): Promise<BodyMeasurementRow[]>;
  bodyGoal(): Promise<BodyGoalRow | null>;
  /** Check-ins (sommeil, fatigue, stress, courbatures) et mesures de récupération. */
  checkins(from: string, to: string): Promise<CheckinRow[]>;
  metrics(from: string, to: string): Promise<RecoveryMetricRow[]>;
}

export function createSupabaseCoachData(client: TandemClient, userId: string): CoachData {
  const nutrition = createNutritionService(client);
  const profile = createProfileService(client, userId);
  const training = createTrainingService(client);
  const body = createBodyService(client);
  const recovery = createRecoveryService(client);
  return {
    profile: () => profile.load(),
    constraints: () => profile.listConstraints(),
    async memory() {
      const { data, error } = await client
        .from('coach_memory_items')
        .select('*')
        .order('created_at')
        .limit(100);
      if (error) throw error;
      return (data ?? []) as MemoryRow[];
    },
    dayTypes: () => nutrition.listDayTypes(),
    recipes: () => nutrition.listRecipes(),
    templates: () => nutrition.listTemplates(),
    foods: (ids) => (ids.length ? nutrition.getFoods(ids) : Promise.resolve([])),
    searchFoods: (q, limit) => nutrition.searchFoods(q, limit),
    entries: (from, to) => nutrition.listEntries(from, to),
    hydration: (from, to) => nutrition.listHydration(from, to),
    plan: (from, to) => nutrition.listPlan(from, to),
    activities: (from, to) => training.listActivities({ from, to, limit: 1000 }),
    planned: (from, to) => training.listPlanned(from, to),
    bodyMeasurements: (fromIso) => body.listMeasurements(fromIso),
    bodyGoal: () => body.getGoal(),
    checkins: (from, to) => recovery.listCheckins(from, to),
    metrics: (from, to) => recovery.listMetrics(from, to),
  };
}

// ---------- Passage des lignes de la base aux entrées des moteurs ----------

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

/** Recettes avec leurs valeurs calculées par le moteur (nutrition.recipe). */
export function recipeCatalog(
  recipes: readonly RecipeDetail[],
  foods: ReadonlyMap<string, FoodItemRow>,
): Map<string, CatalogRecipe & { servings: number; missing: number }> {
  const out = new Map<string, CatalogRecipe & { servings: number; missing: number }>();
  for (const { recipe, ingredients } of recipes) {
    const usable = ingredients.flatMap((i) => {
      const f = foods.get(i.food_item_id);
      return f ? [{ food: asFood(f), grams: Number(i.grams), name: f.name }] : [];
    });
    const nutrition = safeRecipe(() =>
      usable.length
        ? computeRecipe({
            ingredients: usable,
            servings: Number(recipe.servings),
            cookedWeightG: recipe.cooked_weight_g,
          }).value
        : null,
    );
    if (!nutrition) continue;
    out.set(recipe.id, {
      id: recipe.id,
      name: recipe.name,
      nutrition,
      ingredientNames: usable.map((u) => u.name),
      servings: Number(recipe.servings),
      missing: ingredients.length - usable.length,
    });
  }
  return out;
}

function safeRecipe(f: () => RecipeNutrition | null): RecipeNutrition | null {
  try {
    return f();
  } catch {
    return null;
  }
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

export function dayTypeInfo(t: DayTypeRow): DayTypeInfo {
  return {
    id: t.id,
    name: t.name,
    category: t.category,
    updated_at: t.updated_at,
    energy_kcal: t.energy_kcal,
    protein_g: t.protein_g,
    carbs_g: t.carbs_g,
    fat_g: t.fat_g,
    fiber_g: t.fiber_g,
  };
}

/** Type de journée d'une date : celui du plan, sinon le type par défaut. */
export function dayTypeFor(
  planDayTypeId: string | null | undefined,
  dayTypes: readonly DayTypeRow[],
) {
  const planned = planDayTypeId ? dayTypes.find((t) => t.id === planDayTypeId) : undefined;
  if (planned) return { type: planned, fromPlan: true };
  return { type: dayTypes.find((t) => t.is_default) ?? null, fromPlan: false };
}

/** Séances d'un jour pour la suggestion de type de journée (réalisées + prévues non faites). */
export function sessionsOf(
  planned: readonly PlannedSessionRow[],
  activities: readonly ActivityRow[],
): SessionLike[] {
  const doneIds = new Set(activities.map((a) => a.planned_session_id).filter(Boolean));
  return [
    ...activities.map((a) => ({
      sport: a.sport,
      durationMin: Math.round(a.duration_s / 60),
      rpe: a.rpe,
      done: true,
    })),
    ...planned
      .filter((p) => p.status === 'planned' && !doneIds.has(p.id))
      .map((p) => ({
        sport: p.sport,
        durationMin: p.planned_duration_min,
        rpe: p.target_rpe,
        done: false,
      })),
  ];
}

export function safetyProfile(
  bundle: ProfileBundle,
  constraints: readonly ConstraintRow[],
): FoodSafetyProfile {
  const diet = (DIETS as readonly string[]).includes(bundle.nutrition.diet ?? '')
    ? (bundle.nutrition.diet as Diet)
    : null;
  return {
    diet,
    excludedFoods: bundle.nutrition.excluded_foods,
    allergies: constraints
      .filter((c) => c.is_active && (c.category === 'allergy' || c.category === 'intolerance'))
      .map((c) => ({
        allergen: (ALLERGENS as readonly string[]).includes(c.allergen ?? '')
          ? (c.allergen as Allergen)
          : null,
        label: c.label,
      })),
  };
}
