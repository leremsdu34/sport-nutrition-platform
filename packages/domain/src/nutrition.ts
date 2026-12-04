/**
 * Nutrition (cahier § 7 et § 8, Phase 0 § 9, migration 0005).
 * Les listes contrôlées par CHECK en base sont vérifiées par test (nutrition.test.ts).
 *
 * Convention : toute valeur nutritionnelle absente vaut `null` (inconnue), jamais 0.
 * Les valeurs d'un aliment sont exprimées pour 100 g (ou 100 ml si `basis = 'ml'`).
 */

/** Nutriments principaux, stockés en colonnes. Ordre d'affichage. */
export const CORE_NUTRIENTS = [
  'energy_kcal',
  'protein_g',
  'carbs_g',
  'sugars_g',
  'fat_g',
  'sat_fat_g',
  'fiber_g',
  'salt_g',
  'alcohol_g',
] as const;
export type CoreNutrient = (typeof CORE_NUTRIENTS)[number];

/** Micronutriments disponibles (CIQUAL, Open Food Facts), stockés en jsonb `micros`. */
export const MICRONUTRIENTS = [
  'sodium_mg',
  'potassium_mg',
  'calcium_mg',
  'magnesium_mg',
  'phosphorus_mg',
  'iron_mg',
  'zinc_mg',
  'vitamin_c_mg',
  'vitamin_d_ug',
  'vitamin_b12_ug',
  'folate_ug',
  'water_g',
] as const;
export type Micronutrient = (typeof MICRONUTRIENTS)[number];

export type NutrientKey = CoreNutrient | Micronutrient;
export const NUTRIENT_KEYS: readonly NutrientKey[] = [...CORE_NUTRIENTS, ...MICRONUTRIENTS];

/** Valeurs nutritionnelles ; null = inconnu. */
export type NutrientValues = { [K in CoreNutrient]: number | null } & {
  micros: Partial<Record<Micronutrient, number>>;
};

export const NUTRIENT_UNITS: Record<NutrientKey, string> = {
  energy_kcal: 'kcal',
  protein_g: 'g',
  carbs_g: 'g',
  sugars_g: 'g',
  fat_g: 'g',
  sat_fat_g: 'g',
  fiber_g: 'g',
  salt_g: 'g',
  alcohol_g: 'g',
  sodium_mg: 'mg',
  potassium_mg: 'mg',
  calcium_mg: 'mg',
  magnesium_mg: 'mg',
  phosphorus_mg: 'mg',
  iron_mg: 'mg',
  zinc_mg: 'mg',
  vitamin_c_mg: 'mg',
  vitamin_d_ug: 'µg',
  vitamin_b12_ug: 'µg',
  folate_ug: 'µg',
  water_g: 'g',
};

export const NUTRIENT_LABELS: Record<NutrientKey, string> = {
  energy_kcal: 'Énergie',
  protein_g: 'Protéines',
  carbs_g: 'Glucides',
  sugars_g: 'dont sucres',
  fat_g: 'Lipides',
  sat_fat_g: 'dont acides gras saturés',
  fiber_g: 'Fibres',
  salt_g: 'Sel',
  alcohol_g: 'Alcool',
  sodium_mg: 'Sodium',
  potassium_mg: 'Potassium',
  calcium_mg: 'Calcium',
  magnesium_mg: 'Magnésium',
  phosphorus_mg: 'Phosphore',
  iron_mg: 'Fer',
  zinc_mg: 'Zinc',
  vitamin_c_mg: 'Vitamine C',
  vitamin_d_ug: 'Vitamine D',
  vitamin_b12_ug: 'Vitamine B12',
  folate_ug: 'Folates (B9)',
  water_g: 'Eau',
};

/** Fournisseurs de données alimentaires (table food_sources). */
export const FOOD_SOURCE_CODES = ['ciqual', 'off', 'user'] as const;
export type FoodSourceCode = (typeof FOOD_SOURCE_CODES)[number];

