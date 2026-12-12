/**
 * Rappels (module notifications) : calcul pur des notifications à programmer sur le téléphone
 * pour les 7 prochains jours. L'app efface puis reprogramme tout à chaque ouverture et après
 * chaque changement de réglage : un rappel devenu inutile (état de forme lu, repas notés, séance
 * enregistrée) disparaît, et un utilisateur qui n'ouvre plus l'app cesse d'être relancé au bout
 * d'une semaine.
 *
 * Règles de contenu : le texte ne contient aucune mesure de santé (poids, sommeil, fatigue),
 * seulement le nom des séances et des rappels d'action. Au plus deux rappels le matin, deux le
 * soir, et le bilan le dernier jour de la semaine.
 *
 * Résumé du matin (demande de Remi du 12/12/2026, réglage notify_morning_summary) : le rappel du
 * matin devient « ta journée » : type de journée (high, moderate, low), séances prévues, état de
 * forme et météo, avec des émoticônes. L'état de forme n'est qu'un niveau (favorable, à
 * surveiller, à ménager), jamais une mesure ; il n'est donné que pour le prochain matin, le seul
 * qu'on sache évaluer. La notification reste locale : rien ne transite par un service push.
 */
import type { CarbLevel } from './nutrition';
import type { SportType } from './profile';
import type { ReadinessLevel } from './recovery';
import { addDays, startOfWeek } from './training';
import { weatherLine, type DailyWeather } from './weather';

export type ReminderKind =
  'morning' | 'coordination' | 'session_feedback' | 'food_log' | 'weekly_review';

export interface ReminderSettings {
  /** Rappel du matin « état de forme » (colonne historique notify_checkin). */
  notify_checkin: boolean;
  notify_training: boolean;
  notify_nutrition: boolean;
  notify_weekly_review: boolean;
  /** « HH:MM » ou « HH:MM:SS » (valeur lue en base). */
  reminder_morning: string;
  reminder_evening: string;
  week_starts_on: 1 | 7;
  /** Résumé du matin (type de journée, séances, forme, météo) à la place du rappel simple. */
  notify_morning_summary?: boolean;
}

export interface ReminderPlannedSession {
  id: string;
  scheduled_on: string;
  start_time: string | null;
  /** Titre de la séance ou nom du sport. */
  label: string;
  status: 'planned' | 'completed' | 'cancelled' | 'replaced';
  sport?: SportType;
  /** Nom du type d'activité (« Course à pied »), affiché avant le titre de la séance. */
  sport_label?: string;
  /** Objectifs de la séance (« Fractionné · intensité 8/10 · 6 × 800 m à 4:00/km »). */
  goal?: string | null;
  /** Notes de la séance (consigne du coach), raccourcies dans le résumé. */
  notes?: string | null;
  duration_min?: number | null;
  distance_m?: number | null;
}

/** Type de journée effectif d'une date (celui du plan, sinon le type par défaut). */
export interface ReminderDayType {
  name: string;
  carb_level: CarbLevel | null;
}

export interface ReminderActivity {
  id: string;
  local_date: string;
  label: string;
  rpe: number | null;
  planned_session_id: string | null;
}

export interface ReminderAlert {
  local_date: string;
  /** « warning » seulement : une information ne réveille pas le téléphone. */
  severity: string;
  title: string;
  status: string;
}

export interface ReminderInput {
  settings: ReminderSettings;
  /** Date du jour (AAAA-MM-JJ) et heure (HH:MM) dans le fuseau de l'utilisateur. */
  today: string;
  nowTime: string;
  /** Synthèse « état de forme » du jour déjà préparée (l'app a été ouverte). */
  formBriefReady: boolean;
  /** Au moins un aliment noté aujourd'hui. */
  foodLoggedToday: boolean;
  planned: readonly ReminderPlannedSession[];
  /** Activités d'aujourd'hui (pour le ressenti manquant). */
  activities: readonly ReminderActivity[];
  alerts: readonly ReminderAlert[];
  horizonDays?: number;
  /** Résumé du matin : type de journée par date (AAAA-MM-JJ). */
  dayTypes?: Readonly<Record<string, ReminderDayType>>;
  /** Résumé du matin : prévisions quotidiennes de la ville choisie. */
  weather?: readonly DailyWeather[];
  /** Résumé du matin : état de forme évalué pour une date (le prochain matin). */
  readiness?: { date: string; level: ReadinessLevel } | null;
}

export interface Reminder {
  /** Identifiant stable : « type:date ». */
  id: string;
  kind: ReminderKind;
  date: string;
  /** Heure locale « HH:MM ». */
  time: string;
  title: string;
  body: string;
  /** Écran ouvert au toucher (expo-router). */
  url: string;
}

