import { describe, expect, it } from 'vitest';
import { emptyNutrients } from '@tandem/domain';
import {
  DEFAULT_MEAL_SPLIT,
  dayTotals,
  mealScore,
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
    const t = mealTargets(day, DEFAULT_MEAL_SPLIT, 'lunch');
    const at = (kcal: number, protein: number) => {
      const totals = dayTotals([
        { ...emptyNutrients(), energy_kcal: kcal, protein_g: protein, local_date: '2026-12-05', meal_slot: 'lunch' },
      ] as never);
      return mealScore(progressAgainstTargets(totals, t), true);
    };
    expect(at(840, 52.5)).toBe('green');
    expect(at(840, 80)).toBe('green'); // plus de protéines : pas un écart
    expect(at(980, 52.5)).toBe('yellow');
    expect(at(600, 52.5)).toBe('orange');
    expect(at(1300, 52.5)).toBe('red');
    expect(at(840, 20)).toBe('red');
    expect(mealScore([], false)).toBeNull();
  });
});