/** Base de référence des valeurs : 100 g ou 100 ml. */
export const FOOD_BASES = ['g', 'ml'] as const;
export type FoodBasis = (typeof FOOD_BASES)[number];

/** Unités de saisie d'une quantité. `portion` renvoie à une portion nommée (food_portions). */
export const QUANTITY_UNITS = ['g', 'ml', 'portion', 'serving'] as const;
export type QuantityUnit = (typeof QUANTITY_UNITS)[number];

/** Prises alimentaires (cahier § 7.7). `custom` : prise personnalisée, libellé libre. */
export const MEAL_SLOTS = [
  'breakfast',
  'snack',
  'lunch',
  'pre_workout',
  'post_workout',
  'dinner',
  'custom',
] as const;
export type MealSlot = (typeof MEAL_SLOTS)[number];

/** Ordre d'affichage dans la journée : la collation se prend l'après-midi, après le déjeuner. */
export const MEAL_SLOT_ORDER: readonly MealSlot[] = [
  'breakfast',
  'lunch',
  'snack',
  'pre_workout',
  'post_workout',
  'dinner',
  'custom',
];

/** Catégories de journées types (cahier § 7.7), personnalisables par leur nom. */
export const DAY_CATEGORIES = [
  'rest',
  'running',
  'strength',
  'tennis',
  'recovery',
  'custom',
] as const;
export type DayCategory = (typeof DAY_CATEGORIES)[number];

/** Niveaux de glucides du carb cycling (cahier § 8.3). */
export const CARB_LEVELS = ['low', 'moderate', 'high'] as const;
export type CarbLevel = (typeof CARB_LEVELS)[number];

/** Modèles : journée type complète ou repas favori réutilisable. */
export const TEMPLATE_KINDS = ['day', 'meal'] as const;
export type TemplateKind = (typeof TEMPLATE_KINDS)[number];

/** Origine d'un objectif : saisi à la main ou issu d'une proposition du moteur validée. */
export const TARGET_ORIGINS = ['manual', 'engine', 'coach'] as const;
export type TargetOrigin = (typeof TARGET_ORIGINS)[number];

/** Repères de densité énergétique (kcal par gramme, règlement UE 1169/2011, annexe XIV). */
export const KCAL_PER_G = {
  protein: 4,
  carbs: 4,
  fat: 9,
  fiber: 2,
  alcohol: 7,
} as const;

/** Une ligne alimentaire minimale, partagée par le journal, les recettes et les modèles. */
export interface FoodLike {
  id: string;
  name: string;
  brand: string | null;
  basis: FoodBasis;
  density_g_per_ml: number | null;
  energy_kcal: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  sugars_g: number | null;
  fat_g: number | null;
  sat_fat_g: number | null;
  fiber_g: number | null;
  salt_g: number | null;
  alcohol_g: number | null;
  micros: Partial<Record<Micronutrient, number>> | null;
}

export function emptyNutrients(): NutrientValues {
  return {
    energy_kcal: null,
    protein_g: null,
    carbs_g: null,
    sugars_g: null,
    fat_g: null,
    sat_fat_g: null,
    fiber_g: null,
    salt_g: null,
    alcohol_g: null,
    micros: {},
  };
}

/** Extrait les valeurs nutritionnelles (pour 100) d'une ligne d'aliment. */
export function nutrientsOf(
  food: Omit<FoodLike, 'id' | 'name' | 'brand' | 'basis' | 'density_g_per_ml'>,
): NutrientValues {
  const out = emptyNutrients();
  for (const k of CORE_NUTRIENTS) out[k] = toNum(food[k]);
  const micros = food.micros ?? {};
  for (const k of MICRONUTRIENTS) {
    const v = toNum(micros[k]);
    if (v !== null) out.micros[k] = v;
  }
  return out;
}

const toNum = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};
