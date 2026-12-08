import {
  CARB_LEVELS,
  DAY_CATEGORIES,
  FOOD_BASES,
  MEAL_SLOTS,
  MICRONUTRIENTS,
  QUANTITY_UNITS,
  TEMPLATE_KINDS,
} from '@tandem/domain';
import { z } from 'zod';

/**
 * Schémas de saisie nutrition. Les bornes reprennent les CHECK de la migration
 * 20261201090000_nutrition.sql ; null = valeur inconnue, jamais 0 implicite.
 */
const per100 = (max: number) => z.number().min(0).max(max).nullable();
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((s) => (s === '' ? null : s))
    .nullable();
const isoDate = z.iso.date();
const uuid = z.uuid();

/** Code-barres EAN-8, UPC-A, EAN-13 ou GTIN-14 (chiffres uniquement). */
export const barcodeSchema = z.string().trim().regex(/^\d{8,14}$/, 'Code-barres invalide');

export const microsSchema = z.partialRecord(z.enum(MICRONUTRIENTS), z.number().min(0).max(100_000));

/** Aliment personnel ou produit scanné vérifié (valeurs pour 100 g ou 100 ml). */
export const foodItemInputSchema = z
  .object({
    source_code: z.enum(['user', 'off']),
    barcode: barcodeSchema.nullable(),
    name: z.string().trim().min(1, 'Donne un nom').max(200),
    brand: optionalText(80),
    category: optionalText(120),
    basis: z.enum(FOOD_BASES),
    density_g_per_ml: z.number().min(0.2).max(3).nullable(),
    energy_kcal: per100(950),
    protein_g: per100(100),
    carbs_g: per100(100),
    sugars_g: per100(100),
    fat_g: per100(100),
    sat_fat_g: per100(100),
    fiber_g: per100(100),
    salt_g: per100(100),
    alcohol_g: per100(100),
    micros: microsSchema,
  })
  .refine((v) => v.source_code !== 'off' || v.barcode !== null, {
    message: 'Un produit scanné a un code-barres',
    path: ['barcode'],
  })
  .refine((v) => v.sugars_g === null || v.carbs_g === null || v.sugars_g <= v.carbs_g + 0.05, {
    message: 'Les sucres font partie des glucides',
    path: ['sugars_g'],
  })
  .refine((v) => v.sat_fat_g === null || v.fat_g === null || v.sat_fat_g <= v.fat_g + 0.05, {
    message: 'Les acides gras saturés font partie des lipides',
    path: ['sat_fat_g'],
  })
  .refine(
    (v) =>
      (v.protein_g ?? 0) + (v.carbs_g ?? 0) + (v.fat_g ?? 0) + (v.fiber_g ?? 0) + (v.alcohol_g ?? 0) <= 100.5,
    { message: 'Plus de 100 g de nutriments pour 100 g', path: ['carbs_g'] },
  );
export type FoodItemInput = z.infer<typeof foodItemInputSchema>;

export const foodPortionInputSchema = z.object({
  food_item_id: uuid,
  label: z.string().trim().min(1).max(40),
  grams: z.number().min(0.1).max(5000),
});
export type FoodPortionInput = z.infer<typeof foodPortionInputSchema>;

/** Quantité d'une ligne (journal, recette, modèle, plan) ; `grams` est résolu par le moteur. */
const lineQuantity = {
  quantity: z.number().positive('Quantité positive').max(20_000),
  unit: z.enum(QUANTITY_UNITS),
  portion_label: optionalText(40),
  grams: z.number().min(0.1, 'Quantité trop faible').max(20_000),
};

const mealFields = {
  meal_slot: z.enum(MEAL_SLOTS),
  meal_label: optionalText(40),
};
const labelOnlyForCustom = <T extends { meal_slot: string; meal_label: string | null }>(v: T) =>
  v.meal_label === null || v.meal_slot === 'custom';
const exactlyOneRef = <T extends { food_item_id: string | null; recipe_id: string | null }>(v: T) =>
  (v.food_item_id === null) !== (v.recipe_id === null);

export const recipeInputSchema = z.object({
  name: z.string().trim().min(1, 'Donne un nom').max(80),
  servings: z.number().min(0.5).max(100),
  cooked_weight_g: z.number().min(1).max(50_000).nullable(),
  notes: optionalText(2000),
  is_favorite: z.boolean(),
});
export type RecipeInput = z.infer<typeof recipeInputSchema>;

export const recipeIngredientInputSchema = z
  .object({ food_item_id: uuid, position: z.number().int().min(1).max(200), ...lineQuantity })
  .refine((v) => v.unit !== 'serving', { message: 'Unité non disponible pour un ingrédient', path: ['unit'] });
export type RecipeIngredientInput = z.infer<typeof recipeIngredientInputSchema>;

/** Saisie du journal : l'instantané nutritionnel est calculé par le moteur (entrySnapshot). */
const nutrientSnapshot = {
  energy_kcal: z.number().min(0).max(20_000).nullable(),
  protein_g: z.number().min(0).max(2000).nullable(),
  carbs_g: z.number().min(0).max(2000).nullable(),
  sugars_g: z.number().min(0).max(2000).nullable(),
  fat_g: z.number().min(0).max(2000).nullable(),
  sat_fat_g: z.number().min(0).max(2000).nullable(),
  fiber_g: z.number().min(0).max(2000).nullable(),
  salt_g: z.number().min(0).max(2000).nullable(),
  alcohol_g: z.number().min(0).max(2000).nullable(),
  micros: microsSchema,
};

