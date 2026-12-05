import { describe, expect, it } from 'vitest';
import { LEGAL_DOCUMENT_VERSION } from '@tandem/domain';
import type { TandemClient } from './client';
import { createPrivacyService, legalAccepted, PrivacyRequestError } from './privacy';

function fakeClient(opts: {
  password?: string;
  fnStatus?: number;
  fnBody?: unknown;
  rpcCode?: string;
}) {
  const calls: string[] = [];
  const client = {
    auth: {
      signInWithPassword: async ({ password }: { password: string }) => {
        calls.push('signIn');
        return { error: password === (opts.password ?? 'bon') ? null : { message: 'Invalid' } };
      },
      signOut: async ({ scope }: { scope: string }) => {
        calls.push(`signOut:${scope}`);
        return { error: null };
      },
    },
    functions: {
      invoke: async (name: string, { body }: { body: unknown }) => {
        calls.push(`invoke:${name}:${JSON.stringify(body)}`);
        if ((opts.fnStatus ?? 200) === 200) return { data: { deleted: true }, error: null };
        return {
          data: null,
          error: {
            context: new Response(JSON.stringify(opts.fnBody), { status: opts.fnStatus ?? 500 }),
          },
        };
      },
    },
    rpc: async () =>
      opts.rpcCode
        ? { data: null, error: { code: opts.rpcCode, message: 'x' } }
        : { data: { format_version: 1 }, error: null },
  };
  return { client: client as unknown as TandemClient, calls };
}

const input = { email: 'a@test.local', password: 'bon', confirm: 'SUPPRIMER' };

describe('PrivacyService', () => {
  it('documents légaux : les deux, version courante, accordés', () => {
    const c = (
      consent_type: string,
      granted = true,
      document_version = LEGAL_DOCUMENT_VERSION,
    ) => ({
      consent_type,
      granted,
      document_version,
    });
    expect(legalAccepted([c('terms'), c('privacy_policy')])).toBe(true);
    expect(legalAccepted([c('terms')])).toBe(false);
    expect(legalAccepted([c('terms'), c('privacy_policy', false)])).toBe(false);
    expect(legalAccepted([c('terms'), c('privacy_policy', true, '0.9')])).toBe(false);
  });

  it('suppression : mot de passe revérifié, puis fonction serveur, puis session oubliée', async () => {
    const { client, calls } = fakeClient({});
    await createPrivacyService(client).deleteAccount(input);
    expect(calls).toEqual([
      'signIn',
      'invoke:privacy:{"action":"delete_account","confirm":"SUPPRIMER"}',
      'signOut:local',
    ]);
  });

  it('suppression : rien n’est envoyé sans la phrase ou avec un mauvais mot de passe', async () => {
    const a = fakeClient({});
    await expect(
      createPrivacyService(a.client).deleteAccount({ ...input, confirm: 'oui' }),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    expect(a.calls).toEqual([]);
    const b = fakeClient({ password: 'autre' });
    await expect(createPrivacyService(b.client).deleteAccount(input)).rejects.toMatchObject({
      code: 'WRONG_PASSWORD',
    });
    expect(b.calls).toEqual(['signIn']);
  });

  it('suppression : l’erreur du serveur est rendue telle quelle', async () => {
    const { client } = fakeClient({
      fnStatus: 403,
      fnBody: { error: { code: 'REAUTHENTICATION_REQUIRED', message: 'Confirme' } },
    });
    const err = await createPrivacyService(client)
      .deleteAccount(input)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PrivacyRequestError);
    expect(err).toMatchObject({ code: 'REAUTHENTICATION_REQUIRED', message: 'Confirme' });
  });

  it('export : limite quotidienne traduite', async () => {
    const { client } = fakeClient({ rpcCode: 'PT429' });
    await expect(createPrivacyService(client).exportData()).rejects.toMatchObject({
      code: 'RATE_LIMITED',
    });
  });
});
