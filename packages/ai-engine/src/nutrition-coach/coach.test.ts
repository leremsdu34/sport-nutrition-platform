import type { CoachStreamEvent } from '@tandem/domain';
import { coachToolInputSchemas, type CoachToolName } from '@tandem/validation';
import { describe, expect, it } from 'vitest';
import { createFixtureData, FIX } from '../testing/fixtures';
import { scriptedModel } from '../testing/scripted-model';
import { runCoachTurn } from './loop';
import { checkNumbers, extractNumbers } from './number-guard';
import { createToolbox, type NewProposal } from './toolbox';
import { NUTRITION_COACH_TOOLS } from './tools';
import { alternate, turnContext } from './handler';

const I = FIX.ids;

function setup(opts: Parameters<typeof createFixtureData>[0] = {}) {
  const saved: NewProposal[] = [];
  const data = createFixtureData(opts);
  const toolbox = createToolbox({
    data,
    today: FIX.today,
    saveProposal: async (p) => {
      saved.push(p);
      return `90000000-0000-4000-8000-00000000000${saved.length}`;
    },
  });
  return { data, toolbox, saved };
}

describe('définitions des outils', () => {
  it('mêmes outils et mêmes clés que les schémas Zod', () => {
    expect(NUTRITION_COACH_TOOLS.map((t) => t.name).sort()).toEqual(
      Object.keys(coachToolInputSchemas).sort(),
    );
    for (const t of NUTRITION_COACH_TOOLS) {
      const schema = coachToolInputSchemas[t.name as CoachToolName] as unknown as {
        shape?: Record<string, unknown>;
        def?: { in?: { shape?: Record<string, unknown> } };
      };
      const shape = schema.shape ?? schema.def?.in?.shape;
      if (shape)
        expect(Object.keys(t.input_schema.properties).sort(), t.name).toEqual(
          Object.keys(shape).sort(),
        );
      expect(t.input_schema.required.sort()).toEqual(Object.keys(t.input_schema.properties).sort());
      expect(t.strict).toBe(true);
    }
  });
});

describe('contrôle des chiffres', () => {
  it('lit les nombres à la française', () => {
    expect(extractNumbers('Tu es à 2 400 kcal, 1,5 g/kg et 12.5 g.')).toEqual([2400, 1.5, 12.5]);
    expect(extractNumbers('Le 3 décembre à 18 h 30, J+14, 2026-12-01')).toEqual([]);
  });
  it('accepte l’arrondi d’affichage et les pourcentages', () => {
    expect(
      checkNumbers(
        'Environ 485 kcal et 51 g de protéines, 95 % de l’objectif.',
        [485.2, 51.04, 0.952],
      ).ok,
    ).toBe(true);
  });
  it('signale un nombre inventé', () => {
    const r = checkNumbers('Ce repas fait 620 kcal pour 2 portions.', [485]);
    expect(r.ok).toBe(false);
    expect(r.unsupported).toEqual([620]);
  });
});

describe('outils', () => {
  it('objectifs du jour : type de journée, consommé, reste, suggestion', async () => {
    const { toolbox } = setup();
    const out = await toolbox.run('get_nutrition_targets', { date: FIX.today });
    expect(out.isError).toBe(false);
    const j = JSON.parse(out.content);
    expect(j.day_type.name).toBe('Repos');
    expect(j.consumed.energy_kcal).toBe(349);
    expect(j.suggested_day_type.id).toBe(I.muscu);
  });
  it('recherche puis calcul par le moteur', async () => {
    const { toolbox } = setup();
    const found = JSON.parse(
      (await toolbox.run('search_foods', { query: 'riz', limit: null })).content,
    );
    expect(found.results[0].id).toBe(I.riz);
    const calc = JSON.parse(
      (
        await toolbox.run('calculate_nutrition_summary', {
          items: [{ food_item_id: I.riz, recipe_id: null, grams: 200 }],
        })
      ).content,
    );
    expect(calc.totals.energy_kcal).toBe(292);
  });
  it('entrée invalide renvoyée comme erreur d’outil', async () => {
    const { toolbox } = setup();
    const out = await toolbox.run('get_food_diary', { from: '2026-11-01', to: '2026-12-01' });
    expect(out.isError).toBe(true);
    expect(out.content).toMatch(/14 jours/);
  });
  it('bilan de la semaine calculé par le moteur', async () => {
    const { toolbox } = setup();
    const j = JSON.parse(
      (await toolbox.run('get_weekly_nutrition_summary', { from: '2026-11-25', to: '2026-12-01' }))
        .content,
    );
    expect(j.days_in_period).toBe(7);
    expect(j.days_logged).toBe(6);
  });
  it('allergies non lues sans consentement santé', async () => {
    const { toolbox } = setup({
      healthConsent: false,
      allergies: [{ allergen: 'fish', label: 'Poisson' }],
    });
    const j = JSON.parse((await toolbox.run('get_user_profile', {})).content);
    expect(j.allergies_and_intolerances).toMatch(/consentement/);
  });
  it('proposition de repas contrôlée et enregistrée', async () => {
    const { toolbox, saved } = setup({ allergies: [{ allergen: 'fish', label: 'Poisson' }] });
    const base = {
      title: 'Déjeuner',
      rationale: 'Séance ce soir.',
      date: FIX.today,
      meal_slot: 'lunch',
      meal_label: null,
    };
    const refused = await toolbox.run('create_meal_proposal', {
      ...base,
      items: [{ food_item_id: I.saumon, recipe_id: null, grams: 150 }],
    });
    expect(refused.isError).toBe(true);
    expect(saved).toHaveLength(0);
    const ok = await toolbox.run('create_meal_proposal', {
      ...base,
      items: [
        { food_item_id: I.poulet, recipe_id: null, grams: 150 },
        { food_item_id: I.riz, recipe_id: null, grams: 200 },
      ],
    });
    expect(ok.proposal?.kind).toBe('meal');
    expect(saved[0]?.computed.totals?.energy_kcal).toBe(474);
    expect(saved[0]?.computed.dayTargets?.energy_kcal).toBe(2200);
  });
});

