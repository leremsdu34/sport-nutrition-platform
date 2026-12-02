import type { Database } from '@tandem/domain';
import {
  bodyGoalInputSchema,
  bodyMeasurementInputSchema,
  type BodyGoalInput,
  type BodyMeasurementInput,
} from '@tandem/validation';
import type { TandemClient } from './client';

/**
 * BodyService (module composition corporelle) : mesures et cibles. Données de santé : sans
 * consentement, la RLS masque les lignes et refuse les écritures.
 */
type Tables = Database['public']['Tables'];
export type BodyMeasurementRow = Tables['body_measurements']['Row'];
export type BodyGoalRow = Tables['body_composition_goals']['Row'];

function unwrap<T>({ data, error }: { data: T; error: unknown }): T {
  if (error) throw error;
  return data;
}

/** Les colonnes numeric peuvent arriver en texte selon le client : on les normalise. */
const NUMERIC = [
  'weight_kg',
  'body_fat_pct',
  'muscle_mass_kg',
  'waist_cm',
  'hip_cm',
  'chest_cm',
  'arm_cm',
  'thigh_cm',
] as const;
function normalize(r: BodyMeasurementRow): BodyMeasurementRow {
  const out = { ...r };
  for (const k of NUMERIC) out[k] = r[k] == null ? null : Number(r[k]);
  return out;
}

export function createBodyService(client: TandemClient) {
  return {
    /** Mesures depuis `fromIso` (incluse), de la plus ancienne à la plus récente. */
    async listMeasurements(fromIso: string): Promise<BodyMeasurementRow[]> {
      const rows = (await client
        .from('body_measurements')
        .select('*')
        .gte('measured_at', fromIso)
        .order('measured_at')
        .limit(2000)
        .then(unwrap)) as BodyMeasurementRow[];
      return rows.map(normalize);
    },

    async addMeasurement(input: BodyMeasurementInput) {
      const { measured_at, ...v } = bodyMeasurementInputSchema.parse(input);
      const row: Tables['body_measurements']['Insert'] = measured_at ? { ...v, measured_at } : v;
      await client.from('body_measurements').insert(row).then(unwrap);
    },

    async deleteMeasurement(id: string) {
      await client.from('body_measurements').delete().eq('id', id).then(unwrap);
    },

    async getGoal(): Promise<BodyGoalRow | null> {
      const row = (await client
        .from('body_composition_goals')
        .select('*')
        .maybeSingle()
        .then(unwrap)) as BodyGoalRow | null;
      return row
        ? {
            ...row,
            target_weight_kg: row.target_weight_kg == null ? null : Number(row.target_weight_kg),
            target_body_fat_pct:
              row.target_body_fat_pct == null ? null : Number(row.target_body_fat_pct),
            target_waist_cm: row.target_waist_cm == null ? null : Number(row.target_waist_cm),
          }
        : null;
    },

    /** Une ligne par utilisateur : mise à jour si elle existe, sinon création. */
    async saveGoal(input: BodyGoalInput, exists: boolean) {
      const v = bodyGoalInputSchema.parse(input);
      if (exists)
        await client
          .from('body_composition_goals')
          .update(v)
          .not('user_id', 'is', null)
          .then(unwrap);
      else await client.from('body_composition_goals').insert(v).then(unwrap);
    },

    async deleteGoal() {
      await client.from('body_composition_goals').delete().not('user_id', 'is', null).then(unwrap);
    },
  };
}

export type BodyService = ReturnType<typeof createBodyService>;
