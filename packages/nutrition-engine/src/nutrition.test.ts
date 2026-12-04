import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { emptyNutrients, type NutrientValues } from '@tandem/domain';
import {
  ALGORITHMS,
  carbCyclingTargets,
  carbsByDifference,
  checkEnergy,
  checkTargetsConsistency,
  comparePlanToActual,
  computeRecipe,
  dailyExpenditure,
  dayTotals,
  directionForGoal,
  energyFromMacros,
  entrySnapshot,
  estimateBmr,
  foodLineNutrients,
  macroEnergyShares,
  nutritionReview,
  periodAverage,
  progressAgainstTargets,
  proposeTargets,
  recipeLineNutrients,
  resolveQuantity,
  scaleNutrients,
  sessionEnergy,
  suggestDayType,
  sumNutrients,
  totalsByDate,
  totalsByMeal,
  type DayTypeLike,
  type EntryLike,
} from './index';

const food = (v: Partial<NutrientValues>): NutrientValues => ({ ...emptyNutrients(), ...v });

// Valeurs de test (pour 100 g), du même ordre que celles d'un riz cuit et d'un blanc de poulet.
const rice = food({ energy_kcal: 130, protein_g: 2.7, carbs_g: 28, sugars_g: 0.1, fat_g: 0.3, fiber_g: 0.4, salt_g: 0, micros: { iron_mg: 0.2 } });
const chicken = food({ energy_kcal: 121, protein_g: 26, carbs_g: 0, fat_g: 1.8, fiber_g: null, salt_g: 0.16 });
const oil = food({ energy_kcal: 900, protein_g: 0, carbs_g: 0, fat_g: 100 });

const entry = (date: string, slot: EntryLike['meal_slot'], v: NutrientValues, label: string | null = null): EntryLike => ({
  local_date: date,
  meal_slot: slot,
  meal_label: label,
  ...v,
});

describe('algorithmes ↔ migration', () => {
  it('chaque version du moteur est enregistrée dans algorithm_versions', () => {
    const dir = fileURLToPath(new URL('../../../supabase/migrations', import.meta.url));
    const sql = readdirSync(dir).map((f) => readFileSync(join(dir, f), 'utf8')).join('\n');
    for (const a of ALGORITHMS) expect(sql).toContain(`('${a.id}', '${a.version}'`);
  });
});

describe('quantités (nutrition.portion)', () => {
  it('g, ml, portion et part de recette', () => {
    expect(resolveQuantity({ quantity: 150, unit: 'g', basis: 'g' }).grams).toBe(150);
    expect(resolveQuantity({ quantity: 2, unit: 'portion', basis: 'g', portionGrams: 30 }).grams).toBe(60);
    expect(resolveQuantity({ quantity: 1.5, unit: 'serving', basis: 'g', servingGrams: 333.33 }).grams).toBe(500);
    expect(resolveQuantity({ quantity: 200, unit: 'ml', basis: 'g', densityGPerMl: 1.03 }).grams).toBe(206);
    expect(resolveQuantity({ quantity: 103, unit: 'g', basis: 'ml', densityGPerMl: 1.03 }).grams).toBe(100);
  });
  it('sans masse volumique : 1 ml = 1 g, avec un avertissement', () => {
    const r = resolveQuantity({ quantity: 250, unit: 'ml', basis: 'g' });
    expect(r.grams).toBe(250);
    expect(r.warnings.map((w) => w.code)).toEqual(['density_assumed']);
  });
  it('refuse une quantité nulle ou une portion sans poids', () => {
    expect(() => resolveQuantity({ quantity: 0, unit: 'g', basis: 'g' })).toThrow();
    expect(() => resolveQuantity({ quantity: 1, unit: 'portion', basis: 'g' })).toThrow();
  });
});

