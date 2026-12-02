import { createPrivacyService, legalAccepted, type PrivacyService } from '@tandem/api-client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { profileKeys } from '@/features/profile/hooks';
import { useSessionStore } from '@/lib/session';
import { supabase } from '@/lib/supabase';

export const privacyKeys = {
  history: ['privacy', 'consent-history'] as const,
  requests: ['privacy', 'requests'] as const,
};

export function usePrivacyService(): PrivacyService | null {
  const userId = useSessionStore((s) => s.session?.user.id);
  return useMemo(() => (supabase && userId ? createPrivacyService(supabase) : null), [userId]);
}

export function useConsentHistory() {
  const service = usePrivacyService();
  return useQuery({
    queryKey: privacyKeys.history,
    queryFn: () => service!.consentHistory(),
    enabled: service !== null,
  });
}

/**
 * Documents légaux de la version courante acceptés ? Les comptes créés avant la case de
 * l'inscription (ou après un changement de version) les acceptent dans l'app.
 */
export function useLegalStatus() {
  const service = usePrivacyService();
  const history = useConsentHistory();
  const qc = useQueryClient();
  const accept = useMutation({
    mutationFn: () => service!.acceptLegal(),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: privacyKeys.history }),
        qc.invalidateQueries({ queryKey: profileKeys.consents }),
      ]),
  });
  // Dernière décision par type : l'historique est trié du plus récent au plus ancien.
  const latest = useMemo(() => {
    const seen = new Set<string>();
    return (history.data ?? []).filter((c) =>
      seen.has(c.consent_type) ? false : (seen.add(c.consent_type), true),
    );
  }, [history.data]);
  return {
    // En cas d'erreur de lecture, on ne bloque pas l'app.
    needsAcceptance: history.isSuccess && !legalAccepted(latest),
    accept,
  };
}
