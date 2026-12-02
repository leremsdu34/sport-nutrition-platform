import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { FakeDb, fakeClient } from '../testing/fake-supabase';
import { createMaintenanceHandler, maintenanceEnvFrom } from './handler';

const TOKEN = 'a'.repeat(64);
const NOW = new Date('2026-12-02T03:15:00Z');
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();

function setup(opts: { batchSize?: number; maxBatches?: number; disabled?: boolean } = {}) {
  const db = new FakeDb();
  const base = fakeClient(db, null);
  const client = {
    ...base,
    rpc: async (name: string, args: { p_token: string }) => ({
      data: name === 'verify_maintenance_token' && args.p_token === TOKEN,
      error: null,
    }),
  };
  const handler = createMaintenanceHandler({
    env: { ...maintenanceEnvFrom(() => undefined), disabled: opts.disabled ?? false },
    createServiceClient: () => client as unknown as SupabaseClient,
    now: () => NOW,
    batchSize: opts.batchSize,
    maxBatches: opts.maxBatches,
  });
  const photo = (id: string, created: string, keep = false) => {
    const path = `u1/${id}.jpg`;
    db.files.set(`meal-photos/${path}`, 10);
    db.rows('meal_photo_analyses').push({
      id,
      user_id: 'u1',
      photo_path: path,
      keep_photo: keep,
      created_at: created,
      photo_deleted_at: null,
    });
  };
  const call = (token: string | null = TOKEN) =>
    handler(
      new Request('http://x/functions/v1/maintenance', {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: '{}',
      }),
    );
  return { db, photo, call };
}

describe('Edge Function maintenance', () => {
  it('refuse un appel sans le jeton du Vault', async () => {
    const { db, photo, call } = setup();
    photo('p1', daysAgo(40));
    expect((await call(null)).status).toBe(401);
    expect((await call('b'.repeat(64))).status).toBe(401);
    expect(db.files.size).toBe(1);
  });

  it('supprime les photos de plus de 30 jours non gardées, et seulement elles', async () => {
    const { db, photo, call } = setup();
    photo('vieille', daysAgo(31));
    photo('gardee', daysAgo(60), true);
    photo('recente', daysAgo(10));
    const res = await call();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ photos_deleted: 1, more: false });
    expect([...db.files.keys()].sort()).toEqual([
      'meal-photos/u1/gardee.jpg',
      'meal-photos/u1/recente.jpg',
    ]);
    const vieille = db.rows('meal_photo_analyses').find((r) => r.id === 'vieille');
    expect(vieille).toMatchObject({ photo_path: null, photo_deleted_at: NOW.toISOString() });
  });

  it('traite par lots et signale ce qui reste pour le lendemain', async () => {
    const { db, photo, call } = setup({ batchSize: 2, maxBatches: 2 });
    for (let i = 0; i < 5; i++) photo(`p${i}`, daysAgo(40 + i));
    expect(await (await call()).json()).toEqual({ photos_deleted: 4, more: true });
    expect(db.files.size).toBe(1);
    expect(await (await call()).json()).toEqual({ photos_deleted: 1, more: false });
  });

  it('MAINTENANCE_DISABLED coupe la purge', async () => {
    const { db, photo, call } = setup({ disabled: true });
    photo('p1', daysAgo(40));
    expect(await (await call()).json()).toEqual({ disabled: true });
    expect(db.files.size).toBe(1);
  });
});
