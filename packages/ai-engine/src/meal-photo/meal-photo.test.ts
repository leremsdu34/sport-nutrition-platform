import type { FoodItemRow } from '@tandem/api-client';
import { quantityChoices, type MealPhotoItem } from '@tandem/domain';
import type { OffFood } from '@tandem/integrations';
import { mealPhotoModelOutputSchema } from '@tandem/validation';
import { describe, expect, it } from 'vitest';
import { ModelError } from '../nutrition-coach/loop';
import { FakeDb, fakeClient } from '../testing/fake-supabase';
import { createMealPhotoHandler, imageMatchesMime, type MealPhotoEnv } from './handler';
import { matchItems } from './match';
import { extractJson, createGeminiVision, type VisionCall } from './vision';

const USER = 'aaaaaaaa-0000-4000-8000-00000000000a';
const ID = 'f1000000-0000-4000-8000-000000000001';

function food(id: string, name: string, over: Partial<FoodItemRow> = {}): FoodItemRow {
  return {
    id,
    owner_user_id: null,
    source_code: 'ciqual',
    source_version: null,
    external_id: id,
    barcode: null,
    name,
    brand: null,
    category: null,
    basis: 'g',
    density_g_per_ml: null,
    data_quality: 'measured',
    confidence: 1,
    imported_at: null,
    search_text: name.toLowerCase(),
    created_at: '',
    updated_at: '',
    energy_kcal: 100,
    protein_g: 1,
    carbs_g: 1,
    sugars_g: 0,
    fat_g: 1,
    sat_fat_g: 0,
    fiber_g: 0,
    salt_g: 0,
    alcohol_g: 0,
    micros: {},
    ...over,
  };
}

const RIZ = food('10000000-0000-4000-8000-000000000001', 'Riz blanc, cuit');
const RIZ2 = food('10000000-0000-4000-8000-000000000002', 'Riz complet, cuit');
const POULET = food('10000000-0000-4000-8000-000000000003', 'Poulet, filet, grillé');
const MON_YAOURT = food('10000000-0000-4000-8000-000000000004', 'Yaourt nature', {
  owner_user_id: USER,
  source_code: 'off',
  brand: 'Danone',
  barcode: '3033490004521',
});
const CATALOG: Record<string, FoodItemRow[]> = {
  'riz blanc cuit': [RIZ],
  riz: [RIZ, RIZ2],
  'filet de poulet grille': [POULET],
  yaourt: [MON_YAOURT],
};
const search = async (q: string) =>
  CATALOG[q.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()] ?? [];

const OFF_NUTELLA: OffFood = {
  barcode: '3017620422003',
  name: 'Nutella',
  brand: 'Ferrero',
  basis: 'g',
  nutrients: {
    energy_kcal: 539,
    protein_g: 6.3,
    carbs_g: 57.5,
    sugars_g: 56.3,
    fat_g: 30.9,
    sat_fat_g: 10.6,
    fiber_g: null,
    salt_g: 0.107,
    alcohol_g: null,
    micros: {},
  },
  serving: null,
  missing: [],
  perServingOnly: false,
  lastModified: null,
};

const modelItem = (over: Record<string, unknown> = {}) => ({
  name: 'riz blanc',
  search_terms: ['riz blanc cuit', 'riz'],
  grams: 180,
  grams_low: 140,
  grams_high: 220,
  confidence: 0.9,
  packaged: false,
  brand: null,
  ...over,
});