describe('valeurs d’une quantité', () => {
  it('pour 100 g × grammes / 100, inconnu conservé', () => {
    const v = scaleNutrients(chicken, 150);
    expect(v.energy_kcal).toBe(181.5);
    expect(v.protein_g).toBe(39);
    expect(v.fiber_g).toBeNull();
    expect(scaleNutrients(rice, 200).micros.iron_mg).toBe(0.4);
  });
  it('même entrée, même sortie', () => {
    expect(scaleNutrients(rice, 123.4)).toEqual(scaleNutrients(rice, 123.4));
  });
  it('somme : inconnu partiel signalé, jamais compté 0', () => {
    const t = sumNutrients([scaleNutrients(rice, 100), scaleNutrients(chicken, 100)]);
    expect(t.energy_kcal).toBe(251);
    expect(t.fiber_g).toBe(0.4);
    expect(t.incomplete).toContain('fiber_g');
    expect(t.incomplete).not.toContain('protein_g');
    expect(sumNutrients([]).energy_kcal).toBeNull();
  });
  it('instantané d’une saisie avec la version de l’algorithme', () => {
    const s = entrySnapshot(foodLineNutrients(chicken, 100));
    expect(s.protein_g).toBe(26);
    expect(s.algorithm_version).toBe('nutrition.portion@1.0.0');
  });
});

describe('cohérence énergétique (nutrition.energy_check)', () => {
  it('4/4/9, fibres 2, alcool 7', () => {
    expect(energyFromMacros({ protein_g: 10, carbs_g: 20, fat_g: 5 })).toBe(165);
    expect(energyFromMacros({ protein_g: 10, carbs_g: 20, fat_g: 5, fiber_g: 5, alcohol_g: 1 })).toBe(182);
    expect(energyFromMacros({ protein_g: 10, carbs_g: null, fat_g: 5 })).toBeNull();
  });
  it('tolère les arrondis d’étiquette, signale un écart réel', () => {
    expect(checkEnergy(food({ energy_kcal: 130, protein_g: 2.7, carbs_g: 28, fat_g: 0.3, fiber_g: 0.4 })).status).toBe('consistent');
    const bad = checkEnergy(food({ energy_kcal: 300, protein_g: 2.7, carbs_g: 28, fat_g: 0.3 }));
    expect(bad.status).toBe('inconsistent');
    expect(bad.message).toMatch(/Vérifie/);
    expect(checkEnergy(food({ energy_kcal: 100 })).status).toBe('unknown');
  });
  it('part énergétique des macros', () => {
    const s = macroEnergyShares({ protein_g: 25, carbs_g: 50, fat_g: 11.1 });
    expect(s?.protein).toBeCloseTo(0.25, 2);
    expect(s?.fat).toBeCloseTo(0.25, 2);
  });
});

describe('recettes (nutrition.recipe)', () => {
  const ingredients = [
    { food: { ...rice }, grams: 300 },
    { food: { ...chicken }, grams: 200 },
    { food: { ...oil }, grams: 10 },
  ];
  it('total, par part, pour 100 g', () => {
    const r = computeRecipe({ ingredients, servings: 2 }).value;
    expect(r.total.energy_kcal).toBe(390 + 242 + 90);
    expect(r.perServing.energy_kcal).toBe(361);
    expect(r.rawWeightG).toBe(510);
    expect(r.servingWeightG).toBe(255);
    expect(r.per100g?.energy_kcal).toBeCloseTo((722 / 510) * 100, 1);
  });
  it('poids cuit : facteur de rendement et densité', () => {
    const r = computeRecipe({ ingredients, servings: 2, cookedWeightG: 450 }).value;
    expect(r.yieldFactor).toBeCloseTo(0.882, 3);
    expect(r.per100g?.energy_kcal).toBeCloseTo((722 / 450) * 100, 1);
    expect(r.total.energy_kcal).toBe(722);
  });
  it('recalcul immédiat quand une quantité change', () => {
    const a = computeRecipe({ ingredients, servings: 2 }).value.total.energy_kcal;
    const b = computeRecipe({ ingredients: [{ ...ingredients[0]!, grams: 400 }, ...ingredients.slice(1)], servings: 2 }).value.total.energy_kcal;
    expect((b ?? 0) - (a ?? 0)).toBe(130);
  });
  it('une part de recette dans le journal', () => {
    const r = computeRecipe({ ingredients, servings: 2 }).value;
    const v = recipeLineNutrients(r, r.servingWeightG);
    expect(v?.energy_kcal).toBeCloseTo(361, 0);
  });
  it('recette vide : avertissement, pas de valeur inventée', () => {
    const r = computeRecipe({ ingredients: [], servings: 1 });
    expect(r.warnings.map((w) => w.code)).toContain('empty_recipe');
    expect(r.value.total.energy_kcal).toBeNull();
    expect(r.value.per100g).toBeNull();
  });
});

