import {
  structureSummary,
  trainingStatus,
  validateMemoryProposal,
  validateTrainingChange,
  type ExerciseInfo,
  type ProposalCheck,
  type TrainingProposalContext,
} from '@tandem/coach-coordination';
import {
  addDays,
  COACH_TOOL_LABELS,
  type LoadSensitivity,
  type MuscleGroup,
  type ProposalKind,
} from '@tandem/domain';
import {
  mergeMetricsByDay,
  READINESS_ALGORITHM,
  LOAD_METRICS_ALGORITHM,
} from '@tandem/recovery-engine';
import {
  muscleGroupVolume,
  runningPeriodStats,
  runningRecords,
  summarizePeriod,
  PERSONAL_RECORDS_ALGORITHM,
  PROGRESSION_ALGORITHM,
} from '@tandem/training-engine';
import { sportToolInputSchemas, type SportToolInput, type SportToolName } from '@tandem/validation';
import { isOutcome, type NewProposal, type ToolOutcome } from '../nutrition-coach/toolbox';
import { plannedInfo, type SportCoachData } from './data';

/**
 * Outils du coach sportif. Les chiffres sortent des moteurs d'entraînement et de récupération
 * (ou de la base pour les valeurs saisies) : seule source de chiffres du modèle.
 */
export interface SportToolboxOptions {
  data: SportCoachData;
  today: string;
  saveProposal(p: NewProposal): Promise<string>;
}

const tag = (a: { id: string; version: string }) => `${a.id}@${a.version}`;
const km = (m: number | null | undefined) => (m == null ? null : Math.round(m / 100) / 10);
const minutes = (s: number) => Math.round(s / 60);
const pace = (sPerKm: number | null) =>
  sPerKm == null
    ? null
    : `${Math.floor(sPerKm / 60)}:${String(Math.round(sPerKm % 60)).padStart(2, '0')}/km`;

/** Fenêtre lue pour l'état du jour : 90 jours (lignes de base et charge chronique). */
const STATUS_WINDOW_DAYS = 90;

