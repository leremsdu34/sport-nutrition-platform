import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  CARB_LEVELS,
  DAY_CATEGORIES,
  FOOD_BASES,
  FOOD_SOURCE_CODES,
  MEAL_SLOTS,
  QUANTITY_UNITS,
  TARGET_ORIGINS,
  TEMPLATE_KINDS,
  nutrientsOf,
} from './nutrition';

const sql = readFileSync(
  fileURLToPath(
    new URL('../../../supabase/migrations/20261201090000_nutrition.sql', import.meta.url),
  ),
  'utf8',
);
const quoted = (s: string) => [...s.matchAll(/'([^']+)'/g)].map((x) => x[1] as string);
function checkValues(column: string): string[] {
  const m = new RegExp(`check \\(${column} in \\(([^)]*)`, 'i').exec(sql);
  if (!m?.[1]) throw new Error(`check de ${column} introuvable`);
  return quoted(m[1]);
}

describe('listes contrôlées ↔ migration 0005', () => {
  it('prises alimentaires', () => expect(checkValues('meal_slot')).toEqual([...MEAL_SLOTS]));
  it('catégories de journée', () => expect(checkValues('category')).toEqual([...DAY_CATEGORIES]));
  it('niveaux de glucides', () => expect(checkValues('carb_level')).toEqual([...CARB_LEVELS]));
  it('unités de quantité', () => expect(checkValues('unit')).toEqual([...QUANTITY_UNITS]));
  it('base des valeurs', () => expect(checkValues('basis')).toEqual([...FOOD_BASES]));
  it('fournisseurs', () => expect(checkValues('code')).toEqual([...FOOD_SOURCE_CODES]));
  it('modèles', () => expect(checkValues('kind')).toEqual([...TEMPLATE_KINDS]));
});

describe('origine des objectifs ↔ migration du coach (Phase 7)', () => {
  const coachSql = readFileSync(
    fileURLToPath(
      new URL('../../../supabase/migrations/20261202090000_nutrition_coach.sql', import.meta.url),
    ),
    'utf8',
  );
  it('manual, engine, coach', () => {
    const m = /check \(origin in \(([^)]*)/i.exec(coachSql);
    expect(quoted(m?.[1] ?? '')).toEqual([...TARGET_ORIGINS]);
  });
});

describe('nutrientsOf', () => {
  it('numeric en texte converti, absent = null, micros filtrés', () => {
    const v = nutrientsOf({
      energy_kcal: '130.5' as unknown as number,
      protein_g: null,
      carbs_g: 28,
      sugars_g: null,
      fat_g: 0.3,
      sat_fat_g: null,
      fiber_g: null,
      salt_g: null,
      alcohol_g: null,
      micros: { iron_mg: 0.2, unknown: 3 } as never,
    });
    expect(v.energy_kcal).toBe(130.5);
    expect(v.protein_g).toBeNull();
    expect(v.micros).toEqual({ iron_mg: 0.2 });
  });
});
