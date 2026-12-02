import type { Database, Json } from '@tandem/domain';
import {
  activityHealthInputSchema,
  activityInputSchema,
  exerciseInputSchema,
  exerciseSetsInputSchema,
  plannedSessionInputSchema,
  recurrenceInputSchema,
  type ActivityHealthInput,
  type ActivityInput,
  type ExerciseInput,
  type ExerciseSetInput,
  type PlannedSessionInput,
  type RecurrenceInput,
} from '@tandem/validation';
import { expandRecurrence, type SportType } from '@tandem/domain';
import type { TandemClient } from './client';

/**
 * ActivityService et TrainingService (cahier § 15) : activités réalisées, bibliothèque
 * d'exercices, calendrier. Écritures validées par Zod ; la RLS reste la garantie côté base.
 */
type Tables = Database['public']['Tables'];
export type ActivityRow = Tables['activities']['Row'];
export type ExerciseRow = Tables['exercises']['Row'];
export type ExerciseSetRow = Tables['exercise_sets']['Row'];
export type ActivityHealthRow = Tables['activity_health']['Row'];
export type PlannedSessionRow = Tables['planned_sessions']['Row'];

export interface ActivityDetail {
  activity: ActivityRow;
  sets: ExerciseSetRow[];
  /** null sans donnée ou sans consentement santé (la RLS masque la ligne). */
  health: ActivityHealthRow | null;
}

export interface ActivityDraft {
  activity: ActivityInput;
  sets: ExerciseSetInput[];
  health: ActivityHealthInput | null;
}

function unwrap<T>({ data, error }: { data: T; error: unknown }): T {
  if (error) throw error;
  return data;
}

/** Limite de lecture pour l'historique complet (records, progression). */
export const HISTORY_LIMIT = 2000;