describe('totaux et moyennes (nutrition.day_totals)', () => {
  const entries = [
    entry('2026-12-01', 'lunch', scaleNutrients(rice, 200)),
    entry('2026-12-01', 'lunch', scaleNutrients(chicken, 150)),
    entry('2026-12-01', 'breakfast', food({ energy_kcal: 400, protein_g: 20, carbs_g: 50, fat_g: 12 })),
    entry('2026-12-01', 'custom', food({ energy_kcal: 100, protein_g: 0, carbs_g: 25, fat_g: 0 }), 'Avant match'),
    entry('2026-12-02', 'dinner', food({ energy_kcal: 600, protein_g: 30, carbs_g: 70, fat_g: 20 })),
  ];
  it('par repas, dans l’ordre de la journée', () => {
    const m = totalsByMeal(entries.filter((e) => e.local_date === '2026-12-01'));
    expect(m.map((x) => x.slot)).toEqual(['breakfast', 'lunch', 'custom']);
    expect(m[1]?.totals.energy_kcal).toBe(441.5);
    expect(m[2]?.label).toBe('Avant match');
  });
  it('la collation vient après le déjeuner', () => {
    const m = totalsByMeal([
      entry('2026-12-01', 'snack', food({ energy_kcal: 150, protein_g: 5, carbs_g: 20, fat_g: 5 })),
      entry('2026-12-01', 'lunch', food({ energy_kcal: 600, protein_g: 30, carbs_g: 70, fat_g: 20 })),
      entry('2026-12-01', 'breakfast', food({ energy_kcal: 400, protein_g: 20, carbs_g: 50, fat_g: 12 })),
    ]);
    expect(m.map((x) => x.slot)).toEqual(['breakfast', 'lunch', 'snack']);
  });
  it('par jour et moyenne sur les jours saisis seulement', () => {
    const by = totalsByDate(entries);
    expect(by.get('2026-12-01')?.energy_kcal).toBe(941.5);
    const avg = periodAverage(['2026-12-01', '2026-12-02', '2026-12-03'], by);
    expect(avg.daysLogged).toBe(2);
    expect(avg.coverage).toBe(0.67);
    expect(avg.average.energy_kcal).toBe(770.8);
  });
  it('reste à manger : un dépassement est négatif, sans alerte', () => {
    const t = dayTotals(entries.filter((e) => e.local_date === '2026-12-02'));
    const p = progressAgainstTargets(t, { energy_kcal: 500, protein_g: 120, carbs_g: null, fat_g: 60, fiber_g: 30 });
    expect(p.find((x) => x.key === 'energy_kcal')?.remaining).toBe(-100);
    expect(p.find((x) => x.key === 'protein_g')?.remaining).toBe(90);
    expect(p.find((x) => x.key === 'carbs_g')?.remaining).toBeNull();
  });
  it('jour sans saisie : consommé 0, pas inconnu', () => {
    const p = progressAgainstTargets(dayTotals([]), { energy_kcal: 2000, protein_g: null, carbs_g: null, fat_g: null, fiber_g: null });
    expect(p[0]?.consumed).toBe(0);
    expect(p[0]?.remaining).toBe(2000);
  });
});

describe('besoins (nutrition.needs)', () => {
  const body = { weightKg: 80, heightCm: 180, age: 30, sex: 'male' as const };
  it('Mifflin-St Jeor, Harris-Benedict révisée, Katch-McArdle', () => {
    expect(estimateBmr('mifflin_st_jeor', body).kcal).toBe(1780);
    expect(estimateBmr('mifflin_st_jeor', { ...body, sex: 'female' }).kcal).toBe(1614);
    expect(estimateBmr('harris_benedict', body).kcal).toBe(1854);
    expect(estimateBmr('katch_mcardle', { ...body, leanMassKg: 66 }).kcal).toBe(1796);
  });
  it('sexe non renseigné : moyenne et avertissement', () => {
    const r = estimateBmr('mifflin_st_jeor', { ...body, sex: null });
    expect(r.kcal).toBe(1697);
    expect(r.warnings[0]?.code).toBe('sex_unknown');
  });
  it('données manquantes : refus plutôt que supposition', () => {
    expect(() => estimateBmr('mifflin_st_jeor', { ...body, age: null })).toThrow();
    expect(() => estimateBmr('katch_mcardle', body)).toThrow();
  });
  it('dépense des séances : nette, course d’après la vitesse', () => {
    expect(sessionEnergy({ sport: 'strength_training', durationMin: 60 }, 80)).toBe(320);
    expect(sessionEnergy({ sport: 'running', durationMin: 60, distanceM: 12000 }, 80)).toBe(880);
    const d = dailyExpenditure(1780, 'light', [{ sport: 'tennis', durationMin: 90 }], 80);
    expect(d.baseKcal).toBe(2759);
    expect(d.activityKcal).toBe(756);
    expect(d.totalKcal).toBe(3515);
  });
});

