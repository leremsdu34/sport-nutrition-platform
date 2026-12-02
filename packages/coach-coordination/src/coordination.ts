import {
  addDays,
  type CarbLevel,
  type CoordinationRule,
  type CoordinationSeverity,
  type CoordinationSuggestion,
  type EngineResult,
  type ReadinessLevel,
  type SportType,
} from '@tandem/domain';
import {
  DAY_TYPE_SUGGESTION_ALGORITHM,
  suggestDayType,
  SUGGESTION_THRESHOLDS,
  type DayTypeLike,
} from '@tandem/nutrition-engine';
import { inputsHash } from '@tandem/shared';

/**
 * Moteur de coordination entre les deux coachs (cahier § 10, Phase 0 § 12.1) : contrôle croisé
 * du programme sportif, du plan nutritionnel et de l'état du jour sur une fenêtre de 7 jours.
 *
 * Il ne parle jamais au modèle et n'applique rien : il produit des alertes, avec leurs raisons et
 * les données utilisées, que l'utilisateur accepte ou ignore. Garde-fous :
 *  - il ne propose jamais de baisser un apport (pas de restriction automatique) : seules les
 *    journées déjà planifiées trop « basses » pour leur séance sont signalées ;
 *  - aucune règle ne dépend des apports des jours précédents (pas de compensation) ;
 *  - l'état du jour ne change pas le programme : il invite à en parler au coach sportif.
 */
export const CROSS_CHECK_ALGORITHM = { id: 'coordination.cross_check', version: '1.0.0' } as const;

export const CROSS_CHECK_RULES = {
  /** Fenêtre contrôlée : aujourd'hui et les 6 jours suivants. */
  windowDays: 7,
  /** Effort considéré comme intense (même seuil que la suggestion de type de journée). */
  hardRpe: SUGGESTION_THRESHOLDS.hardRpe,
  /** Durée totale du jour considérée comme longue (min). */
  longMin: SUGGESTION_THRESHOLDS.longMin,
} as const;

export interface CoordinationSession {
  id: string;
  sport: SportType;
  title: string | null;
  durationMin: number | null;
  targetRpe: number | null;
}

export interface CoordinationPlanDay {
  id: string;
  updatedAt: string;
  dayTypeId: string | null;
}

export interface CoordinationDay {
  date: string;
  /** Séances encore prévues (statut « planned »). */
  sessions: readonly CoordinationSession[];
  /** Plan nutritionnel de la date, s'il existe. */
  plan: CoordinationPlanDay | null;
}

export interface CoordinationContext {
  today: string;
  days: readonly CoordinationDay[];
  dayTypes: readonly (DayTypeLike & { carb_level: CarbLevel | null })[];
  /** État du jour du moteur de récupération (null : pas assez d'éléments). */
  readiness: { level: ReadinessLevel | null; signals: readonly string[] } | null;
}

export interface CoordinationAlertDraft {
  rule: CoordinationRule;
  date: string;
  severity: CoordinationSeverity;
  owner: 'sport' | 'nutrition';
  title: string;
  reasons: string[];
  suggestion: CoordinationSuggestion | null;
  /** Données utilisées, journalisées avec la décision. */
  dataUsed: Record<string, unknown>;
  algorithms: string[];
  /** Empreinte des entrées de cette alerte : une alerte ignorée ne revient que si elles changent. */
  inputsHash: string;
}

const tag = (a: { id: string; version: string }) => `${a.id}@${a.version}`;
const WEEKDAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MONTHS = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
];

