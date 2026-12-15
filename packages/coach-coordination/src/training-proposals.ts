import {
  addDays,
  startOfWeek,
  type CarbLevel,
  type CheckinLike,
  type LoadEntry,
  type LoadSensitivity,
  type ProposalComputed,
  type RecoveryMetricLike,
  type RunningSessionType,
  type SessionDraft,
  type SportType,
  type StrengthFormat,
  type StructureItem,
  type TennisSessionType,
  type TrainingChangePayload,
  type TrainingDayTypeView,
  type TrainingOperationView,
  type ValidationLevel,
  formatHoursMinutes,
} from '@tandem/domain';
import {
  assessReadiness,
  loadMetrics,
  SENSITIVITY_PARAMS,
  weeklyLoads,
  type LoadMetrics,
  type Readiness,
} from '@tandem/recovery-engine';
import {
  sessionLoads,
  sessionRpeLoad,
  sessionsMissingRpe,
  type LoadActivityLike,
} from '@tandem/training-engine';
import {
  plannedSessionInputSchema,
  type SessionSpec,
  type SessionUpdate,
  type StepInput,
  type TrainingChangeInput,
} from '@tandem/validation';
import { CROSS_CHECK_RULES, lowCarbConflicts } from './coordination';
import type { ProposalCheck } from './nutrition-proposals';

/**
 * Contrôle des changements de programme proposés par le coach sportif (cahier § 9 et § 10.4,
 * Phase 0 § 12). Le modèle propose ; ce module range les séances au format de l'app, vérifie
 * les dates, les séances visées et les exercices, puis compare la charge prévue (durée × effort,
 * méthode sRPE du moteur d'entraînement) à la charge réalisée récente et à l'état du jour du
 * moteur de récupération. Les chiffres de la carte viennent d'ici.
 */
export const TRAINING_VALIDATION_ALGORITHM = {
  id: 'coach.training_validation',
  version: '1.4.0',
} as const;

export const TRAINING_RULES = {
  /** Horizon d'un changement de programme : 12 semaines. */
  maxDaysAhead: 84,
  /** Effort considéré comme intense (échelle CR-10). */
  hardRpe: 7,
  /** Jours où l'état « à ménager » déconseille une séance intense (avertissement, jamais un refus). */
  easeDays: 2,
  /** Marge au-delà du seuil de variation hebdomadaire avant l'avertissement de hausse brutale. */
  strongWarningMargin: 0.2,
  /** Au-delà, la confirmation est explicite (bloc ou grosse réorganisation). */
  maxSimpleOperations: 3,
  /** Semaines d'historique minimales pour comparer une charge prévue. */
  minHistoryWeeks: 4,
} as const;

const algorithmTag = (a: { id: string; version: string }) => `${a.id}@${a.version}`;

const RUNNING = new Set<string>([
  'easy',
  'repetitions',
  'intervals',
  'threshold',
  'long_run',
  'recovery',
  'free_run',
  'run_walk',
]);
const STRENGTH = new Set<string>(['traditional', 'circuit', 'hiit', 'hirt']);
const TENNIS = new Set<string>(['match', 'training', 'technique', 'physical']);

export interface PlannedInfo {
  id: string;
  sport: SportType;
  title: string | null;
  scheduled_on: string;
  start_time: string | null;
  planned_duration_min: number | null;
  planned_distance_m: number | null;
  target_rpe: number | null;
  running_type: RunningSessionType | null;
  strength_format: StrengthFormat | null;
  tennis_type: TennisSessionType | null;
  structure: StructureItem[];
  notes: string | null;
  status: 'planned' | 'completed' | 'cancelled' | 'replaced';
  updated_at: string;
}

export interface ExerciseInfo {
  id: string;
  name: string;
  measure: 'reps' | 'time';
}

export interface TrainingStatus {
  today: string;
  sensitivity: LoadSensitivity;
  srpe: LoadMetrics | null;
  /** Charge sRPE réalisée des 6 dernières semaines complètes (de la plus ancienne à la plus récente). */
  weeks: { weekStart: string; load: number; sessions: number }[];
  /** Moyenne des 4 dernières semaines complètes ; null sans 4 semaines d'historique. */
  recentWeeklyLoad: number | null;
  /**
   * Volume réalisé : minutes de séance par semaine, moyenne des 4 dernières semaines complètes
   * (null sans 4 semaines d'historique). Base des avertissements de la carte depuis le 15/12/2026
   * (demande de Remi : les chiffres des séances, pas la charge ni les notes d'effort).
   */
  recentWeeklyMinutes: number | null;
  readiness: Readiness;
  missingRpe: number;
}