export const foodEntryInputSchema = z
  .object({
    local_date: isoDate,
    ...mealFields,
    consumed_time: z
      .string()
      .regex(/^\d{2}:\d{2}(:\d{2})?$/)
      .nullable(),
    food_item_id: uuid.nullable(),
    recipe_id: uuid.nullable(),
    plan_item_id: uuid.nullable(),
    ...lineQuantity,
    name: z.string().trim().min(1).max(200),
    brand: optionalText(80),
    source_code: z.enum(['ciqual', 'off', 'user']).nullable(),
    ...nutrientSnapshot,
    algorithm_version: z.string().max(64).nullable(),
  })
  .refine(exactlyOneRef, { message: 'Choisis un aliment ou une recette', path: ['food_item_id'] })
  .refine(labelOnlyForCustom, { message: 'Libellé réservé à une prise personnalisée', path: ['meal_label'] });
export type FoodEntryInput = z.infer<typeof foodEntryInputSchema>;

/** Modification d'une saisie : quantité, repas, date et instantané recalculé. */
export const foodEntryUpdateSchema = z
  .object({
    local_date: isoDate,
    ...mealFields,
    ...lineQuantity,
    ...nutrientSnapshot,
    algorithm_version: z.string().max(64).nullable(),
  })
  .refine(labelOnlyForCustom, { message: 'Libellé réservé à une prise personnalisée', path: ['meal_label'] });
export type FoodEntryUpdate = z.infer<typeof foodEntryUpdateSchema>;

export const hydrationInputSchema = z.object({
  local_date: isoDate,
  volume_ml: z.number().int().min(10).max(5000),
});
export type HydrationInput = z.infer<typeof hydrationInputSchema>;

/** Type de journée : objectifs fixés par l'utilisateur ou validés depuis une proposition du moteur. */
/** Objectifs fixés d'un repas : [protéines g, glucides g, lipides g] ou avec les kcal en 4e. */
const grams = (max: number) => z.number().min(0).max(max);
const mealMacrosSchema = z.union([
  z.tuple([grams(300), grams(600), grams(200)]),
  z.tuple([grams(300), grams(600), grams(200), z.number().int().min(1).max(5000)]),
]);

export const dayTypeInputSchema = z
  .object({
    name: z.string().trim().min(1, 'Donne un nom').max(40),
    category: z.enum(DAY_CATEGORIES),
    carb_level: z.enum(CARB_LEVELS).nullable(),
    energy_kcal: z.number().int().min(800, 'Au moins 800 kcal').max(8000).nullable(),
    protein_g: z.number().min(0).max(500).nullable(),
    carbs_g: z.number().min(0).max(1500).nullable(),
    fat_g: z.number().min(0).max(400).nullable(),
    fiber_g: z.number().min(0).max(150).nullable(),
    water_ml: z.number().int().min(0).max(10_000).nullable(),
    origin: z.enum(['manual', 'engine']),
    algorithm_version: z.string().max(64).nullable(),
    rationale: optionalText(2000),
    is_default: z.boolean(),
    /** Part de l'énergie du jour par repas, en % (objectifs par repas). Absente : répartition par défaut. */
    meal_split: z
      .object({
        breakfast: z.number().int().min(0).max(100),
        lunch: z.number().int().min(0).max(100),
        snack: z.number().int().min(0).max(100),
        dinner: z.number().int().min(0).max(100),
        /** Objectifs fixés par repas (grammes, kcal facultatives), facultatifs. */
        macros: z
          .object({
            breakfast: mealMacrosSchema.optional(),
            lunch: mealMacrosSchema.optional(),
            snack: mealMacrosSchema.optional(),
            dinner: mealMacrosSchema.optional(),
          })
          .optional(),
      })
      .refine((m) => m.breakfast + m.lunch + m.snack + m.dinner === 100, {
        message: 'La répartition entre les repas doit faire 100 %',
      })
      .optional(),
  })
  .refine((v) => v.origin === 'manual' || v.algorithm_version !== null, {
    message: 'Une proposition du moteur porte sa version',
    path: ['algorithm_version'],
  });
export type DayTypeInput = z.infer<typeof dayTypeInputSchema>;

export const templateInputSchema = z
  .object({
    kind: z.enum(TEMPLATE_KINDS),
    name: z.string().trim().min(1, 'Donne un nom').max(60),
    category: z.enum(DAY_CATEGORIES).nullable(),
    day_type_id: uuid.nullable(),
    meal_slot: z.enum(MEAL_SLOTS).nullable(),
    notes: optionalText(1000),
    is_favorite: z.boolean(),
  })
  .refine((v) => v.kind === 'day' || (v.category === null && v.day_type_id === null), {
    message: 'Catégorie et type de journée réservés à une journée type',
    path: ['category'],
  });
export type TemplateInput = z.infer<typeof templateInputSchema>;

/** Ligne de modèle ou de plan (aliment ou recette). */
export const foodLineInputSchema = z
  .object({
    ...mealFields,
    food_item_id: uuid.nullable(),
    recipe_id: uuid.nullable(),
    position: z.number().int().min(1).max(200),
    ...lineQuantity,
  })
  .refine(exactlyOneRef, { message: 'Choisis un aliment ou une recette', path: ['food_item_id'] })
  .refine(labelOnlyForCustom, { message: 'Libellé réservé à une prise personnalisée', path: ['meal_label'] });
export type FoodLineInput = z.infer<typeof foodLineInputSchema>;

export const applyTemplateInputSchema = z.object({
  template_id: uuid,
  dates: z.array(isoDate).min(1, 'Choisis au moins une date').max(62),
  replace: z.boolean(),
  slot: z.enum(MEAL_SLOTS).nullable(),
});
export type ApplyTemplateInput = z.infer<typeof applyTemplateInputSchema>;

export const searchQuerySchema = z.string().trim().min(2, 'Au moins 2 caractères').max(80);