export const REMINDER_HORIZON_DAYS = 7;
/** Heure du rappel du bilan, le dernier jour de la semaine. */
export const WEEKLY_REVIEW_TIME = '18:00';

const hhmm = (t: string) => t.slice(0, 5);
const quote = (s: string) => `« ${s} »`;
/** « 18:00 » → « 18 h », « 07:30 » → « 7 h 30 ». */
const clock = (t: string) => {
  const [h = '0', m = '00'] = hhmm(t).split(':');
  return `${Number(h)} h${m === '00' ? '' : ` ${m}`}`;
};

export const CARB_LEVEL_EMOJI: Record<CarbLevel, string> = {
  high: '🔥',
  moderate: '⚡',
  low: '🌿',
};
export const SPORT_EMOJI: Record<SportType, string> = {
  running: '🏃',
  strength_training: '🏋️',
  tennis: '🎾',
  cycling: '🚴',
  swimming: '🏊',
  hiking: '🥾',
  team_sports: '⚽',
  yoga_mobility: '🧘',
  other: '🏅',
};
const READINESS_LINE: Record<ReadinessLevel, string> = {
  favorable: '💪 Forme : favorable',
  watch: '👀 Forme : à surveiller',
  ease: '🧘 Forme : à ménager, écoute ton corps',
};

/** Titre du résumé : le type de journée seul (« 🔥 Journée high »). */
export function morningSummaryTitle(dayType: ReminderDayType | undefined): string {
  if (!dayType) return '🌅 Bonjour ! Voici ta journée';
  if (!dayType.carb_level) return `🌅 ${dayType.name}`;
  return `${CARB_LEVEL_EMOJI[dayType.carb_level]} Journée ${dayType.carb_level}`;
}

/**
 * Lignes du résumé : séances (au plus deux, avec leurs objectifs et notes ; null = rappels sport
 * coupés), forme, météo.
 */
export function morningSummaryLines(
  sessions: readonly ReminderPlannedSession[] | null,
  readiness: ReadinessLevel | null,
  weather: DailyWeather | undefined,
): string[] {
  const lines = (sessions ?? []).slice(0, 2).flatMap((p) => {
    const km = p.distance_m ? `${Math.round(p.distance_m / 100) / 10} km`.replace('.', ',') : null;
    const details = [
      p.duration_min ? `${p.duration_min} min` : null,
      km,
      p.start_time ? clock(p.start_time) : null,
    ].filter(Boolean);
    const name =
      p.sport_label && p.sport_label !== p.label ? `${p.sport_label} · ${p.label}` : p.label;
    const note = p.notes?.trim().replace(/\s+/g, ' ');
    return [
      `${p.sport ? SPORT_EMOJI[p.sport] : '🏅'} ${name}${details.length ? ` · ${details.join(' · ')}` : ''}`,
      p.goal ? `🎯 Objectif : ${p.goal}` : null,
      note ? `📝 ${note.length > 90 ? `${note.slice(0, 89).trimEnd()}…` : note}` : null,
    ].filter((l): l is string => l !== null);
  });
  if (sessions && sessions.length > 2) lines.push(`➕ ${sessions.length - 2} autre(s) séance(s)`);
  if (sessions && !sessions.length) lines.push('😴 Pas de séance prévue : place à la récupération');
  if (readiness) lines.push(READINESS_LINE[readiness]);
  if (weather) lines.push(weatherLine(weather));
  return lines;
}

