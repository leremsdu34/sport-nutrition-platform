import {
  createIntegrationService,
  createNutritionService,
  createProfileService,
  createRecoveryService,
  createTrainingService,
  type ActivityRow,
  type CheckinRow,
  type ConstraintRow,
  type ExerciseRow,
  type ExerciseSetRow,
  type FoodEntryRow,
  type PlannedSessionRow,
  type ProfileBundle,
  type RecoveryMetricRow,
  type SleepRecordRow,
  type TandemClient,
} from '@tandem/api-client';
import type { PlannedInfo } from '@tandem/coach-coordination';
import type { CarbLevel, StructureItem } from '@tandem/domain';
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
  /** Nuits mesurées par un appareil (Health Connect) ; facultatif. */
  sleep?(from: string, to: string): Promise<SleepRecordRow[]>;
  /** FC moyenne et max des séances (visibles avec le consentement santé) ; facultatif. */
  activityHeart?(ids: readonly string[]): Promise<ActivityHeartRow[]>;
  /** Aliments notés au journal ; facultatif. */
  entries?(from: string, to: string): Promise<FoodEntryRow[]>;
  /** Types de journée déjà planifiés côté nutrition (coordination), par date. */
  nutritionDays?(from: string, to: string): Promise<NutritionDayInfo[]>;
  /** Types de journée de l'utilisateur (HIGH / MODERATE / LOW), à programmer avec les séances. */
  dayTypes?(): Promise<DayTypeInfo[]>;
}

export interface ActivityHeartRow {
  activity_id: string;
  avg_hr: number | null;
  max_hr: number | null;
}

export interface NutritionDayInfo {
  date: string;
  name: string;
  carb_level: CarbLevel | null;
  day_type_id?: string | null;
}

export interface DayTypeInfo {
  id: string;
  name: string;
  carb_level: CarbLevel | null;
  is_default: boolean;
  energy_kcal: number | null;
}

export function createSupabaseSportData(client: TandemClient, userId: string): SportCoachData {
  const profile = createProfileService(client, userId);
  const training = createTrainingService(client);
  const recovery = createRecoveryService(client);
  const nutrition = createNutritionService(client);
  const integrations = createIntegrationService(client);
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
    sleep: (from, to) => integrations.listSleep(from, to),
    entries: (from, to) => nutrition.listEntries(from, to),
    async activityHeart(ids) {
      if (!ids.length) return [];
      const { data, error } = await client
        .from('activity_health')
        .select('activity_id, avg_hr, max_hr')
        .in('activity_id', [...ids]);
      if (error) throw error;
      return (data ?? []) as ActivityHeartRow[];
    },
    async nutritionDays(from, to) {
      const [plan, types] = await Promise.all([
        nutrition.listPlan(from, to),
        nutrition.listDayTypes(),
      ]);
      const byId = new Map(types.map((t) => [t.id, t]));
      return plan.flatMap(({ day }) => {
        const t = day.day_type_id ? byId.get(day.day_type_id) : undefined;
        return t
          ? [{ date: day.local_date, name: t.name, carb_level: t.carb_level, day_type_id: t.id }]
          : [];
      });
    },
    async dayTypes() {
      const types = await nutrition.listDayTypes();
      return types.map((t) => ({
        id: t.id,
        name: t.name,
        carb_level: t.carb_level,
        is_default: t.is_default,
        energy_kcal: t.energy_kcal,
      }));
    },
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
