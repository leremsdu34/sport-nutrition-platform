import type { Database } from '@tandem/domain';
import {
  activityGoalInputSchema,
  activityLevelInputSchema,
  type ActivityGoalInput,
  type ActivityLevelInput,
} from '@tandem/validation';
import type { TandemClient } from './client';

/** ProgressionService : niveau et objectifs de progression par activité (onglet Progression). */
type Tables = Database['public']['Tables'];
export type ActivityGoalRow = Tables['activity_goals']['Row'];
export type ActivityProgressSettingsRow = Tables['activity_progress_settings']['Row'];

function unwrap<T>({ data, error }: { data: T; error: unknown }): T {
  if (error) throw error;
  return data;
}

export function createProgressionService(client: TandemClient) {
  return {
    async listLevels(): Promise<ActivityProgressSettingsRow[]> {
      return (await client
        .from('activity_progress_settings')
        .select('*')
        .then(unwrap)) as ActivityProgressSettingsRow[];
    },

    async setLevel(input: ActivityLevelInput) {
      const v = activityLevelInputSchema.parse(input);
      await client
        .from('activity_progress_settings')
        .upsert(v, { onConflict: 'user_id,sport' })
        .then(unwrap);
    },

    async listGoals(): Promise<ActivityGoalRow[]> {
      const rows = (await client
        .from('activity_goals')
        .select('*')
        .order('created_at')
        .then(unwrap)) as ActivityGoalRow[];
      return rows.map((r) => ({ ...r, target_value: Number(r.target_value) }));
    },

    /** Ajoute un objectif, ou remplace la valeur visée s'il existe déjà pour cette mesure. */
    async saveGoal(input: ActivityGoalInput) {
      const v = activityGoalInputSchema.parse(input);
      await client
        .from('activity_goals')
        .upsert(v, { onConflict: 'user_id,sport,metric,exercise_id' })
        .then(unwrap);
    },

    async deleteGoal(id: string) {
      await client.from('activity_goals').delete().eq('id', id).then(unwrap);
    },
  };
}
export type ProgressionService = ReturnType<typeof createProgressionService>;