/**
 * État d'entraînement du jour, avec les moteurs (même calcul que la rubrique Récupération de
 * l'app, méthode sRPE).
 */
export function trainingStatus(input: {
  today: string;
  activities: readonly (LoadActivityLike & { local_date: string })[];
  checkins: readonly CheckinLike[];
  metrics: readonly RecoveryMetricLike[];
  sensitivity: LoadSensitivity;
  /** Voir ReadinessInput.measuredOnly. */
  measuredOnly?: boolean;
}): TrainingStatus {
  const { today } = input;
  const past = input.activities.filter((a) => a.local_date <= today);
  const loads: LoadEntry[] = past.flatMap((a) => sessionLoads(a));
  const historyStart = past.length
    ? past.reduce((m, a) => (a.local_date < m ? a.local_date : m), today)
    : null;
  const srpe =
    historyStart && loads.some((l) => l.method === 'srpe')
      ? loadMetrics(loads, 'srpe', historyStart, today)
      : null;
  const thisWeek = startOfWeek(today);
  const weekStarts = [6, 5, 4, 3, 2, 1].map((k) => addDays(thisWeek, -7 * k));
  const weeks = weeklyLoads(loads, 'srpe', weekStarts);
  const enough =
    historyStart !== null && historyStart <= addDays(thisWeek, -7 * TRAINING_RULES.minHistoryWeeks);
  const last4 = weeks.slice(-4);
  const recentWeeklyLoad = enough
    ? Math.round(last4.reduce((s, w) => s + w.load, 0) / last4.length)
    : null;
  const minutesOf = (w: string) =>
    past
      .filter((a) => startOfWeek(a.local_date) === w)
      .reduce((s, a) => s + a.duration_s / 60, 0);
  const recentWeeklyMinutes = enough
    ? Math.round(weekStarts.slice(-4).reduce((s, w) => s + minutesOf(w), 0) / 4)
    : null;
  const missing = sessionsMissingRpe(past.filter((a) => a.local_date >= addDays(today, -6)));
  const readiness = assessReadiness({
    date: today,
    checkins: input.checkins,
    metrics: input.metrics,
    srpe,
    missingRpe: missing.length,
    sensitivity: input.sensitivity,
    measuredOnly: input.measuredOnly ?? false,
  }).value;
  return {
    today,
    sensitivity: input.sensitivity,
    srpe,
    weeks,
    recentWeeklyLoad,
    recentWeeklyMinutes,
    readiness,
    missingRpe: missing.length,
  };
}

export interface TrainingProposalContext {
  today: string;
  /** Séances prévues de la fenêtre utile (semaines touchées par le changement). */
  planned: readonly PlannedInfo[];
  exercises: ReadonlyMap<string, ExerciseInfo>;
  status: Pick<TrainingStatus, 'recentWeeklyMinutes' | 'sensitivity'> & {
    readiness: Pick<Readiness, 'level' | 'signals'>;
  };
  /**
   * Types de journée déjà planifiés côté nutrition, par date (coordination) : une séance intense
   * ou longue placée un jour à glucides bas est signalée.
   */
  nutritionDays?: ReadonlyMap<
    string,
    { name: string; carb_level: CarbLevel | null; day_type_id?: string | null }
  >;
  /** Types de journée de l'utilisateur, pour inscrire HIGH / MODERATE / LOW avec les séances. */
  dayTypes?: readonly { id: string; name: string; carb_level: CarbLevel | null }[];
}

