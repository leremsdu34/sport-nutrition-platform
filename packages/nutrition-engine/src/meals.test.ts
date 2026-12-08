import { describe, expect, it } from 'vitest';
import { emptyNutrients } from '@tandem/domain';
import {
  DEFAULT_MEAL_SPLIT,
  dayTotals,
  mealScore,
  mealScoreDetail,
  mealMacrosKcal,
  mealMacrosToJson,
  mealSplitOf,
  mealTargets,
  progressAgainstTargets,
  remainingMealTargets,
  splitFromMacros,
  targetZones,
  type DayTargets,
} from './index';

const day: DayTargets = { energy_kcal: 2400, protein_g: 150, carbs_g: 280, fat_g: 75, fiber_g: 30 };

describe('objectifs par repas', () => {
  it('répartition : par défaut si absente, incomplète ou hors 100 %', () => {
    expect(mealSplitOf({})).toEqual(DEFAULT_MEAL_SPLIT);
    expect(mealSplitOf(null)).toEqual(DEFAULT_MEAL_SPLIT);
    expect(mealSplitOf({ breakfast: 50, lunch: 50, snack: 10, dinner: 10 })).toEqual(DEFAULT_MEAL_SPLIT);
    expect(mealSplitOf({ breakfast: 20, lunch: 40, snack: 0, dinner: 40 })).toEqual({
      breakfast: 20,
      lunch: 40,
      snack: 0,
      dinner: 40,
    });
  });
  it('objectif du repas = objectif du jour × part ; pas d’objectif hors répartition', () => {
    expect(mealTargets(day, DEFAULT_MEAL_SPLIT, 'lunch')).toEqual({
      energy_kcal: 840,
      protein_g: 52.5,
      carbs_g: 98,
      fat_g: 26.3,
      fiber_g: 10.5,
    });
    expect(mealTargets(day, DEFAULT_MEAL_SPLIT, 'pre_workout')).toBeNull();
    expect(mealTargets(null, DEFAULT_MEAL_SPLIT, 'lunch')).toBeNull();
  });
  it('émoticône : vert, jaune, orange, rouge selon le dépassement et les protéines', () => {
    const t = mealTargets(day, DEFAULT_MEAL_SPLIT, 'lunch'); // 840 kcal, 52,5 g de protéines
    const at = (kcal: number, protein: number) => {
      const totals = dayTotals([
        { ...emptyNutrients(), energy_kcal: kcal, protein_g: protein, local_date: '2026-12-05', meal_slot: 'lunch' },
      ] as never);
      return mealScore(progressAgainstTargets(totals, t), true);
    };
    expect(at(840, 52.5)).toBe('green');
    expect(at(760, 80)).toBe('green'); // −10 %, plus de protéines : pas un écart
    expect(at(980, 52.5)).toBe('yellow'); // +17 %
    expect(at(640, 28)).toBe('yellow'); // −24 % d'énergie (non compté), −47 % de protéines (compté pour moitié)
    expect(at(500, 52.5)).toBe('green'); // −40 % d'énergie : sous l'objectif, pas pénalisé
    expect(at(200, 52.5)).toBe('green'); // repas léger mais protéines atteintes
    expect(at(1200, 52.5)).toBe('orange'); // +43 %
    expect(at(1300, 52.5)).toBe('red'); // +55 %
    expect(at(840, 0)).toBe('orange'); // aucune protéine : 100 % × 0,5
    expect(mealScore([], false)).toBeNull();
  });
  it('détail de l’émoticône : écarts d’énergie et de protéines', () => {
    const t = mealTargets({ ...day, energy_kcal: 2100, protein_g: 151.4 }, DEFAULT_MEAL_SPLIT, 'lunch');
    const totals = dayTotals([
      { ...emptyNutrients(), energy_kcal: 557, protein_g: 28, local_date: '2026-12-05', meal_slot: 'lunch' },
    ] as never);
    const d = mealScoreDetail(progressAgainstTargets(totals, t), true);
    expect(d).toMatchObject({ score: 'yellow', energyGap: -0.242 }); // jaune par les protéines seules
    expect(d?.proteinShortfall).toBeCloseTo(0.472, 2);
  });
});

