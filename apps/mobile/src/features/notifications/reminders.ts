import {
  createCoachService,
  createCoordinationService,
  createIntegrationService,
  createNutritionService,
  createProfileService,
  createRecoveryService,
  createTrainingService,
  type ProfileBundle,
  type TandemClient,
} from '@tandem/api-client';
import {
  addDays,
  planReminders,
  zonedTimeToEpoch,
  type LoadSensitivity,
  type ReadinessLevel,
  type ReminderDayType,
  type ReminderInput,
  type StructureItem,
} from '@tandem/domain';
import { structureSummary } from '@tandem/coach-coordination';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { dayTypeFor } from '@/features/nutrition/model';
import { analyzeRecovery, RECOVERY_WINDOW_DAYS } from '@/features/recovery/hooks';
import { sessionTypeLabel } from '@/features/sport/components';
import { sportLabels } from '@/features/sport/labels';

import { fetchForecast, phonePosition } from './weather';

/** Canal Android des rappels (réglable par l'utilisateur dans les paramètres du téléphone). */
export const REMINDER_CHANNEL = 'rappels';
/** Marque des notifications programmées par Tandem (seules celles-ci sont effacées). */
const SOURCE = 'tandem.reminders';

export const remindersSupported = Platform.OS === 'android' || Platform.OS === 'ios';

export type ReminderPermission = 'granted' | 'denied' | 'undetermined';

export async function reminderPermission(): Promise<ReminderPermission> {
  if (!remindersSupported) return 'denied';
  const p = await Notifications.getPermissionsAsync();
  if (p.granted) return 'granted';
  return p.canAskAgain ? 'undetermined' : 'denied';
}

export async function requestReminderPermission(): Promise<ReminderPermission> {
  if (!remindersSupported) return 'denied';
  await ensureChannel();
  const p = await Notifications.requestPermissionsAsync();
  if (p.granted) return 'granted';
  return p.canAskAgain ? 'undetermined' : 'denied';
}

async function ensureChannel() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(REMINDER_CHANNEL, {
    name: 'Rappels',
    description: 'État de forme, séances, journal alimentaire et bilan de la semaine.',
    // Exporté par un « export * » que la règle import/namespace ne suit pas (typecheck OK).
    // eslint-disable-next-line import/namespace
    importance: Notifications.AndroidImportance.DEFAULT,
  });
}

/** Heure « HH:MM » dans un fuseau. */
function timeIn(timeZone: string, at = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(at);
  } catch {
    return at.toTimeString().slice(0, 5);
  }
}

function dateIn(timeZone: string, at = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(at);
  } catch {
    return at.toISOString().slice(0, 10);
  }
}

/** Lecture tolérante : une source indisponible n'empêche pas les autres rappels. */
async function safe<T>(p: Promise<T>, fallback: T): Promise<T> {
  try {
    return await p;
  } catch {
    return fallback;
  }
}

let running: Promise<number> | null = null;

/**
 * Relit les réglages et les données du jour, efface les rappels Tandem programmés et
 * reprogramme ceux des 7 prochains jours. Renvoie le nombre de rappels programmés. Ne demande
 * jamais l'autorisation : sans elle, rien n'est programmé.
 */
export function syncReminders(client: TandemClient, userId: string): Promise<number> {
  if (!remindersSupported) return Promise.resolve(0);
  running ??= doSync(client, userId).finally(() => {
    running = null;
  });
  return running;
}

