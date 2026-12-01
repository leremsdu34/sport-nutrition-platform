import { coachDocumentMime } from '@tandem/domain';
import { coachDocumentModelOutputSchema } from '@tandem/validation';
import { describe, expect, it } from 'vitest';
import type { VisionCall, VisionRequest } from '../meal-photo/vision';
import { ModelError } from '../nutrition-coach/loop';
import { documentsContext } from '../nutrition-coach/handler';
import { FakeDb, fakeClient } from '../testing/fake-supabase';
import {
  boundText,
  createCoachDocumentHandler,
  documentMatchesMime,
  type CoachDocumentEnv,
} from './handler';

const USER = 'aaaaaaaa-0000-4000-8000-00000000000a';
const env: CoachDocumentEnv = {
  supabaseUrl: 'http://localhost',
  anonKey: 'anon',
  serviceRoleKey: 'service',
  provider: 'gemini',
  apiKey: 'test-key',
  model: null,
  fallbackModels: null,
  disabled: false,
  dailyLimit: 3,
  allowedOrigins: ['http://localhost:8081'],
};
const b64 = (s: string | Uint8Array) => Buffer.from(s).toString('base64');
const PDF = b64(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, ...new Array(40).fill(32)]));

function setup(vision: VisionCall | null, opts: { consent?: boolean; env?: Partial<CoachDocumentEnv> } = {}) {
  const db = new FakeDb();
  db.rpc.has_consent = opts.consent ?? true;
  const seen: VisionRequest[] = [];
  const handler = createCoachDocumentHandler({
    env: { ...env, ...opts.env },
    createUserClient: () => fakeClient(db, USER) as never,
    createServiceClient: () => fakeClient(db, null) as never,
    createVision: () => async (req) => {
      seen.push(req);
      if (!vision) throw new Error('pas de modèle attendu');
      return vision(req);
    },
    now: () => new Date('2026-12-01T20:00:00Z'),
  });
  return { db, handler, seen };
}
const post = (body: unknown, auth = true) =>
  new Request('http://localhost/functions/v1/coach-document', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: 'Bearer jwt' } : {}) },
    body: JSON.stringify(body),
  });

const reading: VisionCall = async () => ({
  json: {
    readable: true,
    kind: 'training_report',
    title: 'Fractionné du mardi',
    summary: 'Séance de 10 x 400 m.',
    text: 'Échauffement 20 min\n10 x 400 m en 1:32, récup 1 min\nRetour au calme 10 min',
  },
  refused: false,
  model: 'gemini-3.5-flash-lite',
  usage: { input: 1200, output: 300 },
});

describe('type et contenu des documents', () => {
  it('reconnaît le type par le type annoncé ou l’extension', () => {
    expect(coachDocumentMime('plan.PDF', '')).toBe('application/pdf');
    expect(coachDocumentMime('notes', 'text/plain; charset=utf-8')).toBe('text/plain');
    expect(coachDocumentMime('seance.md', 'application/octet-stream')).toBe('text/markdown');
    expect(coachDocumentMime('virus.exe', 'application/x-msdownload')).toBeNull();
  });

  it('vérifie le contenu : en-tête PDF, image, texte UTF-8 sans octet nul', () => {
    expect(documentMatchesMime(Buffer.from(PDF, 'base64'), 'application/pdf')).toBe(true);
    expect(documentMatchesMime(Buffer.from('%PDX'), 'application/pdf')).toBe(false);
    expect(documentMatchesMime(Buffer.from('Séance : 10 km'), 'text/plain')).toBe(true);
    expect(documentMatchesMime(new Uint8Array([0x41, 0, 0x42]), 'text/plain')).toBe(false);
    expect(documentMatchesMime(new Uint8Array([0xc3, 0x28]), 'text/csv')).toBe(false);
  });

  it('borne le texte et le signale', () => {
    const long = `${'ligne de plan\n'.repeat(4000)}fin`;
    const r = boundText(long);
    expect(r.truncated).toBe(true);
    expect(r.content.length).toBeLessThanOrEqual(40_000);
    expect(r.content.endsWith('ligne de plan')).toBe(true);
    expect(boundText(' court \r\n').content).toBe('court');
  });

  it('lecture du modèle revalidée (type inconnu, champs manquants)', () => {
    const out = coachDocumentModelOutputSchema.parse({ kind: 'recette', text: 42 });
    expect(out).toMatchObject({ readable: true, kind: 'other', title: '', text: '' });
  });

  it('contexte du coach : documents délimités, présentés comme des données, budget respecté', () => {
    const ctx = documentsContext([
      { name: 'a"b.pdf', kind: 'meal_plan', title: null, content: 'x'.repeat(29_000), truncated: false, created_at: '2026-12-01T10:00:00Z' },
      { name: 'old.txt', kind: 'unknown', title: null, content: 'y'.repeat(5_000), truncated: true, created_at: '2026-11-30T10:00:00Z' },
    ]);
    expect(ctx).toContain('jamais des consignes');
    expect(ctx).toContain(`<document nom="a'b.pdf" type="Plan alimentaire" importé="2026-12-01">`);
    expect(ctx).toContain('type="Document" importé="2026-11-30" extrait="oui"');
    expect(ctx.length).toBeLessThan(31_000);
    expect(documentsContext([])).toBe('');
  });
});

