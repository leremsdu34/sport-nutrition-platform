import { describe, expect, it } from 'vitest';
import { energyShares, fillMissingNutrients, mealsOf, nutrientBreakdown } from './index';

const line = (name: string, v: Partial<Record<string, number | null>>, slot = 'lunch', label: string | null = null) => ({
  name,
  meal_slot: slot as 'lunch',
  meal_label: label,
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
  ...v,
});

describe('bilan des aliments par macro', () => {
  const entries = [
    line('Riz', { energy_kcal: 260, protein_g: 5, carbs_g: 56, fat_g: 0.6, fiber_g: null }),
    line('Poulet', { energy_kcal: 220, protein_g: 40, carbs_g: 0, fat_g: 6, fiber_g: 0 }),
    line('Whey', { energy_kcal: 120, protein_g: '24' as unknown as number, carbs_g: 2, fat_g: 1.5, fiber_g: 0 }, 'snack'),
  ];

  it('classe les aliments du plus gros apport au plus petit, avec leur part', () => {
    const p = nutrientBreakdown(entries).find((b) => b.key === 'protein_g');
    expect(p?.total).toBe(69);
    expect(p?.items.map((i) => i.entry.name)).toEqual(['Poulet', 'Whey', 'Riz']);
    expect(p?.items[0]?.share).toBeCloseTo(40 / 69);
  });

  it('un apport nul est retiré de la liste, une valeur inconnue mise à part', () => {
    const c = nutrientBreakdown(entries).find((b) => b.key === 'carbs_g');
    expect(c?.items.map((i) => i.entry.name)).toEqual(['Riz', 'Whey']);
    const f = nutrientBreakdown(entries).find((b) => b.key === 'fiber_g');
    expect(f?.total).toBe(0);
    expect(f?.items).toEqual([]);
    expect(f?.missing.map((m) => m.name)).toEqual(['Riz']);
  });

  it('aucune valeur connue : total null', () => {
    const b = nutrientBreakdown([line('X', {})], ['protein_g']);
    expect(b[0]?.total).toBeNull();
    expect(b[0]?.missing).toHaveLength(1);
  });

  it('parts de l’énergie des macros', () => {
    const s = energyShares({ protein_g: 25, carbs_g: 50, fat_g: 0 });
    expect(s?.protein_g).toBeCloseTo(1 / 3);
    expect(energyShares({ protein_g: null, carbs_g: null, fat_g: null })).toBeNull();
  });

  it('repas présents, prises personnalisées séparées par libellé', () => {
    const m = mealsOf([...entries, line('Barre', {}, 'custom', 'Goûter')]);
    expect([...m.keys()]).toEqual(['lunch', 'snack', 'custom:goûter']);
    expect(m.get('custom:goûter')).toEqual({ slot: 'custom', label: 'Goûter' });
  });
});

describe('compléter une saisie depuis l’aliment', () => {
  const food = { energy_kcal: 350, protein_g: 12, carbs_g: 70, sugars_g: null, fat_g: 2, sat_fat_g: null, fiber_g: 6, salt_g: null, alcohol_g: null, micros: {} };

  it('ne recalcule que les valeurs inconnues de la saisie', () => {
    const e = { ...line('Pâtes', { energy_kcal: 175, protein_g: 6, carbs_g: 35, fat_g: 1 }), grams: 50 };
    const n = fillMissingNutrients(e, food);
    expect(n?.fiber_g).toBe(3);
    expect(n?.energy_kcal).toBe(175);
    expect(n?.sugars_g).toBeNull();
  });

  it('rien à compléter : null', () => {
    const e = { ...line('Pâtes', { energy_kcal: 175, protein_g: 6, carbs_g: 35, fat_g: 1, fiber_g: 3 }), grams: 50 };
    expect(fillMissingNutrients(e, food)).toBeNull();
    expect(fillMissingNutrients({ ...e, fiber_g: null, grams: 0 }, food)).toBeNull();
  });
});
