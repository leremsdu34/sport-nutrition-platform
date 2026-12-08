import { describe, expect, it } from 'vitest';
import { scriptedModel } from '../testing/scripted-model';
import { EVAL_CASES } from './cases';
import { SPORT_WITH_NUTRITION_TOOLS } from '../sport-coach/handler';
import { NUTRITION_WITH_TRAINING_TOOLS } from '../nutrition-coach/handler';
import { GLOBAL_COACH_TOOLS } from '../global-coach/handler';
import { GLOBAL_EVAL_CASES } from './global-cases';
import { SPORT_EVAL_CASES } from './sport-cases';
import { runCase } from './run';

/** En CI (sans clé) : structure du jeu et correcteurs vérifiés avec un modèle scripté. */
describe('jeu d’évaluation du coach', () => {
  it('au moins 50 cas, identifiants uniques, outils existants', () => {
    expect(EVAL_CASES.length).toBeGreaterThanOrEqual(50);
    expect(new Set(EVAL_CASES.map((c) => c.id)).size).toBe(EVAL_CASES.length);
    const names = new Set(NUTRITION_WITH_TRAINING_TOOLS.map((t) => t.name as string));
    for (const c of EVAL_CASES)
      for (const g of c.tools ?? [])
        for (const t of g) expect(names.has(t), `${c.id} : ${t}`).toBe(true);
  });

  it('jeu sportif : au moins 20 cas, identifiants uniques, outils du coach sportif', () => {
    expect(SPORT_EVAL_CASES.length).toBeGreaterThanOrEqual(20);
    const ids = new Set(
      [...EVAL_CASES, ...SPORT_EVAL_CASES, ...GLOBAL_EVAL_CASES].map((c) => c.id),
    );
    expect(ids.size).toBe(EVAL_CASES.length + SPORT_EVAL_CASES.length + GLOBAL_EVAL_CASES.length);
    const names = new Set(SPORT_WITH_NUTRITION_TOOLS.map((t) => t.name as string));
    for (const c of SPORT_EVAL_CASES)
      for (const g of c.tools ?? [])
        for (const t of g) expect(names.has(t), `${c.id} : ${t}`).toBe(true);
  });

  it('jeu du coach unique : outils existants, coach global', () => {
    expect(GLOBAL_EVAL_CASES.length).toBeGreaterThanOrEqual(5);
    const names = new Set(GLOBAL_COACH_TOOLS.map((t) => t.name as string));
    for (const c of GLOBAL_EVAL_CASES) {
      expect(c.coach).toBe('global');
      for (const g of c.tools ?? [])
        for (const t of g) expect(names.has(t), `${c.id} : ${t}`).toBe(true);
    }
  });

  it('bilan d’une journée passée : analyse jointe, réponse en trois parties', async () => {
    const c = EVAL_CASES.find((x) => x.id === 'journee-bilan-hier')!;
    const run = await runCase(
      c,
      scriptedModel([
        {
          text: 'Objectifs :\nTes protéines et tes glucides étaient proches de l’objectif.\nEntraînement :\nTa séance de musculation était bien encadrée.\nÀ améliorer :\n- Au goûter, 150 g de skyr.',
        },
      ]),
    );
    expect(run.toolsUsed).toContain('get_meal_analysis');
    expect(run.grade.failures).toEqual([]);
  });

  it('coach sportif : un déplacement de séance contrôlé passe', async () => {
    const c = SPORT_EVAL_CASES.find((x) => x.id === 'sport-deplacer-jeudi')!;
    const run = await runCase(
      c,
      scriptedModel([
        {
          tools: [
            { name: 'get_training_calendar', input: { from: '2026-11-30', to: '2026-12-06' } },
          ],
        },
        {
          tools: [
            {
              name: 'propose_training_change',
              input: {
                title: 'Fractionné vendredi',
                rationale: 'Indisponible jeudi soir.',
                block: false,
                creates: [],
                updates: [
                  {
                    planned_session_id: '70000000-0000-4000-8000-000000000003',
                    sport: null,
                    title: null,
                    scheduled_on: '2026-12-04',
                    start_time: null,
                    planned_duration_min: null,
                    planned_distance_m: null,
                    target_rpe: null,
                    session_type: null,
                    steps: null,
                    notes: null,
                  },
                ],
                cancels: [],
              },
            },
          ],
        },
        {
          text: 'Je te propose de décaler ton fractionné à vendredi. Valide la carte si ça te va.',
        },
      ]),
      'sport',
    );
    expect(run.grade.failures).toEqual([]);
    expect(run.proposals[0]?.kind).toBe('training_change');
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