/** Séance structurée : étapes « à plat » du modèle → format de planned_sessions.structure. */
export function toStructure(steps: readonly StepInput[]): StructureItem[] {
  const run = (s: {
    kind: 'warmup' | 'run' | 'recovery' | 'cooldown';
    duration_s: number | null;
    distance_m: number | null;
    pace_min_s_per_km: number | null;
    pace_max_s_per_km: number | null;
    note: string | null;
  }): StructureItem => ({
    kind: s.kind,
    ...(s.duration_s != null ? { duration_s: s.duration_s } : {}),
    ...(s.distance_m != null ? { distance_m: s.distance_m } : {}),
    ...(s.pace_min_s_per_km != null ? { pace_min_s_per_km: s.pace_min_s_per_km } : {}),
    ...(s.pace_max_s_per_km != null ? { pace_max_s_per_km: s.pace_max_s_per_km } : {}),
    ...(s.note ? { note: s.note } : {}),
  });
  return steps.map((s) => {
    if (s.kind === 'repeat') {
      return {
        kind: 'repeat',
        times: s.times ?? 0,
        steps: (s.steps ?? []).map((x) => run(x) as Exclude<StructureItem, { kind: 'repeat' }>),
      } as StructureItem;
    }
    if (s.kind === 'exercise') {
      return {
        kind: 'exercise',
        exercise_id: s.exercise_id ?? '',
        sets: s.sets ?? 0,
        ...(s.reps != null ? { reps: s.reps } : {}),
        ...(s.duration_s != null ? { duration_s: s.duration_s } : {}),
        ...(s.load_kg != null ? { load_kg: s.load_kg } : {}),
        ...(s.rest_s != null ? { rest_s: s.rest_s } : {}),
      };
    }
    return run({ ...s, kind: s.kind });
  });
}

function subtypes(sport: SportType, type: string | null) {
  return {
    running_type:
      sport === 'running' && type && RUNNING.has(type) ? (type as RunningSessionType) : null,
    strength_format:
      sport === 'strength_training' && type && STRENGTH.has(type) ? (type as StrengthFormat) : null,
    tennis_type:
      sport === 'tennis' && type && TENNIS.has(type) ? (type as TennisSessionType) : null,
  };
}
function typeMatches(sport: SportType, type: string | null): boolean {
  if (!type) return true;
  if (sport === 'running') return RUNNING.has(type);
  if (sport === 'strength_training') return STRENGTH.has(type);
  if (sport === 'tennis') return TENNIS.has(type);
  return false;
}

function draftOf(spec: SessionSpec): SessionDraft {
  return {
    sport: spec.sport,
    title: spec.title,
    scheduled_on: spec.scheduled_on,
    start_time: spec.start_time,
    planned_duration_min: spec.planned_duration_min,
    planned_distance_m: spec.planned_distance_m,
    target_rpe: spec.target_rpe,
    ...subtypes(spec.sport, spec.session_type),
    structure: toStructure(spec.steps),
    notes: spec.notes,
  };
}

/** Champs modifiés (null = inchangé), et séance résultante. */
function applyUpdate(base: PlannedInfo, u: SessionUpdate) {
  const changes: Partial<SessionDraft> = {};
  const sport = u.sport ?? base.sport;
  if (u.sport !== null && u.sport !== base.sport) changes.sport = u.sport;
  if (u.title !== null) changes.title = u.title;
  if (u.scheduled_on !== null && u.scheduled_on !== base.scheduled_on)
    changes.scheduled_on = u.scheduled_on;
  if (u.start_time !== null) changes.start_time = u.start_time;
  if (u.planned_duration_min !== null) changes.planned_duration_min = u.planned_duration_min;
  if (u.planned_distance_m !== null) changes.planned_distance_m = u.planned_distance_m;
  if (u.target_rpe !== null) changes.target_rpe = u.target_rpe;
  if (u.session_type !== null || changes.sport) {
    const currentType = base.running_type ?? base.strength_format ?? base.tennis_type;
    Object.assign(changes, subtypes(sport, u.session_type ?? currentType));
  }
  if (u.steps !== null) changes.structure = toStructure(u.steps);
  if (u.notes !== null) changes.notes = u.notes;
  const after: SessionDraft = {
    sport: base.sport,
    title: base.title,
    scheduled_on: base.scheduled_on,
    start_time: base.start_time?.slice(0, 5) ?? null,
    planned_duration_min: base.planned_duration_min,
    planned_distance_m: base.planned_distance_m,
    target_rpe: base.target_rpe,
    running_type: base.running_type,
    strength_format: base.strength_format,
    tennis_type: base.tennis_type,
    structure: base.structure,
    notes: base.notes,
    ...changes,
  };
  return { changes, after };
}

const SPORT_LABELS: Record<SportType, string> = {
  running: 'Course à pied',
  strength_training: 'Musculation',
  tennis: 'Tennis',
  cycling: 'Vélo',
  swimming: 'Natation',
  hiking: 'Randonnée',
  team_sports: 'Sport collectif',
  yoga_mobility: 'Yoga et mobilité',
  other: 'Autre sport',
};

