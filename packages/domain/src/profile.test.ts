import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  ALLERGENS,
  BODY_AREAS,
  BUDGETS,
  CONSTRAINT_CATEGORIES,
  DIETS,
  EATING_HABITS,
  EQUIPMENT,
  GOAL_TYPES,
  HEALTH_CONSTRAINT_CATEGORIES,
  NUTRITION_FOCUS,
  SEVERITIES,
  SPORT_LEVELS,
  SPORT_TYPES,
  TIME_SLOTS,
  ageOn,
  isHealthConstraint,
  profileCompletion,
} from './profile';
import { heightFromDisplay, heightToDisplay, weightFromDisplay, weightToDisplay } from './units';

const dir = fileURLToPath(new URL('../../../supabase/migrations', import.meta.url));
const sql = readdirSync(dir)
  .filter((f) => f.endsWith('.sql'))
  .map((f) => readFileSync(join(dir, f), 'utf8'))
  .join('\n');

const quoted = (s: string) => [...s.matchAll(/'([^']+)'/g)].map((x) => x[1] as string);

function enumValues(name: string): string[] {
  const m = new RegExp(`create type public\\.${name} as enum \\(([^)]*)\\)`, 'i').exec(sql);
  if (!m?.[1]) throw new Error(`type ${name} introuvable`);
  return quoted(m[1]);
}

/** Valeurs d'un CHECK de liste : `check (<col> in (...))` ou `check (<col> <@ array[...])`. */
function checkValues(column: string): string[] {
  const m = new RegExp(`check \\(${column} (?:in \\(|<@ array\\[)([^\\])]*)`, 'i').exec(sql);
  if (!m?.[1]) throw new Error(`check de ${column} introuvable`);
  return quoted(m[1]);
}

describe('énumérations du profil TypeScript ↔ PostgreSQL', () => {
  it.each([
    ['goal_type', GOAL_TYPES],
    ['sport_type', SPORT_TYPES],
    ['sport_level', SPORT_LEVELS],
    ['constraint_category', CONSTRAINT_CATEGORIES],
  ] as const)('type %s identique', (name, values) => {
    expect(enumValues(name)).toEqual([...values]);
  });

  it.each([
    ['diet', DIETS],
    ['budget', BUDGETS],
    ['habits', EATING_HABITS],
    ['nutrition_focus', NUTRITION_FOCUS],
    ['preferred_slots', TIME_SLOTS],
    ['equipment', EQUIPMENT],
    ['allergen', ALLERGENS],
    ['body_area', BODY_AREAS],
    ['severity', SEVERITIES],
  ] as const)('liste contrôlée %s identique', (column, values) => {
    expect(checkValues(column)).toEqual([...values]);
  });

  it('catégories de santé identiques à la colonne générée is_health', () => {
    const m = /category in \(([^)]*)\)\s*\n\s*\) stored/.exec(sql);
    expect(quoted(m?.[1] ?? '')).toEqual([...HEALTH_CONSTRAINT_CATEGORIES]);
    expect(isHealthConstraint('allergy')).toBe(true);
    expect(isHealthConstraint('schedule')).toBe(false);
  });
});

describe('ageOn', () => {
  it('compte les années révolues', () => {
    expect(ageOn('1990-06-15', '2026-06-14')).toBe(35);
    expect(ageOn('1990-06-15', '2026-06-15')).toBe(36);
    expect(ageOn('2000-02-29', '2026-02-28')).toBe(25);
    expect(ageOn('2000-02-29', '2026-03-01')).toBe(26);
  });
  it('refuse une date invalide', () => {
    expect(() => ageOn('abc', '2026-01-01')).toThrow(RangeError);
  });
});

describe('conversions d’unités', () => {
  it('aller-retour exact à 1e-9 près', () => {
    for (const s of ['metric', 'imperial'] as const) {
      expect(heightFromDisplay(heightToDisplay(1.78, s), s)).toBeCloseTo(1.78, 9);
      expect(weightFromDisplay(weightToDisplay(72.5, s), s)).toBeCloseTo(72.5, 9);
    }
  });
  it('valeurs de référence', () => {
    expect(heightToDisplay(1.78, 'metric')).toBeCloseTo(178, 9);
    expect(heightToDisplay(1.8288, 'imperial')).toBeCloseTo(72, 9);
    expect(weightToDisplay(0.45359237, 'imperial')).toBeCloseTo(1, 9);
  });
});

describe('profileCompletion', () => {
  const empty = {
    birthDate: null,
    heightM: null,
    sportLevel: null,
    hasWeight: false,
    goals: 0,
    sports: 0,
    availableDays: 0,
    diet: null,
    mealsPerDay: null,
  };
  it('profil vide : 0', () => {
    expect(profileCompletion(empty).ratio).toBe(0);
  });
  it('n’exige ni le poids ni les contraintes', () => {
    const r = profileCompletion({
      ...empty,
      birthDate: '1990-01-01',
      heightM: 1.78,
      sportLevel: 'intermediate',
      goals: 2,
      sports: 1,
      availableDays: 3,
      diet: 'omnivore',
      mealsPerDay: 3,
    });
    expect(r.ratio).toBe(1);
    expect(Object.values(r.sections).every(Boolean)).toBe(true);
  });
  it('détaille les sections manquantes', () => {
    const r = profileCompletion({ ...empty, goals: 1 });
    expect(r.sections).toEqual({ general: false, goals: true, sport: false, nutrition: false });
    expect(r.ratio).toBe(0.25);
  });
});