describe('sortie du modèle', () => {
  it('borne les valeurs, corrige la fourchette et ignore les éléments invalides', () => {
    const out = mealPhotoModelOutputSchema.parse({
      is_food: true,
      description: 'Assiette de riz',
      items: [
        modelItem({ grams: 5000, grams_low: 6000, grams_high: 10, confidence: 3 }),
        { name: '' },
        'texte',
        modelItem({ grams: '120,5', grams_low: null, grams_high: undefined, search_terms: 'riz' }),
      ],
      questions: ['Y a-t-il de la sauce ?', '', 'Q2', 'Q3', 'Q4'],
    });
    expect(out.items).toHaveLength(2);
    expect(out.items[0]).toMatchObject({ grams: 2000, grams_low: 2000, grams_high: 2000, confidence: 1 });
    expect(out.items[1]).toMatchObject({ grams: 120.5, grams_low: 84, grams_high: 157, search_terms: [] });
    expect(out.questions).toEqual(['Y a-t-il de la sauce ?', 'Q2', 'Q3']);
  });

  it('accepte une réponse vide ou mal formée sans planter', () => {
    expect(mealPhotoModelOutputSchema.parse({}).items).toEqual([]);
    expect(extractJson('```json\n{"is_food": false}\n```')).toEqual({ is_food: false });
    expect(extractJson('pas de json')).toBeNull();
  });

  it('propose des quantités en un geste autour de l’estimation', () => {
    expect(quantityChoices({ grams: 180, grams_low: 140, grams_high: 220 })).toEqual([90, 140, 180, 220, 270]);
    expect(quantityChoices({ grams: 12, grams_low: 8, grams_high: 15 })).toEqual([5, 10, 15, 20]);
  });
});

describe('correspondance avec la base', () => {
  it('cherche chaque terme, du plus précis au plus général, sans doublon', async () => {
    const [item] = await matchItems(mealPhotoModelOutputSchema.parse({ items: [modelItem()] }).items, {
      search,
    });
    expect(item!.candidates.map((c) => c.kind === 'food' && c.food_item_id)).toEqual([RIZ.id, RIZ2.id]);
    expect(item).toMatchObject({ label: 'riz blanc', grams: 180, grams_low: 140, grams_high: 220 });
  });

  it('produit emballé : Open Food Facts en tête, une requête par photo au plus', async () => {
    let offCalls = 0;
    const items = mealPhotoModelOutputSchema.parse({
      items: [
        modelItem({ name: 'pâte à tartiner', search_terms: ['pate a tartiner'], packaged: true, brand: 'Ferrero' }),
        modelItem({ name: 'biscuit', search_terms: ['biscuit'], packaged: true, brand: 'LU' }),
      ],
    }).items;
    const out = await matchItems(items, {
      search,
      searchOff: async (q) => {
        offCalls += 1;
        expect(q).toBe('Ferrero pâte à tartiner');
        return [OFF_NUTELLA];
      },
      maxOffQueries: 1,
    });
    expect(offCalls).toBe(1);
    expect(out[0]!.candidates[0]).toMatchObject({ kind: 'off', barcode: OFF_NUTELLA.barcode, name: 'Nutella' });
    expect(out[1]!.candidates).toEqual([]);
  });

  it('produit déjà dans tes aliments : pas de requête Open Food Facts', async () => {
    const out = await matchItems(
      mealPhotoModelOutputSchema.parse({
        items: [modelItem({ name: 'yaourt', search_terms: ['yaourt'], packaged: true, brand: 'Danone' })],
      }).items,
      {
        search,
        searchOff: async () => {
          throw new Error('ne doit pas être appelé');
        },
      },
    );
    expect(out[0]!.candidates[0]).toMatchObject({ kind: 'food', food_item_id: MON_YAOURT.id });
  });
});

describe('Gemini (vision)', () => {
  it('envoie l’image et le schéma, puis bascule sur le modèle de repli si surchargé', async () => {
    const calls: { url: string; body: Record<string, unknown> }[] = [];
    const fetchMock = (async (url: string, init: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init.body)) as Record<string, unknown> });
      if (url.includes('flash-lite')) return new Response(JSON.stringify({ error: { message: 'overloaded' } }), { status: 503 });
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify({ is_food: true, items: [modelItem()] }) }] }, finishReason: 'STOP' }],
          usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 150 },
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;
    const vision = createGeminiVision('k', { fetch: fetchMock, retryDelayMs: 0 });
    const res = await vision({ imageBase64: 'AAAA', mime: 'image/jpeg' });
    expect(calls.map((c) => c.url.split('/models/')[1])).toEqual([
      'gemini-flash-lite-latest:generateContent',
      'gemini-flash-lite-latest:generateContent',
      'gemini-flash-latest:generateContent',
    ]);
    const body = calls[0]!.body as {
      contents: { parts: { inlineData?: { mimeType: string } }[] }[];
      generationConfig: { responseMimeType: string; responseSchema: { type: string } };
    };
    expect(body.contents[0]!.parts[0]!.inlineData?.mimeType).toBe('image/jpeg');
    expect(body.generationConfig.responseMimeType).toBe('application/json');
    expect(body.generationConfig.responseSchema.type).toBe('OBJECT');
    expect(res.usage).toEqual({ input: 1000, output: 150 });
    expect((res.json as { items: unknown[] }).items).toHaveLength(1);
  });

  it('signale un quota atteint (429) après le dernier modèle', async () => {
    const fetchMock = (async () => new Response('{}', { status: 429 })) as unknown as typeof fetch;
    const vision = createGeminiVision('k', { fetch: fetchMock, retryDelayMs: 0 });
    await expect(vision({ imageBase64: 'AAAA', mime: 'image/jpeg' })).rejects.toMatchObject({ status: 429 });
  });
});

