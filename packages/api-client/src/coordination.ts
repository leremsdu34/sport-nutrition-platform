import type { CoordinationAlertStatus, Database } from '@tandem/domain';
import type { TandemClient } from './client';
import type { CoachProposalRow } from './coach';

type Tables = Database['public']['Tables'];
export type CoordinationAlertRow = Tables['coordination_alerts']['Row'];

export interface CoordinationRefresh {
  today: string | null;
  events: string[];
  alerts: CoordinationAlertRow[];
  created?: number;
  resolved?: number;
  disabled?: boolean;
}

/** Entrée du journal des décisions : proposition d'un coach ou alerte de coordination. */
export type DecisionJournalEntry =
  | { source: 'coach'; at: string; decidedAt: string | null; proposal: CoachProposalRow }
  | { source: 'coordination'; at: string; decidedAt: string | null; alert: CoordinationAlertRow };

function unwrap<T>({ data, error }: { data: T; error: unknown }): T {
  if (error) throw error;
  return data;
}

/**
 * Moteur de coordination côté app (Phase 8) : contrôle croisé par l'Edge Function
 * « coordination », décision sur une alerte (RPC decide_coordination_alert, seule voie
 * d'application) et journal des décisions (lecture seule, RLS).
 */
export function createCoordinationService(client: TandemClient) {
  return {
    /** Lance le contrôle croisé (événements en attente, 7 jours) et renvoie les alertes ouvertes. */
    async refresh(): Promise<CoordinationRefresh> {
      const { data, error } = await client.functions.invoke('coordination', { body: {} });
      if (error) throw error;
      return data as CoordinationRefresh;
    },
    /** Alertes ouvertes lues directement (sans recalcul), de la date donnée à 7 jours. */
    async listOpen(from: string): Promise<CoordinationAlertRow[]> {
      return (await client
        .from('coordination_alerts')
        .select('*')
        .eq('status', 'open')
        .gte('local_date', from)
        .order('local_date')
        .then(unwrap)) as CoordinationAlertRow[];
    },
    async decide(id: string, decision: 'accept' | 'dismiss') {
      return client
        .rpc('decide_coordination_alert', { p_id: id, p_decision: decision })
        .then(unwrap);
    },
    /**
     * Journal des décisions : propositions des deux coachs et alertes de coordination, les plus
     * récentes d'abord. Les alertes résolues d'elles-mêmes sont incluses (traçabilité).
     */
    async journal(limit = 60): Promise<DecisionJournalEntry[]> {
      const [proposals, alerts] = await Promise.all([
        client
          .from('coach_proposals')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(limit)
          .then(unwrap) as Promise<CoachProposalRow[]>,
        client
          .from('coordination_alerts')
          .select('*')
          .neq('status', 'open' satisfies CoordinationAlertStatus)
          .order('created_at', { ascending: false })
          .limit(limit)
          .then(unwrap) as Promise<CoordinationAlertRow[]>,
      ]);
      const entries: DecisionJournalEntry[] = [
        ...proposals.map((p) => ({
          source: 'coach' as const,
          at: p.created_at,
          decidedAt: p.decided_at,
          proposal: p,
        })),
        ...alerts.map((a) => ({
          source: 'coordination' as const,
          at: a.created_at,
          decidedAt: a.decided_at,
          alert: a,
        })),
      ];
      return entries.sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
    },
  };
}
export type CoordinationService = ReturnType<typeof createCoordinationService>;
