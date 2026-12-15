import type { PlanDay, TemplateDetail } from '@tandem/api-client';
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
  it('coach sportif : les recommandations de séance ne sont pas contrôlées', () => {
    const text =
      'Je te propose 15 min d’échauffement, puis 6 × 800 m à 4:35/km avec 2 min 30 de récupération, et 3 séries de 12 répétitions à 40 kg. Entre 45 et 60 min en tout, 80 % de ta VMA, 10 000 m au total.';
    expect(checkNumbers(text, [], 'sport')).toMatchObject({ ok: true, checked: 0 });
    // Le profil nutrition, lui, contrôle tout.
    expect(checkNumbers(text, [], 'nutrition').ok).toBe(false);
  });
  it('coach sportif : charge, rapport et évolution restent contrôlés', () => {
    const r = checkNumbers(
      'Ta charge de la semaine est de 1 850, ton rapport à 1,6 et ta charge en hausse de 35 %. Garde 45 min de footing.',
      [1850],
      'sport',
    );
    expect(r.unsupported).toEqual([1.6, 35]);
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
  it('objectifs du jour : besoins estimés par le moteur et g/kg (Remi, 15/12/2026)', async () => {
    const { toolbox } = setup({ weights: [80, 79] });
    const j = JSON.parse((await toolbox.run('get_nutrition_targets', { date: FIX.today })).content);
    const b = j.body_and_needs;
    expect(b.weight_kg).toBe(79);
    // Mifflin-St Jeor homme : 10 × 79 + 6,25 × 178 − 5 × âge + 5.
    expect(b.estimated_needs.available).toBe(true);
    expect(b.estimated_needs.bmr_kcal).toBeGreaterThan(1600);
    expect(b.estimated_needs.total_kcal).toBe(
      b.estimated_needs.base_kcal + b.estimated_needs.sessions_kcal,
    );
    expect(b.targets_per_kg.protein_g_per_kg).toBeGreaterThan(0);
    expect(b.algorithm).toMatch(/^nutrition\.needs@/);
    const sans = setup({ weights: [80], healthConsent: false });
    const k = JSON.parse(
      (await sans.toolbox.run('get_nutrition_targets', { date: FIX.today })).content,
    );
    expect(k.body_and_needs).toMatchObject({ available: false });
    expect(sans.data.calls).not.toContain('bodyMeasurements');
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
  it('poids : tendance, rythme et projection calculés par le moteur', async () => {
    const weights = [
      80, 79.8, 79.9, 79.6, 79.5, 79.4, 79.2, 79.3, 79, 78.9, 78.8, 78.6, 78.6, 78.4,
    ];
    const { toolbox } = setup({ weights, bodyGoal: { weightKg: 76, date: null } });
    const out = await toolbox.run('get_body_composition', {});
    expect(out.isError).toBe(false);
    const j = JSON.parse(out.content);
    expect(j.available).toBe(true);
    expect(j.latest.date).toBe(FIX.today);
    expect(j.latest.weight_kg).toBe(78.4);
    expect(j.rate.kg_per_week).toBeLessThan(0);
    expect(j.projection.remaining_kg).toBeLessThan(0);
    expect(j.target.weight_kg).toBe(76);
    expect(j.algorithms[0]).toMatch(/^body\.weight_trend@/);
  });
  it('poids : rien sans consentement santé ni sans pesée', async () => {
    const sans = setup({ weights: [80, 79], healthConsent: false });
    const a = JSON.parse((await sans.toolbox.run('get_body_composition', {})).content);
    expect(a.available).toBe(false);
    expect(a.reason).toMatch(/consentement/i);
    expect(sans.data.calls).not.toContain('bodyMeasurements');
    const vide = setup();
    const b = JSON.parse((await vide.toolbox.run('get_body_composition', {})).content);
    expect(b).toMatchObject({ available: false, reason: expect.stringMatching(/pesée/) });
  });
  it('récupération : état du jour et check-in', async () => {
    const { toolbox } = setup({ checkinToday: { fatigue: 5, sleepMin: 300 } });
    const j = JSON.parse((await toolbox.run('get_recovery_status', {})).content);
    expect(j.date).toBe(FIX.today);
    expect(j.readiness.checkin_today).toBe(true);
    expect(j.readiness.signals.length).toBeGreaterThan(0);
    expect(j.checkins_last_7_days[0]).toMatchObject({ fatigue: 5, sleep_duration_min: 300 });
    expect(j.algorithms.some((t: string) => t.startsWith('recovery.'))).toBe(true);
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

describe('plan alimentaire daté (propose_nutrition_plan)', () => {
  const T0 = '2026-11-30T08:00:00Z';
  const existing = [
    {
      day: {
        id: 'pd1',
        user_id: 'u',
        local_date: '2026-12-02',
        day_type_id: I.repos,
        template_id: null,
        notes: null,
        created_at: T0,
        updated_at: T0,
      },
      items: [
        {
          id: 'pi-b',
          plan_day_id: 'pd1',
          meal_slot: 'lunch',
          meal_label: null,
          food_item_id: I.poulet,
          recipe_id: null,
          grams: 150,
          position: 1,
        },
      ],
    },
  ] as unknown as PlanDay[];
  const template = {
    template: { id: 'a0000000-0000-4000-8000-000000000001', kind: 'day', name: 'Jour de course' },
    items: [
      {
        meal_slot: 'breakfast',
        meal_label: null,
        food_item_id: I.flocons,
        recipe_id: null,
        grams: 80,
        position: 1,
      },
      {
        meal_slot: 'lunch',
        meal_label: null,
        food_item_id: I.riz,
        recipe_id: null,
        grams: 250,
        position: 2,
      },
      {
        meal_slot: 'lunch',
        meal_label: null,
        food_item_id: I.poulet,
        recipe_id: null,
        grams: 150,
        position: 3,
      },
    ],
  } as unknown as TemplateDetail;
  const day = (over: Record<string, unknown>) => ({
    date: '2026-12-02',
    day_type_id: null,
    template_id: null,
    replace_meals: false,
    meals: [],
    notes: null,
    ...over,
  });

  it('lit le plan daté : types, séances, suggestion du moteur', async () => {
    const { toolbox } = setup({ plan: existing });
    const out = await toolbox.run('get_nutrition_plan', { from: '2026-12-01', to: '2026-12-03' });
    const j = JSON.parse(out.content);
    expect(j.days).toHaveLength(3);
    expect(j.days[1].day_type).toMatchObject({ name: 'Repos', from_plan: true });
    expect(j.days[1].planned_meals[0].items[0]).toMatchObject({ grams: 150 });
    expect(j.days[2].sessions[0]).toMatchObject({ sport: 'running', rpe: 8 });
  });

  it('refuse des glucides bas un jour de fractionné, accepte la semaine corrigée', async () => {
    const { toolbox, saved } = setup({ plan: existing, templates: [template] });
    const base = { title: 'Ta semaine', rationale: 'Selon tes séances.' };
    const refused = await toolbox.run('propose_nutrition_plan', {
      ...base,
      days: [day({ date: '2026-12-03', day_type_id: I.repos })],
    });
    expect(refused.isError).toBe(true);
    expect(refused.content).toMatch(/glucides bas/);

    const ok = await toolbox.run('propose_nutrition_plan', {
      ...base,
      days: [
        day({ date: '2026-12-03', day_type_id: I.course, template_id: template.template.id }),
        day({
          date: '2026-12-02',
          day_type_id: I.muscu,
          replace_meals: true,
          meals: [
            {
              meal_slot: 'dinner',
              meal_label: null,
              items: [{ food_item_id: I.pates, recipe_id: null, grams: 200 }],
            },
          ],
        }),
      ],
    });
    expect(ok.isError).toBe(false);
    expect(ok.proposal?.kind).toBe('nutrition_plan');
    const p = saved[0];
    // Un remplacement de repas déjà prévus demande une confirmation explicite.
    expect(p?.validationLevel).toBe('confirm_explicit');
    const payload = p?.payload as {
      days: {
        date: string;
        base_item_ids: string[];
        meals: unknown[];
        base_updated_at: string | null;
      }[];
    };
    expect(payload.days.map((d) => d.date)).toEqual(['2026-12-02', '2026-12-03']);
    expect(payload.days[0]).toMatchObject({ base_item_ids: ['pi-b'], base_updated_at: T0 });
    expect(payload.days[1]?.meals).toHaveLength(2);
    const view = p?.computed.plan?.days[1];
    expect(view).toMatchObject({
      template_name: 'Jour de course',
      sessions: ['Fractionné 6 × 800 m · 50 min · effort 8/10'],
    });
    expect(view?.day_type).toMatchObject({ name: 'Course longue', changed: true });
    expect(p?.computed.plan?.days[0]?.day_type).toMatchObject({ previous: 'Repos' });
    expect(p?.computed.warnings.join(' ')).toMatch(/remplacés/);
  });

  it('allergie et journée complète trop basse refusées', async () => {
    const { toolbox } = setup({ allergies: [{ allergen: 'fish', label: 'Poisson' }] });
    const meals = (id: string, g: number) =>
      ['breakfast', 'lunch', 'dinner'].map((slot) => ({
        meal_slot: slot,
        meal_label: null,
        items: [{ food_item_id: id, recipe_id: null, grams: g }],
      }));
    const fish = await toolbox.run('propose_nutrition_plan', {
      title: 'Plan',
      rationale: 'Test.',
      days: [day({ meals: meals(I.saumon, 100) })],
    });
    expect(fish.isError).toBe(true);
    const low = await toolbox.run('propose_nutrition_plan', {
      title: 'Plan',
      rationale: 'Test.',
      days: [day({ meals: meals(I.brocoli, 100) })],
    });
    expect(low.isError).toBe(true);
    expect(low.content).toMatch(/1200 kcal/);
  });

  it('date hors fenêtre et dates en double refusées', async () => {
    const { toolbox } = setup();
    const past = await toolbox.run('propose_nutrition_plan', {
      title: 'Plan',
      rationale: 'Test.',
      days: [day({ date: '2026-11-30', day_type_id: I.muscu })],
    });
    expect(past.isError).toBe(true);
    const dup = await toolbox.run('propose_nutrition_plan', {
      title: 'Plan',
      rationale: 'Test.',
      days: [day({ day_type_id: I.muscu }), day({ day_type_id: I.course })],
    });
    expect(dup.content).toMatch(/double/);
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

  it('réponse coupée par la limite de longueur : redemandée une fois, plus courte', async () => {
    const { r, events, model } = await run([
      { text: 'Pour ton déjeuner : du pou', stop: 'max_tokens' },
      { text: 'Réponse complète, plus courte.' },
    ]);
    expect(r.text).toBe('Réponse complète, plus courte.');
    expect(events.some((e) => e.type === 'reset')).toBe(true);
    const sys = model.requests[1]!.messages.filter((m) => m.role === 'system');
    expect(JSON.stringify(sys)).toContain('coupée par la limite de longueur');
  });

  it('dernier appel permis : réponse obligatoire, sans outil', async () => {
    const s = setup();
    const model = scriptedModel([
      { tools: [{ name: 'get_nutrition_targets', input: { date: FIX.today } }] },
      { text: 'Il te reste 1 851 kcal.' },
    ]);
    const r = await runCoachTurn({
      model,
      toolbox: s.toolbox,
      history: [],
      userMessage: 'Il me reste combien ?',
      context: turnContext(FIX.today, {}),
      effort: 'medium',
      maxModelCalls: 2,
      emit: () => undefined,
    });
    expect(r.text).not.toMatch(/pas pu terminer/);
    expect(model.requests[0]!.noTools).toBeUndefined();
    expect(model.requests[1]!.noTools).toBe(true);
    expect(JSON.stringify(model.requests[1]!.messages.at(-1))).toContain('sans appeler d’outil');
  });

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

  it('cache : profil et mémoire dans le préfixe stable, lectures du jour en fin de requête', async () => {
    const s = setup();
    const model = scriptedModel([{ text: 'Bonjour !' }]);
    await runCoachTurn({
      model,
      toolbox: s.toolbox,
      history: [],
      userMessage: 'Salut',
      context: turnContext(FIX.today, {}),
      prefetch: ['get_user_profile', 'get_coach_memory', 'get_nutrition_library'],
      effort: 'medium',
      emit: () => undefined,
    });
    const req = model.requests[0]!;
    expect(req.stableContext).toContain('<get_user_profile>');
    expect(req.stableContext).toContain('<get_coach_memory>');
    expect(req.stableContext).not.toContain('get_nutrition_library');
    const tail = req.messages.at(-1);
    expect(tail?.role === 'system' && tail.text).toContain('<get_nutrition_library>');
    expect(tail?.role === 'system' && tail.text).not.toContain('<get_user_profile>');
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

describe('coach repas : get_meal_analysis', () => {
  const T0 = '2026-11-30T08:00:00Z';
  const plan = [
    {
      day: {
        id: 'pd0',
        user_id: 'u',
        local_date: FIX.today,
        day_type_id: null,
        template_id: null,
        notes: null,
        created_at: T0,
        updated_at: T0,
      },
      items: [
        {
          id: 'pi-l1',
          plan_day_id: 'pd0',
          meal_slot: 'lunch',
          meal_label: null,
          food_item_id: I.poulet,
          recipe_id: null,
          grams: 150,
          position: 1,
        },
        {
          id: 'pi-l2',
          plan_day_id: 'pd0',
          meal_slot: 'lunch',
          meal_label: null,
          food_item_id: I.riz,
          recipe_id: null,
          grams: 200,
          position: 2,
        },
      ],
    },
  ] as unknown as PlanDay[];

  function mealSetup(localTime: string | null) {
    return createToolbox({
      data: createFixtureData({ plan }),
      today: FIX.today,
      localTime,
      saveProposal: async () => '90000000-0000-4000-8000-000000000001',
    });
  }

  it('analyse le repas noté, la cible et le plan du prochain repas, les aliments habituels', async () => {
    const out = await mealSetup('11:00').run('get_meal_analysis', {});
    expect(out.isError).toBe(false);
    const j = JSON.parse(out.content);
    expect(j.last_logged_meal).toMatchObject({
      meal_slot: 'breakfast',
      meal_name: 'petit-déjeuner',
    });
    const breakfast = j.meals.find((m: { meal_slot: string }) => m.meal_slot === 'breakfast');
    expect(breakfast.status).toBe('logged');
    expect(breakfast.logged.items).toHaveLength(2);
    expect(breakfast.meal_targets.energy_kcal).toBeGreaterThan(0);
    expect(breakfast.vs_meal_target[0]).toMatchObject({ key: 'energy_kcal' });
    expect(breakfast.score.level).toMatch(/green|yellow|orange|red/);
    // Prochain repas : le déjeuner, avec le plan (poulet 150 g, riz 200 g) et une cible.
    expect(j.next_meal.meal_slot).toBe('lunch');
    expect(j.next_meal.plan.items.map((i: { grams: number }) => i.grams)).toEqual([150, 200]);
    expect(j.next_meal.targets.energy_kcal).toBeGreaterThan(0);
    expect(j.upcoming_meals.map((m: { meal_slot: string }) => m.meal_slot)).toEqual([
      'lunch',
      'snack',
      'dinner',
    ]);
    // Stratégie du plan : plusieurs niveaux de glucides = carb cycling ; repères du jour bas.
    expect(j.nutrition_strategy.kind).toBe('carb_cycling');
    expect(j.nutrition_strategy.today_rules).toMatch(/bas en glucides/);
    expect(j.nutrition_strategy.coming_days).toHaveLength(2);
    // Séance de musculation prévue aujourd'hui sur un type « Repos » : le moteur le signale.
    expect(j.nutrition_strategy.suggested_day_type).toMatchObject({
      name: 'Musculation',
      differs_from_today: true,
    });
    expect(j.nutrition_strategy.day_types.find((t: { today: boolean }) => t.today).name).toBe(
      'Repos',
    );
    // Aliments habituels des 21 derniers jours, réutilisables dans une proposition.
    expect(j.usual_foods.length).toBeGreaterThan(5);
    expect(j.usual_foods[0]).toMatchObject({ times_logged: 5 });
  });

  it('l’heure passe les repas déjà dépassés ; les aliments habituels sont proposables', async () => {
    const toolbox = mealSetup('16:00');
    const j = JSON.parse((await toolbox.run('get_meal_analysis', {})).content);
    expect(j.next_meal.meal_slot).toBe('snack');
    const id = j.usual_foods.find((f: { name: string }) => /amande/i.test(f.name)).food_item_id;
    const calc = await toolbox.run('calculate_nutrition_summary', {
      items: [{ food_item_id: id, recipe_id: null, grams: 30 }],
    });
    expect(calc.isError).toBe(false);
  });
});