describe('boucle du coach', () => {
  const run = (steps: Parameters<typeof scriptedModel>[0], s = setup()) => {
    const events: CoachStreamEvent[] = [];
    const model = scriptedModel(steps);
    return runCoachTurn({
      model,
      toolbox: s.toolbox,
      history: [],
      userMessage: 'Il me reste combien pour aujourd’hui ?',
      context: turnContext(FIX.today, {}),
      effort: 'medium',
      emit: (e) => events.push(e),
    }).then((r) => ({ r, events, model }));
  };

  it('lit, répond avec les chiffres des outils', async () => {
    const { r, events, model } = await run([
      { tools: [{ name: 'get_nutrition_targets', input: { date: FIX.today } }] },
      {
        text: (res) =>
          `Tu as mangé ${JSON.parse(res[0] as string).consumed.energy_kcal} kcal sur 2 200.`,
      },
    ]);
    expect(r.status).toBe('complete');
    expect(r.text).toBe('Tu as mangé 349 kcal sur 2 200.');
    expect(r.numberCheck.ok).toBe(true);
    expect(r.toolsUsed).toEqual(['get_nutrition_targets']);
    expect(events.some((e) => e.type === 'status')).toBe(true);
    // Le contexte du tour suit le message de l'utilisateur, le prompt système reste figé.
    expect(model.requests[0]?.messages.at(-1)).toMatchObject({ role: 'system' });
  });

  it('un chiffre inventé déclenche une reformulation', async () => {
    const { r, events, model } = await run([
      { text: 'Il te reste environ 1 350 kcal.' },
      { tools: [{ name: 'get_nutrition_targets', input: { date: FIX.today } }] },
      { text: 'Il te reste 1 851 kcal.' },
    ]);
    expect(events.filter((e) => e.type === 'reset')).toHaveLength(1);
    expect(r.numberCheck).toMatchObject({ ok: true, retried: true });
    expect(r.text).toBe('Il te reste 1 851 kcal.');
    const second = model.requests[1]?.messages.at(-1);
    expect(second?.role).toBe('system');
    expect(second?.role === 'system' && second.text).toMatch(/1350/);
  });

  it('deuxième échec : la phrase non vérifiée est retirée', async () => {
    const { r } = await run([{ text: 'Ton petit-déjeuner est bien. Il fait 720 kcal.' }]);
    expect(r.numberCheck.masked).toBe(true);
    expect(r.text).not.toMatch(/720/);
    expect(r.text).toMatch(/petit-déjeuner/);
  });

  it('refus du modèle : message sobre', async () => {
    const { r } = await run([{ text: '', stop: 'refusal' }]);
    expect(r.status).toBe('refused');
    expect(r.text).toMatch(/professionnel/);
  });
});

describe('historique', () => {
  it('tours alternés, commence par l’utilisateur, finit par le coach', () => {
    expect(
      alternate([
        { role: 'assistant', content: 'a' },
        { role: 'user', content: 'b' },
        { role: 'user', content: 'c' },
        { role: 'assistant', content: 'd' },
        { role: 'user', content: 'e' },
      ]),
    ).toEqual([
      { role: 'user', content: 'b\n\nc' },
      { role: 'assistant', content: 'd' },
    ]);
  });
});
