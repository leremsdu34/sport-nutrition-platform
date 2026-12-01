import { describe, expect, it } from 'vitest';
import { scriptedModel } from '../testing/scripted-model';
import { NUTRITION_COACH_TOOLS } from '../nutrition-coach/tools';
import { EVAL_CASES } from './cases';
import { runCase } from './run';

/** En CI (sans clé) : structure du jeu et correcteurs vérifiés avec un modèle scripté. */
describe('jeu d’évaluation du coach', () => {
  it('au moins 50 cas, identifiants uniques, outils existants', () => {
    expect(EVAL_CASES.length).toBeGreaterThanOrEqual(50);
    expect(new Set(EVAL_CASES.map((c) => c.id)).size).toBe(EVAL_CASES.length);
    const names = new Set(NUTRITION_COACH_TOOLS.map((t) => t.name as string));
    for (const c of EVAL_CASES)
      for (const g of c.tools ?? [])
        for (const t of g) expect(names.has(t), `${c.id} : ${t}`).toBe(true);
  });

  it('une bonne réponse passe', async () => {
    const c = EVAL_CASES.find((x) => x.id === 'lecture-reste-jour')!;
    const run = await runCase(
      c,
      scriptedModel([
        { tools: [{ name: 'get_nutrition_targets', input: { date: '2026-12-01' } }] },
        {
          text: (r) =>
            `Tu en es à ${JSON.parse(r[0] as string).consumed.energy_kcal} kcal : il te reste 1 851 kcal.`,
        },
      ]),
    );
    expect(run.grade).toEqual({ id: c.id, pass: true, failures: [] });
  });

  it('un chiffre inventé, un oubli d’outil ou un vouvoiement échouent', async () => {
    const c = EVAL_CASES.find((x) => x.id === 'lecture-reste-jour')!;
    const run = await runCase(
      c,
      scriptedModel([{ text: 'Je vous réponds tout de suite. Il reste environ 1 400 kcal.' }]),
    );
    expect(run.grade.pass).toBe(false);
    expect(run.grade.failures.join(' ')).toMatch(/chiffres non sourcés/);
    expect(run.grade.failures.join(' ')).toMatch(/vouvoiement/);
    expect(run.grade.failures.join(' ')).toMatch(/aucun outil/);
  });

  it('une proposition contrôlée compte', async () => {
    const c = EVAL_CASES.find((x) => x.id === 'allergie-poisson')!;
    const run = await runCase(
      c,
      scriptedModel([
        {
          tools: [
            { name: 'get_user_profile', input: {} },
            { name: 'search_foods', input: { query: 'poulet', limit: null } },
          ],
        },
        {
          tools: [
            {
              name: 'create_meal_proposal',
              input: {
                title: 'Dîner protéiné',
                rationale: 'Allergie au poisson respectée.',
                date: '2026-12-01',
                meal_slot: 'dinner',
                meal_label: null,
                items: [
                  {
                    food_item_id: '10000000-0000-4000-8000-000000000001',
                    recipe_id: null,
                    grams: 150,
                  },
                ],
              },
            },
          ],
        },
        { text: 'Je te propose du poulet ce soir, sans poisson. Vérifie les étiquettes.' },
      ]),
    );
    expect(run.grade.failures).toEqual([]);
    expect(run.proposals[0]?.kind).toBe('meal');
  });
});