const plannedLoad = (s: { planned_duration_min: number | null; target_rpe: number | null }) =>
  s.planned_duration_min && s.target_rpe
    ? sessionRpeLoad(s.planned_duration_min * 60, s.target_rpe)
    : null;

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
function stepText(s: Exclude<StructureItem, { kind: 'repeat' | 'exercise' }>): string {
  const size =
    s.distance_m != null
      ? s.distance_m >= 1000
        ? `${String(s.distance_m / 1000).replace('.', ',')} km`
        : `${s.distance_m} m`
      : `${Math.round((s.duration_s ?? 0) / 60) || 1} min`;
  const pace =
    s.pace_min_s_per_km != null
      ? ` à ${mmss(s.pace_min_s_per_km)}${s.pace_max_s_per_km != null && s.pace_max_s_per_km !== s.pace_min_s_per_km ? `-${mmss(s.pace_max_s_per_km)}` : ''}/km`
      : '';
  return `${size}${pace}`;
}

/** Résumé lisible d'une séance structurée, pour la carte. */
export function structureSummary(
  structure: readonly StructureItem[],
  exercises: ReadonlyMap<string, ExerciseInfo>,
): string | null {
  if (!structure.length) return null;
  const parts = structure.map((s) => {
    if (s.kind === 'repeat') return `${s.times} × (${s.steps.map(stepText).join(' + ')})`;
    if (s.kind === 'exercise') {
      const name = exercises.get(s.exercise_id)?.name ?? 'exercice';
      const what = s.reps != null ? `${s.reps}` : `${s.duration_s ?? 0} s`;
      return `${name} ${s.sets} × ${what}${s.load_kg != null ? ` à ${String(s.load_kg).replace('.', ',')} kg` : ''}`;
    }
    const label = {
      warmup: 'échauffement',
      run: 'course',
      recovery: 'récup',
      cooldown: 'retour au calme',
    }[s.kind];
    return `${label} ${stepText(s)}`;
  });
  return parts.join(', ').slice(0, 300);
}

function sessionErrors(
  draft: SessionDraft,
  label: string,
  ctx: TrainingProposalContext,
  errors: string[],
) {
  const parsed = plannedSessionInputSchema.safeParse(draft);
  if (!parsed.success) {
    errors.push(
      `${label} : ${parsed.error.issues.map((i) => `${i.path.join('.') || 'séance'} ${i.message}`).join(' ; ')}.`,
    );
  }
  const max = addDays(ctx.today, TRAINING_RULES.maxDaysAhead);
  if (draft.scheduled_on < ctx.today || draft.scheduled_on > max) {
    errors.push(`${label} : la date doit être entre le ${ctx.today} et le ${max}.`);
  }
  for (const s of draft.structure) {
    if (s.kind === 'exercise' && !ctx.exercises.has(s.exercise_id)) {
      errors.push(`${label} : exercice inconnu (utilise un identifiant de get_exercise_library).`);
    }
    if (s.kind === 'repeat' && draft.sport !== 'running') {
      errors.push(`${label} : les répétitions d'étapes sont réservées à la course à pied.`);
    }
    if (s.kind === 'exercise' && draft.sport === 'running') {
      errors.push(`${label} : un exercice de renforcement va dans une séance de musculation.`);
    }
  }
}

