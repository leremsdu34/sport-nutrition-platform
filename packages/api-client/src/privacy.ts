import {
  ACCOUNT_DELETION_PHRASE,
  LEGAL_DOCUMENT_VERSION,
  PRIVACY_ENDPOINT,
  type Database,
  type PrivacyErrorCode,
  type PrivacyExport,
} from '@tandem/domain';
import type { TandemClient } from './client';

type Tables = Database['public']['Tables'];
export type ConsentHistoryRow = Pick<
  Tables['user_consents']['Row'],
  'id' | 'consent_type' | 'document_version' | 'granted' | 'recorded_at'
>;
export type PrivacyRequestRow = Tables['privacy_requests']['Row'];

export type PrivacyFailure = PrivacyErrorCode | 'WRONG_PASSWORD' | 'RATE_LIMITED';

export class PrivacyRequestError extends Error {
  constructor(
    readonly code: PrivacyFailure,
    message: string,
  ) {
    super(message);
  }
}

function unwrap<T>({ data, error }: { data: T; error: unknown }): T {
  if (error) throw error;
  return data;
}

/** Vrai si les deux documents légaux de la version courante sont acceptés. */
export function legalAccepted(
  consents: readonly { consent_type: string; granted: boolean; document_version: string }[],
): boolean {
  return (['terms', 'privacy_policy'] as const).every((t) =>
    consents.some(
      (c) => c.consent_type === t && c.granted && c.document_version === LEGAL_DOCUMENT_VERSION,
    ),
  );
}

/**
 * Droits RGPD côté app : export de toutes les données (RPC export_my_data), historique des
 * consentements, acceptation des documents légaux, déconnexion de tous les appareils et
 * suppression du compte (Edge Function « privacy », mot de passe redemandé juste avant).
 */
export function createPrivacyService(client: TandemClient) {
  return {
    async exportData(): Promise<PrivacyExport> {
      const { data, error } = await client.rpc('export_my_data');
      if (error) {
        if ((error as { code?: string }).code === 'PT429')
          throw new PrivacyRequestError(
            'RATE_LIMITED',
            'Tu as déjà fait plusieurs exports aujourd’hui. Réessaie demain.',
          );
        throw error;
      }
      return data as unknown as PrivacyExport;
    },

    async consentHistory(): Promise<ConsentHistoryRow[]> {
      return client
        .from('user_consents')
        .select('id, consent_type, document_version, granted, recorded_at')
        .order('recorded_at', { ascending: false })
        .limit(100)
        .then(unwrap) as Promise<ConsentHistoryRow[]>;
    },

    async requests(): Promise<PrivacyRequestRow[]> {
      return client
        .from('privacy_requests')
        .select('*')
        .order('requested_at', { ascending: false })
        .limit(20)
        .then(unwrap) as Promise<PrivacyRequestRow[]>;
    },

    /** Comptes créés avant la case à cocher de l'inscription : acceptation dans l'app. */
    async acceptLegal(): Promise<void> {
      await client
        .from('user_consents')
        .insert([
          { consent_type: 'terms', document_version: LEGAL_DOCUMENT_VERSION, granted: true },
          {
            consent_type: 'privacy_policy',
            document_version: LEGAL_DOCUMENT_VERSION,
            granted: true,
          },
        ])
        .then(unwrap);
    },

    async signOutEverywhere(): Promise<void> {
      const { error } = await client.auth.signOut({ scope: 'global' });
      if (error) throw error;
    },

    /**
     * Supprime définitivement le compte. Le mot de passe est revérifié juste avant (le serveur
     * exige une connexion récente), puis l'Edge Function efface fichiers et compte.
     */
    async deleteAccount(input: { email: string; password: string; confirm: string }) {
      if (input.confirm.trim() !== ACCOUNT_DELETION_PHRASE)
        throw new PrivacyRequestError(
          'VALIDATION_ERROR',
          `Tape ${ACCOUNT_DELETION_PHRASE} pour confirmer.`,
        );
      const { error: authError } = await client.auth.signInWithPassword({
        email: input.email,
        password: input.password,
      });
      if (authError) throw new PrivacyRequestError('WRONG_PASSWORD', 'Mot de passe incorrect.');
      const { error } = await client.functions.invoke(PRIVACY_ENDPOINT, {
        body: { action: 'delete_account', confirm: ACCOUNT_DELETION_PHRASE },
      });
      if (error) {
        const context = (error as { context?: Response }).context;
        const body = (await context
          ?.clone()
          .json()
          .catch(() => null)) as { error?: { code?: PrivacyErrorCode; message?: string } } | null;
        throw new PrivacyRequestError(
          body?.error?.code ?? 'INTERNAL_ERROR',
          body?.error?.message ?? 'La suppression a échoué. Réessaie plus tard.',
        );
      }
      // Le compte n'existe plus : on oublie la session locale.
      await client.auth.signOut({ scope: 'local' }).catch(() => undefined);
    },
  };
}
export type PrivacyService = ReturnType<typeof createPrivacyService>;