describe('objectifs (nutrition.targets)', () => {
  it('perte : −15 %, protéines 2 g/kg, glucides par différence, cohérent', () => {
    const r = proposeTargets({ expenditureKcal: 2800, bmrKcal: 1780, bodyMassKg: 80, direction: 'loss' });
    expect(r.value.energy_kcal).toBe(2380);
    expect(r.value.protein_g).toBe(160);
    expect(r.value.fat_g).toBe(80);
    expect(r.value.carbs_g).toBe(255);
    expect(checkTargetsConsistency(r.value).status).toBe('consistent');
    expect(r.value.rationale.length).toBeGreaterThan(1);
    expect(r.dataQuality).toBe('estimated');
  });
  it('déficit plafonné à 20 % et jamais sous le métabolisme de base', () => {
    const capped = proposeTargets({ expenditureKcal: 2800, bmrKcal: 1500, bodyMassKg: 80, direction: 'loss', adjustment: -0.4 });
    expect(capped.value.energy_kcal).toBe(2240);
    expect(capped.warnings.map((w) => w.code)).toContain('deficit_capped');
    const floored = proposeTargets({ expenditureKcal: 2000, bmrKcal: 1800, bodyMassKg: 80, direction: 'loss' });
    expect(floored.value.energy_kcal).toBe(1800);
    expect(floored.warnings.map((w) => w.code)).toContain('bmr_floor');
  });
  it('contrôle 4P + 4G + 9L', () => {
    expect(checkTargetsConsistency({ energy_kcal: 2500, protein_g: 150, carbs_g: 318, fat_g: 70 }).status).toBe('consistent');
    expect(checkTargetsConsistency({ energy_kcal: 2500, protein_g: 150, carbs_g: 200, fat_g: 70 }).status).toBe('inconsistent');
    expect(checkTargetsConsistency({ energy_kcal: 2500, protein_g: null, carbs_g: 200, fat_g: 70 }).status).toBe('partial');
    expect(carbsByDifference(2500, 150, 70)).toBe(318);
  });
  it('direction selon l’objectif principal', () => {
    expect(directionForGoal('fat_loss')).toBe('loss');
    expect(directionForGoal('muscle_gain')).toBe('gain');
    expect(directionForGoal('recomposition')).toBe('maintain');
    expect(directionForGoal(null)).toBe('maintain');
  });
});

describe('carb cycling (nutrition.carb_cycling)', () => {
  it('LOW / MODERATE / HIGH, protéines et lipides constants', () => {
    const r = carbCyclingTargets({ bodyMassKg: 70, proteinG: 130, fatG: 70, fiberG: 30, floorKcal: 1600 });
    expect(r.value.map((d) => d.carbs_g)).toEqual([210, 350, 490]);
    expect(r.value.every((d) => d.protein_g === 130 && d.fat_g === 70)).toBe(true);
    expect(r.value[0]?.energy_kcal).toBe(1990);
    for (const d of r.value) expect(checkTargetsConsistency(d).status).toBe('consistent');
  });
  it('niveaux configurables, plancher respecté', () => {
    const r = carbCyclingTargets({ bodyMassKg: 60, proteinG: 110, fatG: 50, fiberG: 30, floorKcal: 1500, gPerKg: { low: 1 } });
    expect(r.value[0]?.raisedToFloor).toBe(true);
    expect(r.value[0]?.energy_kcal).toBeGreaterThanOrEqual(1500);
  });
});