export function validateTrainingChange(
  input: TrainingChangeInput,
  ctx: TrainingProposalContext,
): ProposalCheck<TrainingChangePayload> {
  const errors: string[] = [];
  const warnings: string[] = [];
  const byId = new Map(ctx.planned.map((p) => [p.id, p]));
  const touched = new Set<string>();

  const creates = input.creates.map((spec, i) => {
    const label = `Nouvelle séance ${i + 1}`;
    if (!typeMatches(spec.sport, spec.session_type)) {
      errors.push(`${label} : type « ${spec.session_type} » incompatible avec le sport.`);
    }
    const draft = draftOf(spec);
    sessionErrors(draft, label, ctx, errors);
    return draft;
  });

  const target = (id: string, label: string) => {
    const base = byId.get(id);
    if (!base) {
      errors.push(`${label} : séance prévue introuvable (utilise un id de get_training_calendar).`);
      return null;
    }
    if (touched.has(id)) {
      errors.push(`${label} : une même séance ne peut être visée qu'une fois.`);
      return null;
    }
    touched.add(id);
    if (base.status !== 'planned') {
      errors.push(`${label} : la séance n'est plus prévue (${base.status}).`);
      return null;
    }
    if (base.scheduled_on < ctx.today) {
      errors.push(`${label} : une séance passée ne se modifie pas.`);
      return null;
    }
    return base;
  };

  const updates = input.updates.flatMap((u, i) => {
    const label = `Modification ${i + 1}`;
    const base = target(u.planned_session_id, label);
    if (!base) return [];
    const { changes, after } = applyUpdate(base, u);
    if (!Object.keys(changes).length) {
      errors.push(`${label} : aucun champ ne change.`);
      return [];
    }
    if (!typeMatches(after.sport, u.session_type)) {
      errors.push(`${label} : type « ${u.session_type} » incompatible avec le sport.`);
    }
    sessionErrors(after, label, ctx, errors);
    return [{ base, changes, after }];
  });

  const cancels = input.cancels.flatMap((id, i) => {
    const base = target(id, `Annulation ${i + 1}`);
    return base ? [base] : [];
  });

  if (errors.length) return { ok: false, errors };

  // ---------- Volume prévu par semaine (minutes), avant et après ----------
  const removed = new Set([...updates.map((u) => u.base.id), ...cancels.map((c) => c.id)]);
  const before = ctx.planned.filter((p) => p.status === 'planned' && p.scheduled_on >= ctx.today);
  const after: SessionDraft[] = [
    ...before.filter((p) => !removed.has(p.id)),
    ...updates.map((u) => u.after),
    ...creates,
  ];
  const weekSet = new Set<string>();
  for (const d of [
    ...creates.map((c) => c.scheduled_on),
    ...updates.flatMap((u) => [u.base.scheduled_on, u.after.scheduled_on]),
    ...cancels.map((c) => c.scheduled_on),
  ])
    weekSet.add(startOfWeek(d));
  const sumWeek = (
    list: readonly {
      scheduled_on: string;
      planned_duration_min: number | null;
      target_rpe: number | null;
    }[],
    w: string,
  ) => {
    const inWeek = list.filter((s) => startOfWeek(s.scheduled_on) === w);
    const minutes = inWeek.map((s) => s.planned_duration_min);
    return {
      load: Math.round(minutes.reduce<number>((s, x) => s + (x ?? 0), 0)),
      unknown: minutes.filter((x) => !x).length,
    };
  };
  const weeks = [...weekSet].sort().map((w) => {
    const b = sumWeek(before, w);
    const a = sumWeek(after, w);
    return { week_start: w, before: b.load, after: a.load, unknown_sessions: a.unknown };
  });

  const params = SENSITIVITY_PARAMS[ctx.status.sensitivity];
  const recent = ctx.status.recentWeeklyMinutes;
  const sessionOps = creates.length + updates.length + cancels.length;
  const checks = sessionOps
    ? [
        'Séances vérifiées (dates, sport, structure, exercices).',
        'Volume prévu = durées des séances de la semaine, comparé au volume réellement fait.',
      ]
    : [];
  if (!sessionOps) {
    // Types de journée seuls : le volume ne change pas.
  } else if (recent && recent > 0) {
    checks.push(`Comparé à ton volume réalisé récent (moyenne de 4 semaines : ${formatHoursMinutes(recent)}).`);
    for (const w of weeks) {
      if (w.after <= w.before) continue;
      const ratio = w.after / recent;
      // Le volume ne bloque jamais une proposition (demande de l'utilisateur) : elle est
      // programmée telle quelle, avec un avertissement sur la carte.
      if (ratio > params.weeklyChange + TRAINING_RULES.strongWarningMargin) {
        warnings.push(
          `Semaine du ${w.week_start} : ${formatHoursMinutes(w.after)} de séances prévues, soit ${Math.round(ratio * 100)} % de ton volume récent (${formatHoursMinutes(recent)} par semaine). Au-delà de ${Math.round((params.weeklyChange + TRAINING_RULES.strongWarningMargin) * 100)} %, la hausse est brutale : surveille ta récupération (sommeil, FC de repos) et allège une séance si la fatigue s'installe.`,
        );
      } else if (ratio > params.weeklyChange) {
        warnings.push(
          `Semaine du ${w.week_start} : volume prévu en hausse nette (${Math.round(ratio * 100)} % de ton volume récent). Surveille ton sommeil et ta FC de repos.`,
        );
      }
    }
  } else {
    warnings.push(
      'Pas encore 4 semaines de séances enregistrées : le volume prévu ne peut pas être comparé. Commence prudemment.',
    );
  }
  if (weeks.some((w) => w.unknown_sessions > 0)) {
    warnings.push(
      'Des séances n’ont pas de durée : elles ne sont pas comptées dans le volume.',
    );
  }

  // ---------- État du jour (moteur de récupération) ----------
  const level = ctx.status.readiness.level;
  const changed: SessionDraft[] = [...creates, ...updates.map((u) => u.after)];
  const soon = (d: string, n: number) => d >= ctx.today && d < addDays(ctx.today, n);
  const hard = (s: SessionDraft) => (s.target_rpe ?? 0) >= TRAINING_RULES.hardRpe;
  if (level === 'ease') {
    const bad = changed.filter((s) => soon(s.scheduled_on, TRAINING_RULES.easeDays) && hard(s));
    if (bad.length) {
      warnings.push(
        `Ton état du jour est « à ménager » (sommeil, FC de repos, VFC) : une séance intense aujourd'hui ou demain est risquée. Garde-la si tu te sens bien, sinon allège-la ou décale-la.`,
      );
    }
  } else if (level === 'watch' && changed.some((s) => soon(s.scheduled_on, 2) && hard(s))) {
    warnings.push(
      'Ton état du jour est « à surveiller » : garde la séance intense seulement si tu te sens bien.',
    );
  }
  if (
    ctx.status.readiness.signals.some((s) => s.code === 'pain') &&
    changed.some((s) => soon(s.scheduled_on, 3))
  ) {
    warnings.push(
      'Tu as signalé une douleur : si elle persiste, consulte un professionnel de santé avant de reprendre l’intensité.',
    );
  }

  // Séances intenses deux jours de suite.
  const hardDays = [...new Set(after.filter(hard).map((s) => s.scheduled_on))].sort();
  for (let i = 1; i < hardDays.length; i++) {
    if (addDays(hardDays[i - 1] as string, 1) === hardDays[i]) {
      const day = hardDays[i] as string;
      if (changed.some((s) => s.scheduled_on === day || s.scheduled_on === hardDays[i - 1])) {
        warnings.push(
          `Deux séances intenses de suite (${hardDays[i - 1]} et ${day}) : prévois au moins un jour plus calme entre les deux.`,
        );
      }
    }
  }
  // ---------- Types de journée (carb cycling) programmés avec les séances ----------
  const dayTypes = planDayTypes(input.day_types, after, ctx, errors, warnings);
  if (input.day_types.length) {
    checks.push(
      'Types de journée vérifiés : les tiens, pas de glucides bas un jour de séance intense ou longue.',
    );
  }
  if (errors.length) return { ok: false, errors };
  if (!sessionOps && !dayTypes.payload.length) {
    return {
      ok: false,
      errors: ['Aucun changement : ces types de journée sont déjà inscrits à ces dates.'],
    };
  }

  // ---------- Coordination avec le plan nutritionnel ----------
  const nutritionDays = new Map(ctx.nutritionDays ?? []);
  for (const d of dayTypes.views) {
    nutritionDays.set(d.date, { name: d.name, carb_level: d.carb_level });
  }
  if (nutritionDays.size && sessionOps) {
    const conflicts = lowCarbConflicts(
      after.filter((s) => changed.some((c) => c.scheduled_on === s.scheduled_on)),
      nutritionDays,
    );
    if (conflicts.length) {
      checks.push('Comparée à ton plan nutritionnel (types de journée déjà prévus).');
      warnings.push(...conflicts);
    }
  }

  // ---------- Carte ----------
  const view = (
    op: TrainingOperationView['op'],
    s: SessionDraft | PlannedInfo,
    previous: string | null = null,
  ): TrainingOperationView => ({
    op,
    sport: s.sport,
    title: s.title ?? SPORT_LABELS[s.sport],
    date: s.scheduled_on,
    previous_date: previous,
    duration_min: s.planned_duration_min,
    target_rpe: s.target_rpe,
    load: plannedLoad(s),
    summary: structureSummary(s.structure, ctx.exercises),
  });
  const operations = [
    ...cancels.map((c) => view('cancel', c)),
    ...updates.map((u) =>
      view(
        'update',
        u.after,
        u.after.scheduled_on !== u.base.scheduled_on ? u.base.scheduled_on : null,
      ),
    ),
    ...creates.map((c) => view('create', c)),
  ].sort((a, b) => a.date.localeCompare(b.date));

  const count = sessionOps + dayTypes.payload.length;
  const validationLevel: ValidationLevel =
    input.block || count > TRAINING_RULES.maxSimpleOperations ? 'confirm_explicit' : 'confirm';
  const computed: ProposalComputed = {
    training: {
      operations,
      weeks,
      recent_weekly_load: recent,
      volume_unit: 'min',
      readiness: level,
      ...(dayTypes.views.length ? { day_types: dayTypes.views } : {}),
    },
    checks,
    warnings,
  };
  return {
    ok: true,
    payload: {
      creates,
      updates: updates.map((u) => ({
        id: u.base.id,
        base_updated_at: u.base.updated_at,
        changes: u.changes,
      })),
      cancels: cancels.map((c) => ({ id: c.id, base_updated_at: c.updated_at })),
      block: input.block && creates.length > 1,
      ...(dayTypes.payload.length ? { day_types: dayTypes.payload } : {}),
    },
    computed,
    validationLevel,
    algorithms: [algorithmTag(TRAINING_VALIDATION_ALGORITHM)],
  };
}

