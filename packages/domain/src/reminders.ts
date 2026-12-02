/**
 * Rappels (module notifications) : calcul pur des notifications à programmer sur le téléphone
 * pour les 7 prochains jours. L'app efface puis reprogramme tout à chaque ouverture et après
 * chaque changement de réglage : un rappel devenu inutile (check-in fait, repas notés, séance
 * enregistrée) disparaît, et un utilisateur qui n'ouvre plus l'app cesse d'être relancé au bout
 * d'une semaine.
 *
 * Règles de contenu : le texte ne contient aucune mesure de santé (poids, sommeil, fatigue),
 * seulement le nom des séances et des rappels d'action. Au plus deux rappels le matin, deux le
 * soir, et le bilan le dernier jour de la semaine.
 */
import { addDays, startOfWeek } from './training';

export type ReminderKind =
  'morning' | 'coordination' | 'session_feedback' | 'food_log' | 'weekly_review';

export interface ReminderSettings {
  notify_checkin: boolean;
  notify_training: boolean;
  notify_nutrition: boolean;
  notify_weekly_review: boolean;
  /** « HH:MM » ou « HH:MM:SS » (valeur lue en base). */
  reminder_morning: string;
  reminder_evening: string;
  week_starts_on: 1 | 7;
}

export interface ReminderPlannedSession {
  id: string;
  scheduled_on: string;
  start_time: string | null;
  /** Titre de la séance ou nom du sport. */
  label: string;
  status: 'planned' | 'completed' | 'cancelled' | 'replaced';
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
  /** Consentement santé : sans lui, le check-in n'est pas proposé. */
  healthConsent: boolean;
  checkinDone: boolean;
  /** Au moins un aliment noté aujourd'hui. */
  foodLoggedToday: boolean;
  planned: readonly ReminderPlannedSession[];
  /** Activités d'aujourd'hui (pour le ressenti manquant). */
  activities: readonly ReminderActivity[];
  alerts: readonly ReminderAlert[];
  horizonDays?: number;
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

    // ---------- Matin : check-in et programme du jour, en une seule notification ----------
    const wantsCheckin = s.notify_checkin && input.healthConsent && !(isToday && input.checkinDone);
    const first = sessions[0];
    if (s.notify_training && first) {
      const others = sessions.length - 1;
      const time = first.start_time ? ` à ${clock(first.start_time)}` : '';
      push({
        kind: 'morning',
        date,
        time: morning,
        title: `Au programme : ${first.label}${others > 0 ? ` (+${others})` : ''}`,
        body: wantsCheckin
          ? `Séance prévue${time}. Commence par ton check-in : 30 secondes pour l’adapter à ta forme.`
          : `Séance prévue${time}. Bonne séance !`,
        url: wantsCheckin ? '/recuperation/checkin' : '/sport',
      });
    } else if (wantsCheckin) {
      push({
        kind: 'morning',
        date,
        time: morning,
        title: 'Ton check-in du matin',
        body: 'Sommeil, fatigue, courbatures : 30 secondes pour ajuster ta journée.',
        url: '/recuperation/checkin',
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
        body: 'Charge, récupération, séances : ton bilan de la semaine t’attend.',
        url: '/recuperation/bilan',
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