export function planReminders(input: ReminderInput): Reminder[] {
  const s = input.settings;
  const morning = hhmm(s.reminder_morning);
  const evening = hhmm(s.reminder_evening);
  const horizon = input.horizonDays ?? REMINDER_HORIZON_DAYS;
  const now = hhmm(input.nowTime);
  const out: Reminder[] = [];
  const push = (r: Omit<Reminder, 'id'>) => out.push({ ...r, id: `${r.kind}:${r.date}` });

  for (let i = 0; i < horizon; i++) {
    const date = addDays(input.today, i);
    const isToday = i === 0;
    const sessions = input.planned
      .filter((p) => p.scheduled_on === date && p.status === 'planned')
      .sort((a, b) => (a.start_time ?? '99').localeCompare(b.start_time ?? '99'));

    // ---------- Matin : état de forme et programme du jour, en une seule notification ----------
    const wantsForm = s.notify_checkin && !(isToday && input.formBriefReady);
    const first = sessions[0];
    if (s.notify_morning_summary) {
      const readiness =
        s.notify_checkin && input.readiness?.date === date ? input.readiness.level : null;
      push({
        kind: 'morning',
        date,
        time: morning,
        title: morningSummaryTitle(input.dayTypes?.[date]),
        body: morningSummaryLines(
          s.notify_training ? sessions : null,
          readiness,
          input.weather?.find((w) => w.date === date),
        ).join('\n'),
        url: '/',
      });
    } else if (s.notify_training && first) {
      const others = sessions.length - 1;
      const time = first.start_time ? ` à ${clock(first.start_time)}` : '';
      push({
        kind: 'morning',
        date,
        time: morning,
        title: `Au programme : ${first.label}${others > 0 ? ` (+${others})` : ''}`,
        body: wantsForm
          ? `Séance prévue${time}. Ton coach fait le point sur ta forme pour l’adapter.`
          : `Séance prévue${time}. Bonne séance !`,
        url: wantsForm ? '/' : '/sport',
      });
    } else if (wantsForm) {
      push({
        kind: 'morning',
        date,
        time: morning,
        title: 'Ton état de forme du jour',
        body: 'Ton coach fait le point sur ta nuit, ta récupération et ta journée.',
        url: '/',
      });
    }

    // ---------- Matin : point de coordination ouvert ce jour-là ----------
    const alert = input.alerts.find(
      (a) => a.local_date === date && a.status === 'open' && a.severity === 'warning',
    );
    if (alert && (s.notify_training || s.notify_nutrition)) {
      push({
        kind: 'coordination',
        date,
        time: morning,
        title: 'Un point à vérifier aujourd’hui',
        body: alert.title,
        url: '/',
      });
    }

    // ---------- Soir : ressenti de la séance ----------
    if (s.notify_training) {
      const unrated = isToday
        ? input.activities.find((a) => a.local_date === date && a.rpe === null)
        : undefined;
      const linked = new Set(input.activities.map((a) => a.planned_session_id).filter(Boolean));
      const pending = sessions.find((p) => !linked.has(p.id));
      if (unrated) {
        push({
          kind: 'session_feedback',
          date,
          time: evening,
          title: 'Comment s’est passée ta séance ?',
          body: `Note ton ressenti pour ${quote(unrated.label)} : il sert au calcul de ta charge.`,
          url: `/sport/activite/${unrated.id}`,
        });
      } else if (pending) {
        push({
          kind: 'session_feedback',
          date,
          time: evening,
          title: 'Séance faite ?',
          body: `Enregistre ${quote(pending.label)} avec ton ressenti, ou déplace-la si elle n’a pas eu lieu.`,
          url: `/sport/prevue/${pending.id}`,
        });
      }
    }

    // ---------- Soir : journal alimentaire ----------
    if (s.notify_nutrition && !(isToday && input.foodLoggedToday)) {
      push({
        kind: 'food_log',
        date,
        time: evening,
        title: 'Ton journal du jour',
        body: 'Une minute pour noter tes repas ? Photo, recherche ou code-barres.',
        url: '/nutrition',
      });
    }

    // ---------- Dernier jour de la semaine : bilan ----------
    if (s.notify_weekly_review && addDays(startOfWeek(date, s.week_starts_on), 6) === date) {
      push({
        kind: 'weekly_review',
        date,
        time: WEEKLY_REVIEW_TIME,
        title: 'Ta semaine est bouclée',
        body: 'Charge, séances, alimentation : tes coachs en font le bilan demain à l’Accueil.',
        url: '/progression',
      });
    }
  }

  return out
    .filter((r) => r.date > input.today || r.time > now)
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
}

/**
 * Instant (ms depuis l'époque) d'une date et d'une heure locales dans un fuseau IANA. Une heure
 * qui n'existe pas (passage à l'heure d'été) est décalée d'une heure, comme sur une horloge.
 */
export function zonedTimeToEpoch(date: string, time: string, timeZone: string): number {
  const [y, mo, d] = date.split('-').map(Number) as [number, number, number];
  const [h, mi] = hhmm(time).split(':').map(Number) as [number, number];
  const wall = Date.UTC(y, mo - 1, d, h, mi);
  const offsetAt = (epoch: number) => {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).formatToParts(new Date(epoch));
    const n = (t: string) => Number(parts.find((p) => p.type === t)?.value);
    return (
      Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute'), n('second')) - epoch
    );
  };
  // Deux passes : l'écart du fuseau peut changer entre l'heure « murale » et l'instant réel.
  const first = wall - offsetAt(wall);
  const second = wall - offsetAt(first);
  return offsetAt(second) === offsetAt(first) ? second : Math.max(first, second);
}