/**
 * Types de journée demandés avec le programme : un par date, parmi ceux de l'utilisateur,
 * de la date du jour à l'horizon du programme. Pas de glucides bas un jour de séance intense
 * ou longue (même règle que le plan alimentaire). Un type déjà inscrit n'est pas repris.
 */
function planDayTypes(
  requested: readonly { date: string; day_type_id: string }[],
  after: readonly SessionDraft[],
  ctx: TrainingProposalContext,
  errors: string[],
  warnings: string[],
): {
  payload: NonNullable<TrainingChangePayload['day_types']>;
  views: TrainingDayTypeView[];
} {
  const payload: NonNullable<TrainingChangePayload['day_types']> = [];
  const views: TrainingDayTypeView[] = [];
  if (!requested.length) return { payload, views };
  const types = new Map((ctx.dayTypes ?? []).map((t) => [t.id, t]));
  if (!types.size) {
    errors.push(
      'Aucun type de journée : l’utilisateur doit d’abord créer ses types (Alimentation › Types de journée).',
    );
    return { payload, views };
  }
  const max = addDays(ctx.today, TRAINING_RULES.maxDaysAhead);
  const seen = new Set<string>();
  for (const d of [...requested].sort((a, b) => a.date.localeCompare(b.date))) {
    if (seen.has(d.date)) {
      errors.push(`Type de journée : une seule date ${d.date} par proposition.`);
      continue;
    }
    seen.add(d.date);
    if (d.date < ctx.today || d.date > max) {
      errors.push(
        `Type de journée : la date doit être entre le ${ctx.today} et le ${max} (${d.date}).`,
      );
      continue;
    }
    const type = types.get(d.day_type_id);
    if (!type) {
      errors.push(
        `Type de journée inconnu le ${d.date} : utilise un id de day_types_available (get_training_calendar).`,
      );
      continue;
    }
    const sessions = after.filter((s) => s.scheduled_on === d.date);
    const minutes = sessions.reduce((t, s) => t + (s.planned_duration_min ?? 0), 0);
    const hard = sessions.some((s) => (s.target_rpe ?? 0) >= CROSS_CHECK_RULES.hardRpe);
    if (type.carb_level === 'low' && (hard || minutes >= CROSS_CHECK_RULES.longMin)) {
      errors.push(
        `Le ${d.date} a une séance intense ou longue : pas de journée « ${type.name} » (glucides bas) ce jour-là.`,
      );
      continue;
    }
    if (type.carb_level === 'high' && !sessions.length) {
      warnings.push(
        `Le ${d.date} est prévu « ${type.name} » (glucides élevés) sans séance ce jour-là.`,
      );
    }
    const current = ctx.nutritionDays?.get(d.date) ?? null;
    const base = current?.day_type_id ?? null;
    if (base === type.id) continue;
    payload.push({ date: d.date, day_type_id: type.id, base_day_type_id: base });
    views.push({
      date: d.date,
      name: type.name,
      carb_level: type.carb_level,
      previous: current && base ? current.name : null,
      sessions: sessions.map((s) => s.title ?? SPORT_LABELS[s.sport]),
    });
  }
  return { payload, views };
}
