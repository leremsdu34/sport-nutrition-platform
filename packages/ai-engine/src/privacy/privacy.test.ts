import { describe, expect, it } from 'vitest';
import { createPrivacyHandler, privacyEnvFrom, type AccountEraser } from './handler';

const NOW = new Date('2026-12-02T21:00:00Z');
const minutesAgo = (n: number) => new Date(NOW.getTime() - n * 60_000).toISOString();

function setup(
  opts: { lastSignIn?: string | null; failDelete?: boolean; disabled?: boolean } = {},
) {
  const calls: string[] = [];
  const eraser: AccountEraser = {
    openRequest: async (id) => {
      calls.push(`open:${id}`);
      return 'req-1';
    },
    failRequest: async (id) => {
      calls.push(`fail:${id}`);
    },
    removeFiles: async (id) => {
      calls.push(`files:${id}`);
      return 3;
    },
    deleteUser: async (id) => {
      if (opts.failDelete) throw Object.assign(new Error('boom'), { code: '23503' });
      calls.push(`delete:${id}`);
    },
    logDeleted: async (m) => {
      calls.push(`log:${JSON.stringify(m)}`);
    },
  };
  const handler = createPrivacyHandler({
    env: { ...privacyEnvFrom(() => undefined), disabled: opts.disabled ?? false },
    getCaller: async (auth) =>
      auth === 'Bearer good'
        ? {
            id: 'u1',
            lastSignInAt: opts.lastSignIn === undefined ? minutesAgo(2) : opts.lastSignIn,
          }
        : null,
    createEraser: () => eraser,
    now: () => NOW,
  });
  const call = (body: unknown, auth: string | null = 'Bearer good') =>
    handler(
      new Request('http://x/functions/v1/privacy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: auth } : {}) },
        body: JSON.stringify(body),
      }),
    );
  return { calls, call };
}

const ok = { action: 'delete_account', confirm: 'SUPPRIMER' };
const code = async (r: Response) => ((await r.json()) as { error?: { code: string } }).error?.code;

describe('Edge Function privacy : suppression du compte', () => {
  it('refuse sans session valide', async () => {
    const { calls, call } = setup();
    expect((await call(ok, null)).status).toBe(401);
    expect((await call(ok, 'Bearer bad')).status).toBe(401);
    expect(calls).toEqual([]);
  });

  it('exige la phrase de confirmation exacte', async () => {
    const { calls, call } = setup();
    const r = await call({ action: 'delete_account', confirm: 'supprimer' });
    expect(r.status).toBe(400);
    expect(await code(r)).toBe('VALIDATION_ERROR');
    expect((await call({ action: 'autre', confirm: 'SUPPRIMER' })).status).toBe(400);
    expect(calls).toEqual([]);
  });

  it('exige une connexion récente (mot de passe redonné)', async () => {
    for (const lastSignIn of [minutesAgo(30), null]) {
      const { calls, call } = setup({ lastSignIn });
      const r = await call(ok);
      expect(r.status).toBe(403);
      expect(await code(r)).toBe('REAUTHENTICATION_REQUIRED');
      expect(calls).toEqual([]);
    }
  });

  it('trace la demande, efface les fichiers puis le compte, et journalise sans identifiant', async () => {
    const { calls, call } = setup();
    const r = await call(ok);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ deleted: true });
    expect(calls).toEqual(['open:u1', 'files:u1', 'delete:u1', 'log:{"files_deleted":3}']);
  });

  it('en cas d’échec, marque la demande en échec et ne prétend pas avoir supprimé', async () => {
    const { calls, call } = setup({ failDelete: true });
    const r = await call(ok);
    expect(r.status).toBe(500);
    expect(await code(r)).toBe('INTERNAL_ERROR');
    expect(calls).toEqual(['open:u1', 'files:u1', 'fail:req-1']);
  });

  it('interrupteur PRIVACY_DISABLED', async () => {
    const { calls, call } = setup({ disabled: true });
    expect((await call(ok)).status).toBe(503);
    expect(calls).toEqual([]);
  });
});