// ---------- Requête HTTP ----------
const env: MealPhotoEnv = {
  supabaseUrl: 'http://localhost',
  anonKey: 'anon',
  serviceRoleKey: 'service',
  provider: 'gemini',
  apiKey: 'test-key',
  model: null,
  fallbackModels: null,
  disabled: false,
  dailyLimit: 2,
  allowedOrigins: ['http://localhost:8081'],
};
// JPEG minimal (en-tête FF D8 FF) encodé en base64, plus de 100 caractères.
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...new Array(120).fill(7)]).toString('base64');
const PNG_AS_JPEG = Buffer.from([0x89, 0x50, 0x4e, 0x47, ...new Array(120).fill(7)]).toString('base64');

function setup(vision: VisionCall, opts: { consent?: boolean; env?: Partial<MealPhotoEnv> } = {}) {
  const db = new FakeDb();
  db.rpc.has_consent = opts.consent ?? true;
  const handler = createMealPhotoHandler({
    env: { ...env, ...opts.env },
    createUserClient: () => fakeClient(db, USER) as never,
    createServiceClient: () => fakeClient(db, null) as never,
    createVision: () => vision,
    searchFoods: (_c, q) => search(q),
    searchOff: async () => [OFF_NUTELLA],
    now: () => new Date('2026-12-01T12:00:00Z'),
    newId: () => ID,
  });
  return { db, handler };
}

const okVision: VisionCall = async () => ({
  json: {
    is_food: true,
    description: 'Riz et poulet',
    items: [modelItem(), modelItem({ name: 'filet de poulet grillé', search_terms: ['filet de poulet grillé'], grams: 120 })],
    questions: ['Y a-t-il de l’huile ?'],
  },
  refused: false,
  model: 'gemini-flash-lite-latest',
  usage: { input: 900, output: 200 },
});

const post = (body: unknown, auth = true) =>
  new Request('http://localhost/functions/v1/meal-photo', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: 'Bearer jwt' } : {}) },
    body: JSON.stringify(body),
  });
const request = (over: Record<string, unknown> = {}) => ({
  image_base64: JPEG,
  mime: 'image/jpeg',
  local_date: '2026-12-01',
  meal_slot: 'lunch',
  ...over,
});

