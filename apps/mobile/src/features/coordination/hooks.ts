import { createCoordinationService, type CoordinationService } from '@tandem/api-client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { useSessionStore } from '@/lib/session';
import { supabase } from '@/lib/supabase';

export const coordinationKeys = {
  all: ['coordination'] as const,
  alerts: ['coordination', 'alerts'] as const,
  journal: ['coordination', 'journal'] as const,
};

export function useCoordinationService(): CoordinationService | null {
  const userId = useSessionStore((s) => s.session?.user.id);
  return useMemo(() => (supabase && userId ? createCoordinationService(supabase) : null), [userId]);
}

/**
 * Alertes de coordination ouvertes : le serveur relit les événements en attente et refait le
 * contrôle croisé à chaque ouverture de l'écran. Si la fonction est injoignable, on affiche les
 * alertes déjà enregistrées.
 */
export function useCoordinationAlerts(today: string) {
  const s = useCoordinationService();
  return useQuery({
    queryKey: coordinationKeys.alerts,
    queryFn: async () => {
      try {
        return (await s!.refresh()).alerts;
      } catch {
        return s!.listOpen(today);
      }
    },
    enabled: s !== null,
    staleTime: 30_000,
  });
}

/** Décision sur une alerte : appliquée en base par la RPC, puis tout est relu. */
export function useDecideAlert() {
  const s = useCoordinationService();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; decision: 'accept' | 'dismiss' }) => s!.decide(v.id, v.decision),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: coordinationKeys.all });
      void qc.invalidateQueries({ queryKey: ['nutrition'] });
    },
  });
}

export function useDecisionJournal() {
  const s = useCoordinationService();
  return useQuery({
    queryKey: coordinationKeys.journal,
    queryFn: () => s!.journal(),
    enabled: s !== null,
  });
}
