import { describe, expect, it } from 'vitest';
import {
  dayTypeInputSchema,
  foodEntryInputSchema,
  foodItemInputSchema,
  foodLineInputSchema,
  recipeIngredientInputSchema,
  templateInputSchema,
} from './nutrition';

const id = '3f1c2a4e-8b7d-4c6a-9e1f-2a3b4c5d6e7f';
const food = {
  source_code: 'user' as const,
  barcode: null,
  name: ' Granola maison ',
  brand: '',
  category: null,
  basis: 'g' as const,
  density_g_per_ml: null,
  energy_kcal: 450,
  protein_g: 10,
  carbs_g: 60,
  sugars_g: 20,
  fat_g: 18,
  sat_fat_g: 3,
  fiber_g: 7,
  salt_g: null,
  alcohol_g: null,
  micros: {},
};
const snapshot = {
  energy_kcal: 270,
  protein_g: 6,
  carbs_g: 36,
  sugars_g: null,
  fat_g: 10.8,
  sat_fat_g: null,
  fiber_g: null,
  salt_g: null,
  alcohol_g: null,
  micros: {},
};
const entry = {
  local_date: '2026-12-01',
  meal_slot: 'breakfast' as const,
  meal_label: null,
  consumed_time: null,
  food_item_id: id,
  recipe_id: null,
  plan_item_id: null,
  quantity: 60,
  unit: 'g' as const,
  portion_label: null,
  grams: 60,
  name: 'Granola maison',
  brand: null,
  source_code: 'user' as const,
  ...snapshot,
  algorithm_version: 'nutrition.portion@1.0.0',
};

describe('aliments', () => {
  it('nettoie les textes et garde null pour l’inconnu', () => {
    const v = foodItemInputSchema.parse(food);
    expect(v.name).toBe('Granola maison');
    expect(v.brand).toBeNull();
    expect(v.salt_g).toBeNull();
  });
  it('refuse des valeurs incohérentes', () => {
    expect(foodItemInputSchema.safeParse({ ...food, sugars_g: 70 }).success).toBe(false);
    expect(foodItemInputSchema.safeParse({ ...food, sat_fat_g: 19 }).success).toBe(false);
    expect(foodItemInputSchema.safeParse({ ...food, protein_g: 40, carbs_g: 60 }).success).toBe(false);
    expect(foodItemInputSchema.safeParse({ ...food, protein_g: 120 }).success).toBe(false);
  });
  it('exige un code-barres pour un produit scanné', () => {
    expect(foodItemInputSchema.safeParse({ ...food, source_code: 'off' }).success).toBe(false);
    expect(foodItemInputSchema.safeParse({ ...food, source_code: 'off', barcode: '3017620422003' }).success).toBe(true);
    expect(foodItemInputSchema.safeParse({ ...food, source_code: 'off', barcode: '30176' }).success).toBe(false);
  });
});

describe('journal', () => {
  it('accepte une saisie d’aliment', () => {
    expect(foodEntryInputSchema.safeParse(entry).success).toBe(true);
  });
  it('porte exactement un aliment ou une recette', () => {
    expect(foodEntryInputSchema.safeParse({ ...entry, food_item_id: null }).success).toBe(false);
    expect(foodEntryInputSchema.safeParse({ ...entry, recipe_id: id }).success).toBe(false);
  });
  it('réserve le libellé aux prises personnalisées', () => {
    expect(foodEntryInputSchema.safeParse({ ...entry, meal_label: 'Collation 16 h' }).success).toBe(false);
    expect(
      foodEntryInputSchema.safeParse({ ...entry, meal_slot: 'custom', meal_label: 'Collation 16 h' }).success,
    ).toBe(true);
  });
});

describe('recettes, types de journée et modèles', () => {
  it('pas de « part » pour un ingrédient', () => {
    const ing = { food_item_id: id, position: 1, quantity: 1, unit: 'serving' as const, portion_label: null, grams: 100 };
    expect(recipeIngredientInputSchema.safeParse(ing).success).toBe(false);
    expect(recipeIngredientInputSchema.safeParse({ ...ing, unit: 'g' }).success).toBe(true);
  });
  it('type de journée : bornes et version du moteur', () => {
    const t = {
      name: 'Sortie longue',
      category: 'running' as const,
      carb_level: 'high' as const,
      energy_kcal: 2900,
      protein_g: 140,
      carbs_g: 420,
      fat_g: 70,
      fiber_g: null,
      water_ml: null,
      origin: 'manual' as const,
      algorithm_version: null,
      rationale: null,
      is_default: false,
    };
    expect(dayTypeInputSchema.safeParse(t).success).toBe(true);
    expect(dayTypeInputSchema.safeParse({ ...t, energy_kcal: 500 }).success).toBe(false);
    expect(dayTypeInputSchema.safeParse({ ...t, origin: 'engine' }).success).toBe(false);
  });
  it('modèle de repas sans type de journée', () => {
    const m = { kind: 'meal' as const, name: 'Petit-déj', category: 'running' as const, day_type_id: null, meal_slot: 'breakfast' as const, notes: null, is_favorite: false };
    expect(templateInputSchema.safeParse(m).success).toBe(false);
    expect(templateInputSchema.safeParse({ ...m, category: null }).success).toBe(true);
  });
  it('ligne de modèle ou de plan', () => {
    const l = { meal_slot: 'dinner' as const, meal_label: null, food_item_id: null, recipe_id: id, position: 1, quantity: 1, unit: 'serving' as const, portion_label: null, grams: 225 };
    expect(foodLineInputSchema.safeParse(l).success).toBe(true);
    expect(foodLineInputSchema.safeParse({ ...l, recipe_id: null }).success).toBe(false);
  });
});