describe('Edge Function meal-photo', () => {
  it('analyse, rapproche de la base et enregistre une analyse en attente, sans rien au journal', async () => {
    const { db, handler } = setup(okVision);
    const res = await handler(post(request()));
    expect(res.status).toBe(200);
    const { analysis } = (await res.json()) as { analysis: { id: string; status?: string; items: MealPhotoItem[]; photo_path: string } };
    expect(analysis.id).toBe(ID);
    expect(analysis.photo_path).toBe(`${USER}/${ID}.jpg`);
    expect(analysis.items.map((i) => i.candidates[0])).toMatchObject([
      { kind: 'food', food_item_id: RIZ.id },
      { kind: 'food', food_item_id: POULET.id },
    ]);
    expect(db.files.has(`meal-photos/${USER}/${ID}.jpg`)).toBe(true);
    expect(db.rows('meal_photo_analyses')).toHaveLength(1);
    expect(db.rows('meal_photo_analyses')[0]).toMatchObject({ questions: ['Y a-t-il de l’huile ?'], prompt_version: '1.0.0' });
    expect(db.rows('food_entries')).toHaveLength(0);
    expect(db.rows('ai_usage')[0]).toMatchObject({ coach: 'photo', input_tokens: 900, outcome: 'complete' });
    expect(db.rows('audit_logs')[0]).toMatchObject({ action: 'meal_photo.analyzed', target: ID });
  });

  it('capture d’écran d’une autre appli : consigne de lecture, valeurs lues proposées en tête', async () => {
    let system = '';
    const screenVision: VisionCall = async (req) => {
      system = req.prompt?.system ?? '';
      return {
        json: {
          is_food: true,
          description: 'Petit-déjeuner noté dans une autre appli',
          items: [
            modelItem({ name: 'Pure Whey vanille', brand: 'Bulk', packaged: true, grams: 30, grams_low: 30, grams_high: 30,
              shown: { energy_kcal: 117, protein_g: 23.4, carbs_g: 1.8, fat_g: 1.8 } }),
            modelItem({ shown: null }),
          ],
          questions: [],
        },
        refused: false,
        model: 'gemini-flash-lite-latest',
        usage: { input: 900, output: 200 },
      };
    };
    const { db, handler } = setup(screenVision);
    const res = await handler(post(request({ mode: 'screenshot' })));
    expect(res.status).toBe(200);
    expect(system).toContain('capture d\'écran');
    const { analysis } = (await res.json()) as { analysis: { items: MealPhotoItem[] } };
    expect(analysis.items[0]?.candidates[0]).toMatchObject({
      kind: 'read',
      name: 'Pure Whey vanille',
      brand: 'Bulk',
      nutrients: { energy_kcal: 390, protein_g: 78, carbs_g: 6, fat_g: 6 },
    });
    expect(analysis.items[1]?.candidates[0]).toMatchObject({ kind: 'food', food_item_id: RIZ.id });
    expect(db.rows('meal_photo_analyses')[0]).toMatchObject({ prompt_version: 'screenshot-1.0.0' });
  });

  it('aliment introuvable : composition estimée pour 100 g, sans image, usage noté', async () => {
    let userText = '';
    let image: string | undefined = 'x';
    const estimateVision: VisionCall = async (req) => {
      userText = req.prompt?.userText ?? '';
      image = req.imageBase64;
      return {
        json: {
          is_food: true,
          name: 'Whey protéine vanille',
          brand: 'Bulk',
          basis: 'g',
          energy_kcal: 390,
          protein_g: 78,
          carbs_g: 6,
          sugars_g: 9,
          fat_g: 6,
          sat_fat_g: 3,
          fiber_g: null,
          salt_g: 0.3,
          portion_g: 30,
          confidence: 0.7,
        },
        refused: false,
        model: 'gemini-flash-lite-latest',
        usage: { input: 300, output: 100 },
      };
    };
    const { db, handler } = setup(estimateVision);
    const res = await handler(post({ kind: 'estimate', query: 'whey vanille bulk' }));
    expect(res.status).toBe(200);
    const { estimate } = (await res.json()) as { estimate: Record<string, unknown> };
    expect(estimate).toMatchObject({ name: 'Whey protéine vanille', brand: 'Bulk', energy_kcal: 390, sugars_g: 6, portion_g: 30 });
    expect(userText).toContain('« whey vanille bulk »');
    expect(image).toBeUndefined();
    expect(db.rows('ai_usage')[0]).toMatchObject({ coach: 'photo', prompt_version: 'estimate-1.0.0', outcome: 'complete' });
    expect(db.rows('meal_photo_analyses')).toHaveLength(0);
  });

  it('estimation : consentement « coach IA » requis, texte qui n’est pas un aliment refusé', async () => {
    const noConsent = setup(okVision, { consent: false });
    expect((await noConsent.handler(post({ kind: 'estimate', query: 'pomme' }))).status).toBe(403);
    const notFood: VisionCall = async () => ({
      json: { is_food: false, name: 'clavier', basis: 'g', energy_kcal: null, protein_g: null, carbs_g: null, fat_g: null, confidence: 0.9 },
      refused: false,
      model: 'm',
      usage: { input: 1, output: 1 },
    });
    const { handler } = setup(notFood);
    expect((await handler(post({ kind: 'estimate', query: 'clavier' }))).status).toBe(422);
    expect((await handler(post({ kind: 'estimate', query: 'x' }))).status).toBe(400);
  });

  it('demande le consentement « photos »', async () => {
    const { handler } = setup(okVision, { consent: false });
    const res = await handler(post(request()));
    expect(res.status).toBe(403);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('CONSENT_REQUIRED');
  });

  it('refuse une session absente, une image qui ne correspond pas à son type, un nom de prise hors « autre »', async () => {
    const { handler } = setup(okVision);
    expect((await handler(post(request(), false))).status).toBe(401);
    expect((await handler(post(request({ image_base64: PNG_AS_JPEG })))).status).toBe(400);
    expect((await handler(post(request({ meal_label: 'Goûter' })))).status).toBe(400);
    expect(imageMatchesMime(Buffer.from(PNG_AS_JPEG, 'base64'), 'image/png')).toBe(true);
  });

  it('coupé ou sans clé : indisponible', async () => {
    expect((await setup(okVision, { env: { disabled: true } }).handler(post(request()))).status).toBe(503);
    expect((await setup(okVision, { env: { apiKey: null } }).handler(post(request()))).status).toBe(503);
  });

  it('limite de photos du jour', async () => {
    const { db, handler } = setup(okVision);
    for (let i = 0; i < 2; i++) db.rows('ai_usage').push({ user_id: USER, coach: 'photo', created_at: '2026-12-01T08:00:00Z' });
    const res = await handler(post(request()));
    expect(res.status).toBe(429);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('DAILY_LIMIT');
  });

  it('quota du fournisseur atteint : photo supprimée, usage noté', async () => {
    const { db, handler } = setup(async () => {
      throw new ModelError('Gemini 429', 429);
    });
    const res = await handler(post(request()));
    expect(res.status).toBe(429);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('PROVIDER_LIMIT');
    expect(db.files.size).toBe(0);
    expect(db.rows('meal_photo_analyses')).toHaveLength(0);
    expect(db.rows('ai_usage')[0]).toMatchObject({ outcome: 'limit' });
  });

  it('refus ou réponse illisible du modèle : rien n’est conservé', async () => {
    const refused = setup(async () => ({ json: null, refused: true, model: 'm', usage: { input: 1, output: 0 } }));
    expect((await refused.handler(post(request()))).status).toBe(422);
    expect(refused.db.files.size).toBe(0);
    const garbage = setup(async () => ({ json: null, refused: false, model: 'm', usage: { input: 1, output: 0 } }));
    expect((await garbage.handler(post(request()))).status).toBe(502);
    expect(garbage.db.rows('meal_photo_analyses')).toHaveLength(0);
  });

  it('pas de nourriture : analyse vide (l’utilisateur peut ajouter à la main)', async () => {
    const { handler } = setup(async () => ({
      json: { is_food: false, description: 'Un clavier', items: [modelItem()], questions: ['?'] },
      refused: false,
      model: 'm',
      usage: { input: 1, output: 1 },
    }));
    const res = await handler(post(request()));
    const { analysis } = (await res.json()) as { analysis: { items: unknown[]; questions: string[] } };
    expect(analysis.items).toEqual([]);
    expect(analysis.questions).toEqual([]);
  });

  it('dépôt de la photo impossible : l’analyse continue sans photo', async () => {
    const { db, handler } = setup(okVision);
    db.uploadError = { message: 'bucket absent' };
    const res = await handler(post(request()));
    expect(res.status).toBe(200);
    expect(((await res.json()) as { analysis: { photo_path: string | null } }).analysis.photo_path).toBeNull();
  });

  it('supprime les photos de plus de 30 jours non gardées', async () => {
    const { db, handler } = setup(okVision);
    const old = (id: string, keep: boolean) => {
      const path = `${USER}/${id}.jpg`;
      db.files.set(`meal-photos/${path}`, 10);
      db.rows('meal_photo_analyses').push({
        id,
        user_id: USER,
        photo_path: path,
        keep_photo: keep,
        created_at: '2026-10-01T12:00:00Z',
      });
    };
    old('old-1', false);
    old('old-2', true);
    await handler(post(request()));
    expect(db.files.has(`meal-photos/${USER}/old-1.jpg`)).toBe(false);
    expect(db.files.has(`meal-photos/${USER}/old-2.jpg`)).toBe(true);
    expect(db.rows('meal_photo_analyses').find((r) => r.id === 'old-1')).toMatchObject({ photo_path: null });
  });
});
