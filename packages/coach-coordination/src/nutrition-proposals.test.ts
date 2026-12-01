import type { FoodLike } from '@tandem/domain';
import { computeRecipe } from '@tandem/nutrition-engine';
import { describe, expect, it } from 'vitest';
import { checkFoodSafety, fold, type FoodSafetyProfile } from './food-safety';
import {
  validateDayTemplateProposal,
  validateMealProposal,
  validateMemoryProposal,
  validateTargetChange,
  type ProposalContext,
} from './nutrition-proposals';

const food = (
  id: string,
  name: string,
  kcal: number,
  p: number,
  c: number,
  f: number,
  fib = 0,
): FoodLike => ({
  id,
  name,
  brand: null,
  basis: 'g',
  density_g_per_ml: null,
  energy_kcal: kcal,
  protein_g: p,
  carbs_g: c,
  sugars_g: 0,
  fat_g: f,
  sat_fat_g: 0,
  fiber_g: fib,
  salt_g: 0,
  alcohol_g: 0,
  micros: null,
});

const ID = {
  poulet: '11111111-1111-4111-8111-111111111111',
  riz: '22222222-2222-4222-8222-222222222222',
  saumon: '33333333-3333-4333-8333-333333333333',
  yaourt: '44444444-4444-4444-8444-444444444444',
  inconnu: '55555555-5555-4555-8555-555555555555',
  recette: '66666666-6666-4666-8666-666666666666',
  dayType: '77777777-7777-4777-8777-777777777777',
  repos: '88888888-8888-4888-8888-888888888888',
};

const none: FoodSafetyProfile = { allergies: [], excludedFoods: [], diet: null };
const curry = computeRecipe({
  ingredients: [
    { food: food('x', 'Pois chiches', 140, 8, 20, 2), grams: 200 },
    { food: food('y', 'Lait de coco', 200, 2, 3, 20), grams: 100 },
  ],
  servings: 2,
}).value;

const ctx = (safety: FoodSafetyProfile = none): ProposalContext => ({
  today: '2026-12-01',
  foods: new Map([
    [ID.poulet, { food: food(ID.poulet, 'Poulet, filet, cuit', 150, 30, 0, 3), source: 'ciqual' }],
    [ID.riz, { food: food(ID.riz, 'Riz basmati, cuit', 130, 3, 28, 0.5, 1), source: 'ciqual' }],
    [
      ID.saumon,
      { food: food(ID.saumon, 'Saumon, cuit au four', 200, 25, 0, 11), source: 'ciqual' },
    ],
    [
      ID.yaourt,
      { food: { ...food(ID.yaourt, 'Yaourt nature', 60, 4, 5, 3), fiber_g: null }, source: 'off' },
    ],
  ]),
  recipes: new Map([
    [
      ID.recette,
      {
        id: ID.recette,
        name: 'Curry de pois chiches',
        nutrition: curry,
        ingredientNames: ['Pois chiches', 'Lait de coco'],
      },
    ],
  ]),
  safety,
  dayTypes: [
    {
      id: ID.dayType,
      name: 'Musculation',
      category: 'strength',
      updated_at: '2026-11-30T10:00:00Z',
      energy_kcal: 2400,
      protein_g: 140,
      carbs_g: 280,
      fat_g: 80,
      fiber_g: 30,
    },
    {
      id: ID.repos,
      name: 'Repos',
      category: 'rest',
      updated_at: '2026-11-30T10:00:00Z',
      energy_kcal: 2000,
      protein_g: 130,
      carbs_g: 210,
      fat_g: 72,
      fiber_g: 30,
    },
  ],
  dayTargets: { energy_kcal: 2400, protein_g: 140, carbs_g: 280, fat_g: 80, fiber_g: 30 },
});

const meal = (
  items: { food_item_id: string | null; recipe_id: string | null; grams: number }[],
  date = '2026-12-02',
) => ({
  title: 'Déjeuner',
  rationale: 'Pour ta séance.',
  date,
  meal_slot: 'lunch' as const,
  meal_label: null,
  items,
});
const line = (id: string, grams: number) => ({ food_item_id: id, recipe_id: null, grams });

describe('garde-fou allergies et régime', () => {
  it('replie accents et casse', () => expect(fold('Crème brûlée')).toBe('creme brulee'));
  it('repère un allergène par mot entier', () => {
    const p: FoodSafetyProfile = {
      allergies: [{ allergen: 'fish', label: 'Poisson' }],
      excludedFoods: [],
      diet: null,
    };
    expect(checkFoodSafety({ name: 'Saumon, cuit au four' }, p)).toHaveLength(1);
    expect(checkFoodSafety({ name: 'Barre de céréales' }, p)).toHaveLength(0);
  });
  it('vérifie les ingrédients d’une recette', () => {
    const p: FoodSafetyProfile = { allergies: [], excludedFoods: [], diet: 'vegan' };
    const issues = checkFoodSafety(
      { name: 'Curry', ingredientNames: ['Pois chiches', 'Crème fraîche'] },
      p,
    );
    expect(issues.map((i) => i.kind)).toEqual(['diet']);
  });
  it('exclusions en texte libre', () => {
    const p: FoodSafetyProfile = { allergies: [], excludedFoods: ['coriandre'], diet: null };
    expect(checkFoodSafety({ name: 'Coriandre fraîche' }, p)[0]?.kind).toBe('exclusion');
  });
  it('allergène « autre » : libellé déclaré', () => {
    const p: FoodSafetyProfile = {
      allergies: [{ allergen: 'other', label: 'Kiwi' }],
      excludedFoods: [],
      diet: null,
    };
    expect(checkFoodSafety({ name: 'Kiwi jaune' }, p)).toHaveLength(1);
  });
});