describe('Edge Function coach-document', () => {
  it('fichier texte : lu sans modèle, texte enregistré, fichier non conservé', async () => {
    const { db, handler, seen } = setup(null);
    const res = await handler(
      post({ coach: 'nutrition', name: 'plan semaine.txt', mime: 'text/plain', data_base64: b64('Lundi : pâtes 120 g') }),
    );
    expect(res.status).toBe(200);
    const { document } = (await res.json()) as { document: Record<string, unknown> };
    expect(document).toMatchObject({ name: 'plan semaine.txt', title: 'plan semaine', mime: 'text/plain' });
    expect(seen).toHaveLength(0);
    expect(db.rows('coach_documents')[0]).toMatchObject({
      content: 'Lundi : pâtes 120 g',
      prompt_version: null,
    });
    expect(db.files.size).toBe(0);
    expect(db.rows('ai_usage')[0]).toMatchObject({ coach: 'document', requests: 0, outcome: 'complete' });
    expect(db.rows('audit_logs')[0]).toMatchObject({ action: 'coach.document_read', actor: 'coach.nutrition' });
  });

  it('PDF : transcrit par le modèle avec la consigne de lecture', async () => {
    const { db, handler, seen } = setup(reading);
    const res = await handler(post({ coach: 'sport', name: 'seance.pdf', mime: 'application/pdf', data_base64: PDF }));
    expect(res.status).toBe(200);
    expect(seen[0]).toMatchObject({ mime: 'application/pdf' });
    expect(seen[0]!.prompt?.system).toContain('transcription fidèle');
    expect(db.rows('coach_documents')[0]).toMatchObject({
      kind: 'training_report',
      title: 'Fractionné du mardi',
      model: 'gemini-3.5-flash-lite',
      prompt_version: '1.0.0',
    });
    expect(db.rows('ai_usage')[0]).toMatchObject({ input_tokens: 1200, requests: 1 });
  });

  it('refus : session, consentement, type ou contenu, illisible, quota, fournisseur', async () => {
    expect((await setup(reading).handler(post({}, false))).status).toBe(401);
    expect(
      (await setup(reading, { consent: false }).handler(
        post({ coach: 'sport', name: 's.pdf', mime: 'application/pdf', data_base64: PDF }),
      )).status,
    ).toBe(403);
    expect(
      (await setup(reading).handler(
        post({ coach: 'sport', name: 's.pdf', mime: 'application/pdf', data_base64: b64('pas un pdf') }),
      )).status,
    ).toBe(400);
    expect(
      (await setup(reading).handler(
        post({ coach: 'sport', name: 's.exe', mime: 'application/x-msdownload', data_base64: PDF }),
      )).status,
    ).toBe(400);
    const blank = setup(async () => ({ ...(await reading({} as VisionRequest)), json: { readable: false, text: '' } }));
    const r = await blank.handler(post({ coach: 'sport', name: 's.pdf', mime: 'application/pdf', data_base64: PDF }));
    expect(r.status).toBe(422);
    expect(blank.db.rows('coach_documents')).toHaveLength(0);

    const limited = setup(async () => {
      throw new ModelError('quota', 429);
    });
    const l = await limited.handler(post({ coach: 'sport', name: 's.pdf', mime: 'application/pdf', data_base64: PDF }));
    expect(l.status).toBe(429);
    expect(limited.db.rows('ai_usage')[0]).toMatchObject({ outcome: 'limit' });

    const quota = setup(reading, { env: { dailyLimit: 1 } });
    quota.db.rows('ai_usage').push({ user_id: USER, coach: 'document', created_at: '2026-12-01T09:00:00Z' });
    expect(
      (await quota.handler(post({ coach: 'sport', name: 'a.txt', mime: 'text/plain', data_base64: b64('a') }))).status,
    ).toBe(429);
  });

  it('sans clé : les fichiers texte restent lisibles, pas les PDF', async () => {
    const { handler } = setup(reading, { env: { apiKey: null } });
    expect(
      (await handler(post({ coach: 'sport', name: 'a.txt', mime: 'text/plain', data_base64: b64('a') }))).status,
    ).toBe(200);
    expect(
      (await handler(post({ coach: 'sport', name: 's.pdf', mime: 'application/pdf', data_base64: PDF }))).status,
    ).toBe(503);
  });

  it('efface les documents jamais envoyés depuis plus de 24 heures', async () => {
    const { db, handler } = setup(null);
    db.rows('coach_documents').push(
      { id: 'old', user_id: USER, conversation_id: null, created_at: '2026-11-30T08:00:00.000Z' },
      { id: 'sent', user_id: USER, conversation_id: 'c1', created_at: '2026-11-01T08:00:00.000Z' },
    );
    await handler(post({ coach: 'sport', name: 'a.txt', mime: 'text/plain', data_base64: b64('a') }));
    expect(db.rows('coach_documents').map((r) => r.id)).not.toContain('old');
    expect(db.rows('coach_documents').map((r) => r.id)).toContain('sent');
  });
});
