import {
  createProfileService,
  createRecoveryService,
  createTrainingService,
  type ActivityRow,
  type CheckinRow,
  type ConstraintRow,
  type ExerciseRow,
  type ExerciseSetRow,
  type PlannedSessionRow,
  type ProfileBundle,
  type RecoveryMetricRow,
  type TandemClient,
} from '@tandem/api-client';
import type { PlannedInfo } from '@tandem/coach-coordination';
import type { StructureItem } from '@tandem/domain';
import type { MemoryRow } from '../nutrition-coach/data';

/**
 * Lectures du coach sportif, avec le jeton de l'utilisateur (RLS) : les mesures de santé
 * (FC de repos, VFC, douleur) ne sont visibles qu'avec le consentement santé.
 */
export interface SportCoachData {
  profile(): Promise<ProfileBundle>;
  constraints(): Promise<ConstraintRow[]>;
  memory(): Promise<MemoryRow[]>;
  activities(from: string, to: string): Promise<ActivityRow[]>;
  planned(from: string, to: string): Promise<PlannedSessionRow[]>;
  exercises(): Promise<ExerciseRow[]>;
  sets(): Promise<ExerciseSetRow[]>;
  checkins(from: string, to: string): Promise<CheckinRow[]>;
  metrics(from: string, to: string): Promise<RecoveryMetricRow[]>;
}

export function createSupabaseSportData(client: TandemClient, userId: string): SportCoachData {
  const profile = createProfileService(client, userId);
  const training = createTrainingService(client);
  const recovery = createRecoveryService(client);
  return {
    profile: () => profile.load(),
    constraints: () => profile.listConstraints(),
    async memory() {
      const { data, error } = await client
        .from('coach_memory_items')
        .select('*')
        .order('created_at')
        .limit(100);
      if (error) throw error;
      return (data ?? []) as MemoryRow[];
    },
    activities: (from, to) => training.listActivities({ from, to, limit: 1000 }),
    planned: (from, to) => training.listPlanned(from, to),
    exercises: () => training.listExercises(),
    sets: () => training.listSets(),
    checkins: (from, to) => recovery.listCheckins(from, to),
    metrics: (from, to) => recovery.listMetrics(from, to),
  };
}

export function plannedInfo(p: PlannedSessionRow): PlannedInfo {
  return {
    id: p.id,
    sport: p.sport,
    title: p.title,
    scheduled_on: p.scheduled_on,
    start_time: p.start_time,
    planned_duration_min: p.planned_duration_min,
    planned_distance_m: p.planned_distance_m === null ? null : Number(p.planned_distance_m),
    target_rpe: p.target_rpe,
    running_type: p.running_type,
    strength_format: p.strength_format,
    tennis_type: p.tennis_type,
    structure: (Array.isArray(p.structure) ? p.structure : []) as unknown as StructureItem[],
    notes: p.notes,
    status: p.status,
    updated_at: p.updated_at,
  };
}