describe('validateMealProposal', () => {
  it('recalcule les totaux avec le moteur', () => {
    const r = validateMealProposal(meal([line(ID.poulet, 150), line(ID.riz, 200)]), ctx());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.computed.totals).toMatchObject({
      energy_kcal: 485,
      protein_g: 51,
      carbs_g: 56,
      fat_g: 5.5,
      fiber_g: 2,
    });
    expect(r.computed.lines?.map((l) => l.source)).toEqual(['ciqual', 'ciqual']);
    expect(r.validationLevel).toBe('confirm');
    expect(r.algorithms).toContain('nutrition.portion@1.0.0');
  });
  it('accepte une recette et signale les valeurs manquantes', () => {
    const r = validateMealProposal(
      meal([{ food_item_id: null, recipe_id: ID.recette, grams: 150 }, line(ID.yaourt, 125)]),
      ctx(),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.computed.totals?.incomplete).toEqual(['fiber_g']);
    expect(r.computed.warnings[0]).toMatch(/minimums/);
  });
  it('refuse un aliment inventé', () => {
    const r = validateMealProposal(meal([line(ID.inconnu, 100)]), ctx());
    expect(r).toMatchObject({ ok: false });
    if (!r.ok) expect(r.errors[0]).toMatch(/search_foods/);
  });
  it('refuse un allergène déclaré', () => {
    const r = validateMealProposal(
      meal([line(ID.saumon, 150)]),
      ctx({ allergies: [{ allergen: 'fish', label: 'Poisson' }], excludedFoods: [], diet: null }),
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]).toMatch(/poisson/);
  });
  it('refuse un repas hors de la fenêtre', () => {
    expect(validateMealProposal(meal([line(ID.riz, 100)], '2026-11-20'), ctx()).ok).toBe(false);
    expect(validateMealProposal(meal([line(ID.riz, 100)], '2026-12-30'), ctx()).ok).toBe(false);
    expect(validateMealProposal(meal([line(ID.riz, 100)], '2026-11-30'), ctx()).ok).toBe(true);
  });
});

describe('validateDayTemplateProposal', () => {
  const tpl = (grams: number) => ({
    title: 'Journée musculation',
    rationale: 'Plus de protéines.',
    name: 'Musculation (coach)',
    category: 'strength' as const,
    notes: null,
    meals: [
      {
        meal_slot: 'lunch' as const,
        meal_label: null,
        items: [line(ID.poulet, grams), line(ID.riz, grams)],
      },
      {
        meal_slot: 'dinner' as const,
        meal_label: null,
        items: [line(ID.poulet, grams), line(ID.riz, grams)],
      },
    ],
  });
  it('totaux par repas et pour la journée', () => {
    const r = validateDayTemplateProposal(tpl(300), ctx());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.computed.meals).toHaveLength(2);
    expect(r.computed.totals?.energy_kcal).toBe(1680);
  });
  it('refuse une journée sous le plancher d’énergie', () => {
    const r = validateDayTemplateProposal(tpl(100), ctx());
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]).toMatch(/1200 kcal/);
  });
});

describe('validateTargetChange', () => {
  const change = (
    over: Partial<
      Record<'energy_kcal' | 'protein_g' | 'carbs_g' | 'fat_g' | 'fiber_g', number | null>
    >,
    id = ID.dayType,
  ) => ({
    title: 'Ajuster',
    rationale: 'Bilan de la semaine.',
    day_type_id: id,
    energy_kcal: null,
    protein_g: null,
    carbs_g: null,
    fat_g: null,
    fiber_g: null,
    ...over,
  });
  it('change un champ, demande une confirmation explicite', () => {
    const r = validateTargetChange(change({ fiber_g: 35 }), ctx());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.payload.targets).toEqual({ fiber_g: 35 });
    expect(r.payload.base_updated_at).toBe('2026-11-30T10:00:00Z');
    expect(r.validationLevel).toBe('confirm_explicit');
    expect(r.computed.before?.fiber_g).toBe(30);
  });
  it('refuse des macros incohérentes avec l’énergie', () => {
    expect(validateTargetChange(change({ protein_g: 200 }), ctx()).ok).toBe(false);
    expect(validateTargetChange(change({ protein_g: 160, carbs_g: 260 }), ctx()).ok).toBe(true);
  });
  it('limite les baisses', () => {
    expect(validateTargetChange(change({ energy_kcal: 2000, carbs_g: 180 }), ctx()).ok).toBe(false);
    expect(
      validateTargetChange(change({ energy_kcal: 1900, carbs_g: 185 }, ID.repos), ctx()).ok,
    ).toBe(false);
    expect(validateTargetChange(change({ energy_kcal: 2200, carbs_g: 230 }), ctx()).ok).toBe(true);
  });
  it('refuse un type de journée inconnu ou un changement vide', () => {
    expect(validateTargetChange(change({ fiber_g: 35 }, ID.inconnu), ctx()).ok).toBe(false);
    expect(validateTargetChange(change({ fiber_g: 30 }), ctx()).ok).toBe(false);
  });
});

describe('validateMemoryProposal', () => {
  it('accepte une préférence', () => {
    const r = validateMemoryProposal(
      { category: 'preferences', content: 'Aime les déjeuners rapides.', replaces_id: null },
      new Set(),
    );
    expect(r.ok).toBe(true);
  });
  it('refuse une information médicale ou un élément inconnu', () => {
    expect(
      validateMemoryProposal(
        {
          category: 'constraints',
          content: 'Prend un traitement pour la thyroïde.',
          replaces_id: null,
        },
        new Set(),
      ).ok,
    ).toBe(false);
    expect(
      validateMemoryProposal(
        { category: 'habits', content: 'Dîne tard.', replaces_id: ID.inconnu },
        new Set(),
      ).ok,
    ).toBe(false);
  });
});