describe('suggestion de type de journée', () => {
  const types: DayTypeLike[] = [
    { id: 'base', name: 'Journée habituelle', category: 'custom', carb_level: 'moderate', is_default: true },
    { id: 'low', name: 'Glucides réduits', category: 'rest', carb_level: 'low', is_default: false },
    { id: 'run-high', name: 'Sortie longue', category: 'running', carb_level: 'high', is_default: false },
    { id: 'strength', name: 'Muscu', category: 'strength', carb_level: 'moderate', is_default: false },
  ];
  it('sans séance : type par défaut, jamais réduit d’office', () => {
    const s = suggestDayType([], types).value;
    expect(s.dayTypeId).toBe('base');
    expect(s.reasons.join(' ')).toMatch(/rien n’est réduit/);
  });
  it('sans type par défaut ni repos : aucune suggestion', () => {
    expect(suggestDayType([], [types[2]!]).value.dayTypeId).toBeNull();
  });
  it('sortie longue → HIGH course ; musculation modérée → type musculation', () => {
    expect(suggestDayType([{ sport: 'running', durationMin: 100, rpe: 5, done: false }], types).value.dayTypeId).toBe('run-high');
    const m = suggestDayType([{ sport: 'strength_training', durationMin: 60, rpe: 6, done: false }], types).value;
    expect(m.dayTypeId).toBe('strength');
    expect(m.exactMatch).toBe(true);
  });
  it('jamais un type LOW un jour d’entraînement', () => {
    const s = suggestDayType([{ sport: 'tennis', durationMin: 60, rpe: 6, done: true }], [types[1]!, types[0]!]).value;
    expect(s.dayTypeId).toBe('base');
  });
});

describe('prévu / réel (nutrition.plan_vs_actual)', () => {
  it('écarts par repas, repas non saisi, repas hors plan', () => {
    const r = comparePlanToActual(
      [
        { meal_slot: 'breakfast', nutrients: food({ energy_kcal: 500, protein_g: 25, carbs_g: 60, fat_g: 15 }) },
        { meal_slot: 'lunch', nutrients: food({ energy_kcal: 700, protein_g: 40, carbs_g: 80, fat_g: 20 }) },
      ],
      [
        { meal_slot: 'breakfast', ...food({ energy_kcal: 520, protein_g: 25, carbs_g: 65, fat_g: 15 }) },
        { meal_slot: 'snack', ...food({ energy_kcal: 200, protein_g: 5, carbs_g: 30, fat_g: 6 }) },
      ],
    ).value;
    expect(r.meals.map((m) => [m.slot, m.status])).toEqual([
      ['breakfast', 'as_planned'],
      ['snack', 'unplanned'],
      ['lunch', 'planned_not_logged'],
    ]);
    expect(r.delta.energy_kcal).toBe(-480);
  });
});

describe('bilan (nutrition.review)', () => {
  it('moyennes sur les jours saisis, objectifs du type de chaque jour', () => {
    const targets = { energy_kcal: 2000, protein_g: 120, carbs_g: 220, fat_g: 70, fiber_g: 30 };
    const days = ['2026-12-01', '2026-12-02', '2026-12-03'].map((date, i) => ({
      date,
      targets,
      carbLevel: (i === 0 ? 'high' : 'moderate') as 'high' | 'moderate',
      trained: i === 0,
      waterMl: i === 0 ? 1500 : null,
    }));
    const entries = [
      entry('2026-12-01', 'lunch', food({ energy_kcal: 2100, protein_g: 125, carbs_g: 260, fat_g: 60, fiber_g: 25 })),
      entry('2026-12-02', 'dinner', food({ energy_kcal: 1600, protein_g: 90, carbs_g: 180, fat_g: 55, fiber_g: 20 })),
    ];
    const r = nutritionReview(days, entries).value;
    expect(r.average.daysLogged).toBe(2);
    expect(r.average.average.energy_kcal).toBe(1850);
    expect(r.daysNearEnergyTarget).toBe(1);
    expect(r.daysProteinReached).toBe(1);
    expect(r.carbsByLevel).toEqual([
      { level: 'moderate', days: 1, carbs_g: 180 },
      { level: 'high', days: 1, carbs_g: 260 },
    ]);
    expect(r.trainingVsRest).toEqual({ trained: 2100, rest: 1600 });
    expect(r.averageWaterMl).toBe(1500);
    expect(r.highlights[0]).toMatch(/2 jours saisis sur 3/);
  });
});
