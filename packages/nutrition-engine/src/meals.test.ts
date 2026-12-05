import { describe, expect, it } from 'vitest';
import { emptyNutrients } from '@tandem/domain';
import {
  DEFAULT_MEAL_SPLIT,
  dayTotals,
  mealScore,
  mealScoreDetail,
  mealSplitOf,
  mealTargets,
  progressAgainstTargets,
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
  it('émoticône : vert, jaune, orange, rouge selon l’écart', () => {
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
    expect(at(640, 28)).toBe('yellow'); // −24 % d'énergie, −47 % de protéines (compté pour moitié)
    expect(at(500, 52.5)).toBe('orange'); // −40 %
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
    expect(d).toMatchObject({ score: 'yellow', energyGap: -0.242 });
    expect(d?.proteinShortfall).toBeCloseTo(0.472, 2);
  });
});
