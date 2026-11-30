import type { Database, Json } from '@tandem/domain';
import {
  checkinDateSchema,
  checkinInputSchema,
  recoveryMetricsInputSchema,
  type CheckinInput,
  type RecoveryMetricsInput,
} from '@tandem/validation';
import type { TandemClient } from './client';

/**
 * RecoveryService (cahier § 15) : check-ins quotidiens et mesures de récupération.
 * Écritures validées par Zod ; la RLS (et le consentement santé) reste la garantie côté base.
 */
type Tables = Database['public']['Tables'];
export type CheckinRow = Tables['daily_checkins']['Row'];
export type RecoveryMetricRow = Tables['recovery_metrics']['Row'];

function unwrap<T>({ data, error }: { data: T; error: unknown }): T {
  if (error) throw error;
  return data;
}

export function createRecoveryService(client: TandemClient) {
  return {
    async listCheckins(from: string, to: string): Promise<CheckinRow[]> {
      return (await client
        .from('daily_checkins')
        .select('*')
        .gte('local_date', from)
        .lte('local_date', to)
        .order('local_date')
        .then(unwrap)) as CheckinRow[];
    },

    /** Vide sans consentement santé : la RLS masque les lignes. */
    async listMetrics(from: string, to: string): Promise<RecoveryMetricRow[]> {
      return (await client
        .from('recovery_metrics')
        .select('*')
        .gte('local_date', from)
        .lte('local_date', to)
        .order('local_date')
        .then(unwrap)) as RecoveryMetricRow[];
    },

    /**
     * Check-in d'un jour et mesures saisies à la main, en une transaction (RPC save_checkin).
     * `health` n'est envoyé qu'avec le consentement santé ; null efface la saisie manuelle.
     */
    async saveCheckin(
      date: string,
      today: string,
      checkin: CheckinInput | null,
      health: RecoveryMetricsInput | null,
    ) {
      const d = checkinDateSchema(today).parse(date);
      const c = checkin ? checkinInputSchema.parse(checkin) : null;
      const h = health ? recoveryMetricsInputSchema.parse(health) : null;
      await client
        .rpc('save_checkin', {
          p_date: d,
          p_checkin: c as unknown as Json,
          p_health: h as unknown as Json,
        })
        .then(unwrap);
    },
  };
}

export type RecoveryService = ReturnType<typeof createRecoveryService>;