export function createSportToolbox(opts: SportToolboxOptions) {
  const { data, today } = opts;
  const memo = new Map<string, Promise<unknown>>();
  const once = <T>(key: string, f: () => Promise<T>): Promise<T> => {
    if (!memo.has(key)) memo.set(key, f());
    return memo.get(key) as Promise<T>;
  };
  const profile = () => once('profile', () => data.profile());
  const memory = () => once('memory', () => data.memory());
  const exercises = () => once('exercises', () => data.exercises());
  // Types de journée (plan alimentaire) : facultatifs, le sport reste lisible sans eux.
  const dayTypes = () =>
    once('dayTypes', () => Promise.resolve(data.dayTypes?.() ?? []).catch(() => []));
  const nutritionDays = (from: string, to: string) =>
    Promise.resolve(data.nutritionDays?.(from, to) ?? []).catch(() => []);
  const status = () =>
    once('status', async () => {
      const from = addDays(today, -STATUS_WINDOW_DAYS);
      const [p, acts, checkins, metrics] = await Promise.all([
        profile(),
        data.activities(from, today),
        data.checkins(from, today),
        data.metrics(from, today),
      ]);
      return trainingStatus({
        today,
        activities: acts,
        checkins,
        metrics: mergeMetricsByDay(metrics),
        sensitivity: (p.training.load_sensitivity ?? 'standard') as LoadSensitivity,
      });
    });

  async function finish(
    kind: ProposalKind,
    meta: { title: string; rationale: string },
    check: ProposalCheck<unknown>,
  ): Promise<ToolOutcome> {
    if (!check.ok) {
      return {
        isError: true,
        content: `Proposition refusée par le contrôle : ${check.errors.join(' ')}`,
      };
    }
    const id = await opts.saveProposal({
      kind,
      title: meta.title,
      rationale: meta.rationale,
      payload: check.payload,
      computed: check.computed,
      validationLevel: check.validationLevel,
      algorithms: check.algorithms,
    });
    const t = check.computed.training;
    return {
      isError: false,
      proposal: { id, kind },
      content: JSON.stringify({
        proposal_id: id,
        status: 'pending',
        validation: check.validationLevel,
        note: 'Carte affichée à l’utilisateur, qui valide ou refuse. Valeurs recalculées par le moteur :',
        weeks: t?.weeks,
        recent_weekly_load: t?.recent_weekly_load,
        day_types: t?.day_types?.map((d) => ({ date: d.date, name: d.name })),
        warnings: check.computed.warnings,
      }),
    };
  }

  const handlers: {
    [N in SportToolName]: (input: SportToolInput<N>) => Promise<ToolOutcome | unknown>;
  } = {
    async get_user_profile() {
      const [p, c] = await Promise.all([profile(), data.constraints()]);
      return {
        display_name: p.profile.display_name,
        sex: p.profile.biological_sex,
        birth_date: p.profile.birth_date,
        sport_level: p.profile.sport_level,
        goals: p.goals.map((g) => g.goal_type),
        sports: p.sports.map((s) => ({
          sport: s.sport,
          level: s.level,
          sessions_per_week: s.sessions_per_week,
          usual_duration_min: s.usual_duration_min,
        })),
        available_days_iso: p.training.available_days,
        preferred_slots: p.training.preferred_slots,
        equipment: p.training.equipment,
        load_sensitivity: p.training.load_sensitivity,
        schedule_constraints: c
          .filter((x) => x.is_active && x.category === 'schedule')
          .map((x) => x.label),
        health_data_consent: p.healthConsent,
      };
    },
    async get_coach_memory() {
      const items = await memory();
      return {
        items: items.map((m) => ({
          id: m.id,
          category: m.category,
          content: m.content,
          source: m.source,
        })),
      };
    },
    async get_training_status() {
      const s = await status();
      const r = s.readiness;
      return {
        date: today,
        readiness: {
          level: r.level,
          checkin_today: r.hasCheckinToday,
          signals: r.signals.map((x) => ({
            code: x.code,
            level: x.level,
            message: x.message,
            source: x.source,
          })),
        },
        srpe: s.srpe
          ? {
              acute: s.srpe.acute,
              chronic: s.srpe.chronic,
              ratio: s.srpe.ratio,
              ratio_threshold: r.ratioThreshold,
              week_load: s.srpe.weekLoad,
              monotony: s.srpe.monotony,
              weekly_change: s.srpe.weeklyChange,
              days_of_history: s.srpe.daysOfHistory,
            }
          : null,
        weekly_loads: s.weeks.map((w) => ({
          week_start: w.weekStart,
          load: w.load,
          sessions: w.sessions,
        })),
        recent_weekly_load_4w: s.recentWeeklyLoad,
        sessions_missing_rpe_7d: s.missingRpe,
        load_sensitivity: s.sensitivity,
        algorithms: [tag(LOAD_METRICS_ALGORITHM), tag(READINESS_ALGORITHM)],
      };
    },
    async get_training_calendar({ from, to }) {
      const [acts, planned, ex, types, days] = await Promise.all([
        data.activities(from, to),
        data.planned(from, to),
        exercises(),
        dayTypes(),
        nutritionDays(from, to),
      ]);
      const names = new Map<string, ExerciseInfo>(
        ex.map((e) => [e.id, { id: e.id, name: e.name, measure: e.measure }]),
      );
      return {
        planned: planned.map((row) => {
          const p = plannedInfo(row);
          return {
            id: p.id,
            date: p.scheduled_on,
            start_time: p.start_time?.slice(0, 5) ?? null,
            sport: p.sport,
            title: p.title,
            status: p.status,
            type: p.running_type ?? p.strength_format ?? p.tennis_type,
            duration_min: p.planned_duration_min,
            distance_km: km(p.planned_distance_m),
            target_rpe: p.target_rpe,
            structure: structureSummary(p.structure, names),
            notes: p.notes,
          };
        }),
        done: acts.map((a) => ({
          date: a.local_date,
          sport: a.sport,
          title: a.title,
          type: a.running_type ?? a.strength_format ?? a.tennis_type,
          duration_min: minutes(a.duration_s),
          distance_km: km(a.distance_m),
          rpe: a.rpe,
          fatigue_after: a.fatigue_after,
          planned_session_id: a.planned_session_id,
        })),
        day_types_available: types.map((t) => ({
          id: t.id,
          name: t.name,
          carb_level: t.carb_level,
          is_default: t.is_default,
          energy_kcal: t.energy_kcal,
        })),
        day_types_planned: days.map((d) => ({
          date: d.date,
          day_type_id: d.day_type_id ?? null,
          name: d.name,
          carb_level: d.carb_level,
        })),
      };
    },
    async get_training_history({ from, to }) {
      const yearAgo = addDays(today, -365);
      const [acts, allActs, sets, ex] = await Promise.all([
        data.activities(from, to),
        data.activities(yearAgo < from ? yearAgo : from, today),
        data.sets(),
        exercises(),
      ]);
      const sum = summarizePeriod(acts, from, to);
      const run = runningPeriodStats(acts, from, to);
      const groups = new Map(ex.map((e) => [e.id, e.muscle_group as MuscleGroup]));
      const dates = new Map(allActs.map((a) => [a.id, a.local_date]));
      const records = runningRecords(allActs);
      return {
        from,
        to,
        sessions: sum.sessions,
        active_days: sum.activeDays,
        duration_min: minutes(sum.durationS),
        srpe_load: sum.srpeLoad,
        sessions_missing_rpe: sum.missingRpe,
        avg_rpe: sum.avgRpe,
        by_sport: Object.entries(sum.bySport).map(([sport, v]) => ({
          sport,
          sessions: v.sessions,
          duration_min: minutes(v.durationS),
          distance_km: km(v.distanceM),
        })),
        running: {
          runs: run.runs,
          distance_km: km(run.distanceM),
          avg_pace: pace(run.avgPaceSPerKm),
          avg_pace_s_per_km: run.avgPaceSPerKm,
          longest_km: km(run.longestM),
        },
        running_records_12_months: records.distances.map((r) => ({
          distance: r.key,
          date: r.date,
          time_min: Math.round((r.durationS / 60) * 10) / 10,
          pace: pace(r.durationS / (r.distanceM / 1000)),
        })),
        strength_volume: muscleGroupVolume(sets, groups, dates, from, to).map((v) => ({
          group: v.group,
          working_sets: v.sets,
          volume_kg: v.volumeKg,
        })),
        algorithms: [tag(PROGRESSION_ALGORITHM), tag(PERSONAL_RECORDS_ALGORITHM)],
      };
    },
    async get_exercise_library() {
      const [ex, p] = await Promise.all([exercises(), profile()]);
      return {
        user_equipment: p.training.equipment,
        exercises: ex.map((e) => ({
          id: e.id,
          name: e.name,
          muscle_group: e.muscle_group,
          equipment: e.required_equipment,
          level: e.level,
          measure: e.measure,
          personal: e.user_id !== null,
        })),
      };
    },
    async propose_training_change(input) {
      const ex = await exercises();
      // Séances de la fenêtre utile : semaines touchées, de la semaine en cours à 13 semaines.
      const planned = await data.planned(addDays(today, -7), addDays(today, 98));
      const s = await status();
      // Coordination : plan nutritionnel déjà prévu (sans lui, le contrôle reste celui du sport).
      const [days, types] = await Promise.all([
        nutritionDays(today, addDays(today, 98)),
        dayTypes(),
      ]);
      const ctx: TrainingProposalContext = {
        today,
        planned: planned.map(plannedInfo),
        exercises: new Map(ex.map((e) => [e.id, { id: e.id, name: e.name, measure: e.measure }])),
        status: {
          recentWeeklyLoad: s.recentWeeklyLoad,
          sensitivity: s.sensitivity,
          readiness: { level: s.readiness.level, signals: s.readiness.signals },
        },
        nutritionDays: new Map(days.map((d) => [d.date, d])),
        dayTypes: types,
      };
      return finish('training_change', input, validateTrainingChange(input, ctx));
    },
    async propose_memory_update(input) {
      const ids = new Set((await memory()).map((m) => m.id));
      return finish(
        'memory',
        { title: 'Mémoire du coach', rationale: input.content },
        validateMemoryProposal(input, ids),
      );
    },
  };

  return {
    label: (name: string) => COACH_TOOL_LABELS[name] ?? name,
    async run(name: string, rawInput: unknown): Promise<ToolOutcome> {
      if (!(name in sportToolInputSchemas))
        return { isError: true, content: `Outil inconnu : ${name}.` };
      const tool = name as SportToolName;
      const parsed = sportToolInputSchemas[tool].safeParse(rawInput);
      if (!parsed.success) {
        const msg = parsed.error.issues
          .map((i) => `${i.path.join('.') || 'entrée'} : ${i.message}`)
          .join(' ; ');
        return { isError: true, content: `Entrée invalide. ${msg}` };
      }
      try {
        const handler = handlers[tool] as (i: unknown) => Promise<unknown>;
        const out = await handler(parsed.data);
        if (isOutcome(out)) return out;
        return { isError: false, content: JSON.stringify(out) };
      } catch (e) {
        console.error('sport coach tool error', tool, e);
        return {
          isError: true,
          content:
            'Lecture impossible pour le moment. Dis-le à l’utilisateur sans inventer de données.',
        };
      }
    },
  };
}

export type SportToolbox = ReturnType<typeof createSportToolbox>;
