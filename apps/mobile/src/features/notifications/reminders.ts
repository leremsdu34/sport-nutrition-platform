import {
  createCoordinationService,
  createNutritionService,
  createProfileService,
  createRecoveryService,
  createTrainingService,
  type TandemClient,
} from '@tandem/api-client';
import { addDays, planReminders, zonedTimeToEpoch, type ReminderInput } from '@tandem/domain';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { sportLabels } from '@/features/sport/labels';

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
    description: 'Check-in, séances, journal alimentaire et bilan de la semaine.',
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
  const [planned, activities, checkins, entries, alerts] = await Promise.all([
    safe(training.listPlanned(today, addDays(today, 6)), []),
    safe(training.listActivities({ from: today, to: today }), []),
    bundle.healthConsent
      ? safe(createRecoveryService(client).listCheckins(today, today), [])
      : Promise.resolve([]),
    safe(createNutritionService(client).listEntries(today, today), []),
    safe(createCoordinationService(client).listOpen(today), []),
  ]);
  const p = bundle.preferences;
  const input: ReminderInput = {
    settings: {
      notify_checkin: p.notify_checkin,
      notify_training: p.notify_training,
      notify_nutrition: p.notify_nutrition,
      notify_weekly_review: p.notify_weekly_review,
      reminder_morning: p.reminder_morning,
      reminder_evening: p.reminder_evening,
      week_starts_on: p.week_starts_on === 7 ? 7 : 1,
    },
    today,
    nowTime: timeIn(tz),
    healthConsent: bundle.healthConsent,
    checkinDone: checkins.length > 0,
    foodLoggedToday: entries.length > 0,
    planned: planned.map((s) => ({
      id: s.id,
      scheduled_on: s.scheduled_on,
      start_time: s.start_time,
      label: s.title ?? sportLabels[s.sport],
      status: s.status,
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