export function createTrainingService(client: TandemClient) {
  return {
    // ---------- Bibliothèque d'exercices ----------
    async listExercises(): Promise<ExerciseRow[]> {
      return (await client
        .from('exercises')
        .select('*')
        .order('name')
        .then(unwrap)) as ExerciseRow[];
    },

    async saveExercise(input: ExerciseInput, id?: string) {
      const v = exerciseInputSchema.parse(input);
      if (id) await client.from('exercises').update(v).eq('id', id).then(unwrap);
      else await client.from('exercises').insert(v).then(unwrap);
    },

    /** Échoue (23503) si l'exercice figure dans l'historique : on ne réécrit pas le passé. */
    async deleteExercise(id: string) {
      await client.from('exercises').delete().eq('id', id).then(unwrap);
    },

    // ---------- Activités ----------
    async listActivities(
      opts: {
        from?: string;
        to?: string;
        sport?: SportType;
        limit?: number;
      } = {},
    ): Promise<ActivityRow[]> {
      let q = client.from('activities').select('*');
      if (opts.from) q = q.gte('local_date', opts.from);
      if (opts.to) q = q.lte('local_date', opts.to);
      if (opts.sport) q = q.eq('sport', opts.sport);
      return (await q
        .order('started_at', { ascending: false })
        .limit(opts.limit ?? HISTORY_LIMIT)
        .then(unwrap)) as ActivityRow[];
    },

    async getActivity(id: string): Promise<ActivityDetail> {
      const [activity, sets, health] = await Promise.all([
        client.from('activities').select('*').eq('id', id).single().then(unwrap),
        client
          .from('exercise_sets')
          .select('*')
          .eq('activity_id', id)
          .order('position')
          .order('set_number')
          .then(unwrap),
        client.from('activity_health').select('*').eq('activity_id', id).maybeSingle().then(unwrap),
      ]);
      return {
        activity: activity as ActivityRow,
        sets: sets as ExerciseSetRow[],
        health: (health as ActivityHealthRow | null) ?? null,
      };
    },

    /**
     * Enregistre une activité, ses séries et ses données de santé en une transaction
     * (RPC save_activity). `health` n'est envoyé qu'avec le consentement santé.
     */
    async saveActivity(draft: ActivityDraft, id?: string): Promise<string> {
      const activity = activityInputSchema.parse(draft.activity);
      const sets = exerciseSetsInputSchema.parse(draft.sets);
      const health = draft.health ? activityHealthInputSchema.parse(draft.health) : null;
      return (await client
        .rpc('save_activity', {
          p_activity: activity as unknown as Json,
          p_sets: sets as unknown as Json,
          p_health: health as unknown as Json,
          p_id: id ?? null,
        })
        .then(unwrap)) as string;
    },

    async deleteActivity(id: string) {
      await client.from('activities').delete().eq('id', id).then(unwrap);
    },

    /**
     * Données de santé des activités (FC moyenne pour le TRIMP). Vide sans consentement santé :
     * la RLS masque les lignes.
     */
    async listActivityHealth(): Promise<ActivityHealthRow[]> {
      return (await client
        .from('activity_health')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(HISTORY_LIMIT)
        .then(unwrap)) as ActivityHealthRow[];
    },

    /** Séries de musculation de l'utilisateur (records et progression). */
    async listSets(exerciseId?: string): Promise<ExerciseSetRow[]> {
      let q = client.from('exercise_sets').select('*');
      if (exerciseId) q = q.eq('exercise_id', exerciseId);
      return (await q
        .order('created_at', { ascending: false })
        .limit(HISTORY_LIMIT * 5)
        .then(unwrap)) as ExerciseSetRow[];
    },

    // ---------- Calendrier ----------
    async listPlanned(from: string, to: string): Promise<PlannedSessionRow[]> {
      return (await client
        .from('planned_sessions')
        .select('*')
        .gte('scheduled_on', from)
        .lte('scheduled_on', to)
        .order('scheduled_on')
        .order('start_time', { nullsFirst: false })
        .then(unwrap)) as PlannedSessionRow[];
    },

    /** Séances prévues par identifiant (carte du coach : export Garmin des séances créées). */
    async listPlannedByIds(ids: readonly string[]): Promise<PlannedSessionRow[]> {
      if (!ids.length) return [];
      return (await client
        .from('planned_sessions')
        .select('*')
        .in('id', [...ids])
        .order('scheduled_on')
        .then(unwrap)) as PlannedSessionRow[];
    },

    async getPlanned(id: string): Promise<PlannedSessionRow> {
      return (await client
        .from('planned_sessions')
        .select('*')
        .eq('id', id)
        .single()
        .then(unwrap)) as PlannedSessionRow;
    },

    async savePlanned(input: PlannedSessionInput, id?: string): Promise<string> {
      const v = plannedSessionInputSchema.parse(input);
      const row = { ...v, structure: v.structure as unknown as Json };
      if (id) {
        await client.from('planned_sessions').update(row).eq('id', id).then(unwrap);
        return id;
      }
      const created = await client
        .from('planned_sessions')
        .insert(row)
        .select('id')
        .single()
        .then(unwrap);
      return (created as { id: string }).id;
    },

    /**
     * Programme récurrent : une séance par jour choisi entre deux dates. Les occurrences
     * partagent series_id (l'identifiant de la première) et restent modifiables une à une.
     */
    async createRecurring(input: PlannedSessionInput, recurrence: RecurrenceInput) {
      const v = plannedSessionInputSchema.parse(input);
      const r = recurrenceInputSchema.parse(recurrence);
      const dates = expandRecurrence(r.weekdays, r.from, r.to);
      if (dates.length === 0) return 0;
      const row = { ...v, structure: v.structure as unknown as Json };
      const first = (await client
        .from('planned_sessions')
        .insert({ ...row, scheduled_on: dates[0] as string })
        .select('id')
        .single()
        .then(unwrap)) as { id: string };
      await client
        .from('planned_sessions')
        .update({ series_id: first.id })
        .eq('id', first.id)
        .then(unwrap);
      if (dates.length > 1) {
        await client
          .from('planned_sessions')
          .insert(dates.slice(1).map((d) => ({ ...row, scheduled_on: d, series_id: first.id })))
          .then(unwrap);
      }
      return dates.length;
    },

    /** Déplacement d'une séance à une autre date (et heure). */
    async movePlanned(id: string, scheduledOn: string, startTime?: string | null) {
      const patch: Tables['planned_sessions']['Update'] = { scheduled_on: scheduledOn };
      if (startTime !== undefined) patch.start_time = startTime;
      await client.from('planned_sessions').update(patch).eq('id', id).then(unwrap);
    },

    async setPlannedStatus(id: string, status: 'planned' | 'cancelled') {
      await client.from('planned_sessions').update({ status }).eq('id', id).then(unwrap);
    },

    async replacePlanned(id: string, input: PlannedSessionInput): Promise<string> {
      const v = plannedSessionInputSchema.parse(input);
      return (await client
        .rpc('replace_planned_session', { p_id: id, p_session: v as unknown as Json })
        .then(unwrap)) as string;
    },

    async deletePlanned(id: string) {
      await client.from('planned_sessions').delete().eq('id', id).then(unwrap);
    },

    /** Supprime les occurrences encore au programme d'une série, à partir d'une date. */
    async deleteSeriesFrom(seriesId: string, fromDate: string) {
      await client
        .from('planned_sessions')
        .delete()
        .eq('series_id', seriesId)
        .gte('scheduled_on', fromDate)
        .eq('status', 'planned')
        .then(unwrap);
    },
  };
}

export type TrainingService = ReturnType<typeof createTrainingService>;