async function doSync(client: TandemClient, userId: string): Promise<number> {
  if ((await reminderPermission()) !== 'granted') {
    await clearReminders();
    return 0;
  }
  const bundle = await createProfileService(client, userId).load();
  const tz = bundle.profile.timezone || 'Europe/Paris';
  const today = dateIn(tz);
  const training = createTrainingService(client);
  const [planned, activities, briefs, entries, alerts, exercises] = await Promise.all([
    safe(training.listPlanned(today, addDays(today, 6)), []),
    safe(training.listActivities({ from: today, to: today }), []),
    safe(createCoachService(client).listDailyBriefs(today), []),
    safe(createNutritionService(client).listEntries(today, today), []),
    safe(createCoordinationService(client).listOpen(today), []),
    safe(training.listExercises(), []),
  ]);
  const exerciseNames = new Map(
    exercises.map((e) => [e.id, { id: e.id, name: e.name, measure: e.measure }]),
  );
  const p = bundle.preferences;
  const summary = p.notify_morning_summary;
  // Résumé du matin : le prochain matin est aujourd'hui avant l'heure du rappel, sinon demain.
  const nextMorning = timeIn(tz) < p.reminder_morning.slice(0, 5) ? today : addDays(today, 1);
  // Météo : position du téléphone si choisie, sinon (ou indisponible) la ville choisie.
  const city =
    p.weather_place && p.weather_latitude !== null && p.weather_longitude !== null
      ? { name: p.weather_place, latitude: p.weather_latitude, longitude: p.weather_longitude }
      : null;
  const place =
    summary && p.weather_use_location ? ((await safe(phonePosition(), null)) ?? city) : city;
  const [dayTypes, weather, readiness] = summary
    ? await Promise.all([
        safe(loadDayTypes(client, today), {}),
        place ? safe(fetchForecast(place, tz), []) : Promise.resolve([]),
        p.notify_checkin ? safe(loadReadiness(client, bundle, nextMorning), null) : null,
      ])
    : [{}, [], null];
  const input: ReminderInput = {
    settings: {
      notify_checkin: p.notify_checkin,
      notify_training: p.notify_training,
      notify_nutrition: p.notify_nutrition,
      notify_weekly_review: p.notify_weekly_review,
      reminder_morning: p.reminder_morning,
      reminder_evening: p.reminder_evening,
      week_starts_on: p.week_starts_on === 7 ? 7 : 1,
      notify_morning_summary: summary,
    },
    dayTypes,
    weather,
    readiness: readiness ? { date: nextMorning, level: readiness } : null,
    today,
    nowTime: timeIn(tz),
    formBriefReady: briefs.some((b) => b.brief === 'day' && b.versions > 0),
    foodLoggedToday: entries.length > 0,
    planned: planned.map((s) => ({
      id: s.id,
      scheduled_on: s.scheduled_on,
      start_time: s.start_time,
      label: s.title ?? sportLabels[s.sport],
      status: s.status,
      sport: s.sport,
      sport_label: sportLabels[s.sport],
      goal: sessionGoal(s, exerciseNames),
      notes: s.notes,
      duration_min: s.planned_duration_min,
      distance_m: s.planned_distance_m,
    })),
    activities: activities.map((a) => ({
      id: a.id,
      local_date: a.local_date,
      label: a.title ?? sportLabels[a.sport],
      rpe: a.rpe,
      planned_session_id: a.planned_session_id,
    })),
    alerts,
  };
  const reminders = planReminders(input);

  await ensureChannel();
  await clearReminders();
  const now = Date.now();
  let count = 0;
  for (const r of reminders) {
    const at = zonedTimeToEpoch(r.date, r.time, tz);
    if (at <= now) continue;
    await Notifications.scheduleNotificationAsync({
      identifier: r.id,
      content: { title: r.title, body: r.body, data: { url: r.url, source: SOURCE, kind: r.kind } },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: at,
        channelId: REMINDER_CHANNEL,
      },
    });
    count += 1;
  }
  return count;
}

/**
 * Objectifs d'une séance prévue pour le résumé du matin : type de séance, intensité visée et
 * corps de séance (blocs répétés et parties courues, sans échauffement ni retour au calme ;
 * exercices pour la musculation).
 */
function sessionGoal(
  s: Parameters<typeof sessionTypeLabel>[0] & { target_rpe: number | null; structure: unknown },
  exercises: Parameters<typeof structureSummary>[1],
): string | null {
  const items = (Array.isArray(s.structure) ? s.structure : []) as StructureItem[];
  const main = items.filter(
    (i) => i.kind === 'repeat' || i.kind === 'run' || i.kind === 'exercise',
  );
  const body = main.length ? structureSummary(main, exercises) : null;
  const parts = [
    sessionTypeLabel(s),
    s.target_rpe ? `intensité ${s.target_rpe}/10` : null,
    body && body.length > 120 ? `${body.slice(0, 119).trimEnd()}…` : body,
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}

/** Type de journée effectif des 7 prochains jours (plan, sinon type par défaut). */
async function loadDayTypes(
  client: TandemClient,
  today: string,
): Promise<Record<string, ReminderDayType>> {
  const nutrition = createNutritionService(client);
  const [types, plan] = await Promise.all([
    nutrition.listDayTypes(),
    nutrition.listPlan(today, addDays(today, 6)),
  ]);
  const out: Record<string, ReminderDayType> = {};
  for (let i = 0; i < 7; i++) {
    const date = addDays(today, i);
    const { type } = dayTypeFor(
      plan.find((d) => d.day.local_date === date)?.day.day_type_id,
      types,
    );
    if (type) out[date] = { name: type.name, carb_level: type.carb_level };
  }
  return out;
}

/** État de forme évalué pour une date : même calcul que la carte de l'Accueil. */
async function loadReadiness(
  client: TandemClient,
  bundle: ProfileBundle,
  date: string,
): Promise<ReadinessLevel | null> {
  const training = createTrainingService(client);
  const consent = bundle.healthConsent;
  const from = addDays(date, -RECOVERY_WINDOW_DAYS);
  const [activities, sets, health, metrics, sleeps] = await Promise.all([
    training.listActivities({}),
    training.listSets(),
    consent ? training.listActivityHealth() : Promise.resolve([]),
    consent ? createRecoveryService(client).listMetrics(from, date) : Promise.resolve([]),
    consent ? createIntegrationService(client).listSleep(from, date) : Promise.resolve([]),
  ]);
  return analyzeRecovery({
    today: date,
    activities,
    sets,
    health,
    metrics,
    sleeps,
    birthDate: bundle.profile.birth_date,
    biologicalSex: bundle.profile.biological_sex,
    sensitivity: (bundle.training.load_sensitivity ?? 'standard') as LoadSensitivity,
    healthConsent: consent,
  }).readiness.value.level;
}

/** Efface les rappels programmés par Tandem (déconnexion, autorisation retirée). */
export async function clearReminders(): Promise<void> {
  if (!remindersSupported) return;
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((n) => (n.content.data as { source?: string } | null)?.source === SOURCE)
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
}