/** « aujourd'hui », « demain » ou « jeudi 10 décembre ». */
export function dayLabel(date: string, today: string): string {
  if (date === today) return 'aujourd’hui';
  if (date === addDays(today, 1)) return 'demain';
  const d = new Date(`${date}T12:00:00Z`);
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

const sessionName = (s: CoordinationSession) => s.title ?? 'séance';

function intensity(sessions: readonly CoordinationSession[]) {
  const counted = sessions.filter((s) => (s.durationMin ?? 0) > 0 || s.targetRpe != null);
  const totalMin = counted.reduce((t, s) => t + (s.durationMin ?? 0), 0);
  const hardOnes = counted.filter((s) => (s.targetRpe ?? 0) >= CROSS_CHECK_RULES.hardRpe);
  return {
    counted,
    totalMin,
    hardOnes,
    long: totalMin >= CROSS_CHECK_RULES.longMin,
    hard: hardOnes.length > 0,
  };
}

function sessionsUsed(sessions: readonly CoordinationSession[]) {
  return sessions.map((s) => ({
    id: s.id,
    sport: s.sport,
    title: s.title,
    duration_min: s.durationMin,
    target_rpe: s.targetRpe,
  }));
}

/**
 * Contrôle croisé (coordination.cross_check 1.0.0). Entrées identiques → alertes identiques,
 * dans le même ordre (date, puis règle).
 */
export function crossCheck(ctx: CoordinationContext): EngineResult<CoordinationAlertDraft[]> {
  const alerts: CoordinationAlertDraft[] = [];
  const typeById = new Map(ctx.dayTypes.map((t) => [t.id, t]));
  const last = addDays(ctx.today, CROSS_CHECK_RULES.windowDays - 1);
  const days = [...ctx.days]
    .filter((d) => d.date >= ctx.today && d.date <= last)
    .sort((a, b) => a.date.localeCompare(b.date));

  for (const day of days) {
    const when = dayLabel(day.date, ctx.today);
    const load = intensity(day.sessions);

    // ---------- Sport ↔ nutrition : type de journée déjà planifié ----------
    const planned = day.plan?.dayTypeId ? typeById.get(day.plan.dayTypeId) : undefined;
    if (day.plan && planned && load.counted.length) {
      const suggestion = suggestDayType(
        load.counted.map((s) => ({
          sport: s.sport,
          durationMin: s.durationMin,
          rpe: s.targetRpe,
          done: false,
        })),
        ctx.dayTypes,
      ).value;
      const better =
        suggestion.dayTypeId && suggestion.dayTypeId !== planned.id
          ? typeById.get(suggestion.dayTypeId)
          : undefined;
      // Jamais une suggestion plus basse que le type planifié, ni un type LOW.
      const usable = better && better.carb_level !== 'low' ? better : undefined;
      const action: CoordinationSuggestion | null = usable
        ? {
            kind: 'set_day_type',
            day_type_id: usable.id,
            day_type_name: usable.name,
            plan_day_id: day.plan.id,
            plan_updated_at: day.plan.updatedAt,
          }
        : null;
      const what = load.counted.map(sessionName).join(', ');
      const dataUsed = {
        sessions: sessionsUsed(load.counted),
        plan_day: { id: day.plan.id, day_type_id: planned.id, updated_at: day.plan.updatedAt },
        day_type: {
          name: planned.name,
          category: planned.category,
          carb_level: planned.carb_level,
        },
        suggested_day_type: usable ? { id: usable.id, name: usable.name } : null,
      };
      const hashOf = (rule: CoordinationRule) => inputsHash({ rule, date: day.date, ...dataUsed });

      if ((load.hard || load.long) && planned.carb_level === 'low') {
        alerts.push({
          rule: 'hard_session_low_carb',
          date: day.date,
          severity: 'warning',
          owner: 'nutrition',
          title: `${capitalize(when)} : séance ${load.hard ? 'intense' : 'longue'} un jour à glucides bas`,
          reasons: [
            `Séance prévue ${when} : ${what} (${load.totalMin} min${load.hard ? `, effort jusqu’à ${Math.max(...load.hardOnes.map((s) => s.targetRpe ?? 0))}/10` : ''}).`,
            `Ta journée est prévue « ${planned.name} », à glucides bas (LOW).`,
            'Une séance intense ou longue se prépare avec assez de glucides pour tenir l’effort et récupérer.',
            usable
              ? `Le moteur nutritionnel propose « ${usable.name} » pour ce jour.`
              : 'Crée un type de journée adapté à ce sport (glucides modérés ou élevés) pour recevoir une suggestion.',
          ],
          suggestion: action,
          dataUsed,
          algorithms: [tag(CROSS_CHECK_ALGORITHM), tag(DAY_TYPE_SUGGESTION_ALGORITHM)],
          inputsHash: hashOf('hard_session_low_carb'),
        });
      } else if (planned.category === 'rest') {
        alerts.push({
          rule: 'rest_type_on_session_day',
          date: day.date,
          severity: 'info',
          owner: 'nutrition',
          title: `${capitalize(when)} : journée « repos » alors qu’une séance est prévue`,
          reasons: [
            `Séance prévue ${when} : ${what} (${load.totalMin} min).`,
            `Ta journée est prévue « ${planned.name} », un type pour les jours sans séance.`,
            usable
              ? `Le moteur nutritionnel propose « ${usable.name} » pour ce jour.`
              : 'Garde ce type si c’est voulu ; rien n’est changé sans toi.',
          ],
          suggestion: action,
          dataUsed,
          algorithms: [tag(CROSS_CHECK_ALGORITHM), tag(DAY_TYPE_SUGGESTION_ALGORITHM)],
          inputsHash: hashOf('rest_type_on_session_day'),
        });
      }
    }

    // ---------- Récupération ↔ sport : état du jour (aujourd'hui et demain) ----------
    const level = ctx.readiness?.level ?? null;
    const soon = day.date === ctx.today || day.date === addDays(ctx.today, 1);
    if (soon && load.hard && (level === 'ease' || (level === 'watch' && day.date === ctx.today))) {
      const hardest = [...load.hardOnes].sort(
        (a, b) => (b.targetRpe ?? 0) - (a.targetRpe ?? 0),
      )[0]!;
      const rule: CoordinationRule =
        level === 'ease' ? 'hard_session_while_ease' : 'hard_session_while_watch';
      const dataUsed = {
        sessions: sessionsUsed(load.hardOnes),
        readiness: { level, signals: [...(ctx.readiness?.signals ?? [])] },
      };
      alerts.push({
        rule,
        date: day.date,
        severity: level === 'ease' ? 'warning' : 'info',
        owner: 'sport',
        title:
          level === 'ease'
            ? `${capitalize(when)} : séance intense alors que ton état est « à ménager »`
            : 'Séance intense aujourd’hui, état « à surveiller »',
        reasons: [
          `Séance prévue ${when} : ${sessionName(hardest)}, effort ${hardest.targetRpe}/10.`,
          level === 'ease'
            ? 'Ton état du jour est « à ménager » : le moteur de récupération conseille d’éviter l’intensité aujourd’hui et demain.'
            : 'Ton état du jour est « à surveiller » : garde l’intensité seulement si tu te sens bien.',
          ...(ctx.readiness?.signals ?? []).slice(0, 3),
          'Le coach sportif peut l’alléger ou la décaler ; rien ne change sans ta validation.',
        ].slice(0, 6),
        suggestion: {
          kind: 'ask_coach',
          coach: 'sport',
          prompt:
            level === 'ease'
              ? `Mon état du jour est « à ménager ». Ma séance « ${sessionName(hardest)} » de ${when} est-elle toujours adaptée ? Propose-moi un ajustement.`
              : `Mon état du jour est « à surveiller ». Ma séance « ${sessionName(hardest)} » d’aujourd’hui est-elle toujours adaptée ?`,
        },
        dataUsed,
        algorithms: [tag(CROSS_CHECK_ALGORITHM), 'recovery.readiness'],
        inputsHash: inputsHash({ rule, date: day.date, ...dataUsed }),
      });
    }
  }

  return {
    value: alerts,
    algorithm: CROSS_CHECK_ALGORITHM,
    inputsHash: inputsHash(ctx),
    dataQuality: 'declared',
    completeness: ctx.readiness?.level ? 1 : 0.75,
    warnings: [],
  };
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Contradiction vue depuis une proposition du coach sportif : séance intense ou longue placée
 * un jour déjà prévu à glucides bas. Renvoie l'avertissement à afficher sur la carte.
 */
export function lowCarbConflicts(
  sessions: readonly {
    scheduled_on: string;
    planned_duration_min: number | null;
    target_rpe: number | null;
  }[],
  nutritionDays: ReadonlyMap<string, { name: string; carb_level: CarbLevel | null }>,
): string[] {
  const byDay = new Map<string, { min: number; rpe: number }>();
  for (const s of sessions) {
    const cur = byDay.get(s.scheduled_on) ?? { min: 0, rpe: 0 };
    byDay.set(s.scheduled_on, {
      min: cur.min + (s.planned_duration_min ?? 0),
      rpe: Math.max(cur.rpe, s.target_rpe ?? 0),
    });
  }
  const out: string[] = [];
  for (const [date, v] of [...byDay].sort((a, b) => a[0].localeCompare(b[0]))) {
    const type = nutritionDays.get(date);
    if (type?.carb_level !== 'low') continue;
    if (v.rpe >= CROSS_CHECK_RULES.hardRpe || v.min >= CROSS_CHECK_RULES.longMin) {
      out.push(
        `Le ${date} est prévu « ${type.name} » (glucides bas) côté nutrition : après validation, l’app te proposera un type de journée adapté à la séance.`,
      );
    }
  }
  return out;
}