describe('cible des repas restants', () => {
  const eaten = { energy_kcal: 1200, protein_g: 60, carbs_g: 150, fat_g: 40, fiber_g: 10 };
  it('reste du jour au prorata des repas restants (goûter 10, dîner 30)', () => {
    const r = remainingMealTargets(day, eaten, DEFAULT_MEAL_SPLIT, ['snack', 'dinner'], 'dinner');
    expect(r).toEqual({ energy_kcal: 900, protein_g: 67.5, carbs_g: 97.5, fat_g: 26.3, fiber_g: 15 });
    const s = remainingMealTargets(day, eaten, DEFAULT_MEAL_SPLIT, ['snack', 'dinner'], 'snack');
    expect(s?.energy_kcal).toBe(300);
  });
  it('jamais sous zéro ; null hors répartition ou sans objectif', () => {
    const over = { ...eaten, energy_kcal: 2600 };
    expect(remainingMealTargets(day, over, DEFAULT_MEAL_SPLIT, ['dinner'], 'dinner')?.energy_kcal).toBe(0);
    expect(remainingMealTargets(day, eaten, DEFAULT_MEAL_SPLIT, ['dinner'], 'lunch')).toBeNull();
    expect(remainingMealTargets(null, eaten, DEFAULT_MEAL_SPLIT, ['dinner'], 'dinner')).toBeNull();
    expect(remainingMealTargets(day, eaten, DEFAULT_MEAL_SPLIT, ['pre_workout'], 'pre_workout')).toBeNull();
  });
});

describe('zones des objectifs du jour', () => {
  it('bornes par macro et position de la journée', () => {
    const totals = { ...dayTotals([]), count: 1, energy_kcal: 2000, protein_g: 200, carbs_g: 280, fat_g: 90, fiber_g: 25 };
    const zones = targetZones(progressAgainstTargets(totals, day));
    const by = Object.fromEntries(zones.map((z) => [z.key, z]));
    expect(by.energy_kcal).toMatchObject({ low: 2160, high: 2640, status: 'below' });
    expect(by.protein_g).toMatchObject({ low: 135, high: 195, status: 'above' });
    expect(by.carbs_g).toMatchObject({ low: 252, high: 308, status: 'in' });
    expect(by.fat_g).toMatchObject({ low: 63.8, high: 86.3, status: 'above' });
    expect(by.fiber_g).toMatchObject({ low: 30, high: null, status: 'below' });
  });

  it('objectif absent : pas de zone', () => {
    const zones = targetZones(progressAgainstTargets(dayTotals([]), { ...day, fiber_g: null }));
    expect(zones.map((z) => z.key)).not.toContain('fiber_g');
    expect(zones.find((z) => z.key === 'energy_kcal')?.status).toBe('below');
  });
});

describe('objectifs fixés en grammes par repas', () => {
  // Exemple de Remi : jour HIGH à 2 000 kcal.
  const macros = {
    breakfast: { p: 35, c: 35, f: 12 },
    lunch: { p: 40, c: 55, f: 18 },
    snack: { p: 30, c: 40, f: 15 },
    dinner: { p: 45, c: 60, f: 26 },
  };
  const high = { energy_kcal: 2000, protein_g: 150, carbs_g: 190, fat_g: 71, fiber_g: 30 };

  it('lus en base avec la répartition, repas incomplets ignorés', () => {
    const split = mealSplitOf({
      breakfast: 25, lunch: 35, snack: 10, dinner: 30,
      macros: { ...mealMacrosToJson(macros), snack: [30], dinner: [45, 60, 26, 700] },
    });
    expect(split.macros?.lunch).toEqual({ p: 40, c: 55, f: 18, k: null });
    expect(split.macros?.snack).toBeUndefined();
    expect(split.macros?.dinner).toEqual({ p: 45, c: 60, f: 26, k: 700 });
    expect(mealSplitOf({ macros: { lunch: [40, 55, 18] } }).macros?.lunch?.p).toBe(40);
    expect(mealMacrosToJson({ lunch: { p: 40, c: 55, f: 18, k: 600 } })).toEqual({ lunch: [40, 55, 18, 600] });
  });

  it('priment sur la part en %, énergie déduite des grammes', () => {
    const split = { ...DEFAULT_MEAL_SPLIT, macros };
    expect(mealTargets(high, split, 'lunch')).toEqual({
      energy_kcal: mealMacrosKcal(macros.lunch),
      protein_g: 40,
      carbs_g: 55,
      fat_g: 18,
      fiber_g: 10.5,
    });
    expect(mealMacrosKcal(macros.lunch)).toBe(542);
    // kcal saisies : elles priment sur le calcul.
    expect(mealTargets(high, { ...split, macros: { lunch: { ...macros.lunch, k: 600 } } }, 'lunch')?.energy_kcal).toBe(600);
    const eaten = { energy_kcal: 1500, protein_g: 100, carbs_g: 150, fat_g: 50, fiber_g: 10 };
    expect(remainingMealTargets(high, eaten, split, ['dinner'], 'dinner')?.protein_g).toBe(45);
  });

  it('répartition en % déduite quand les 4 repas sont fixés', () => {
    const pct = splitFromMacros(macros);
    expect(pct).not.toBeNull();
    expect(Object.values(pct ?? {}).reduce((a, v) => a + v, 0)).toBe(100);
    expect(splitFromMacros({ lunch: macros.lunch })).toBeNull();
  });
});
