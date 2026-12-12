import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';

import { supabase } from '@/lib/supabase';

import { remindersSupported, syncReminders } from './reminders';

/**
 * Résumé du matin : tâche de fond qui reprogramme les rappels quelques fois par jour (la nuit
 * surtout), pour que la notification du matin parte avec la météo et l'état de forme à jour même
 * si l'app n'a pas été ouverte depuis la veille. Le système choisit le moment exact.
 */
export const REMINDERS_REFRESH_TASK = 'tandem.reminders.refresh';
/** Intervalle minimal entre deux passages (minutes) : le système l'allonge souvent. */
const MINIMUM_INTERVAL_MIN = 180;

if (remindersSupported) {
  // Jamais d'erreur au chargement : ce module est importé par la mise en page racine.
  try {
    TaskManager.defineTask(REMINDERS_REFRESH_TASK, async () => {
      try {
        const session = supabase ? (await supabase.auth.getSession()).data.session : null;
        if (supabase && session) await syncReminders(supabase, session.user.id);
        return BackgroundTask.BackgroundTaskResult.Success;
      } catch {
        return BackgroundTask.BackgroundTaskResult.Failed;
      }
    });
  } catch (e) {
    console.warn('[Tandem] tâche de fond des rappels indisponible', e);
  }
}

/** Inscrit la tâche une fois (elle survit aux redémarrages de l'app). */
export async function registerRemindersRefresh(): Promise<void> {
  if (!remindersSupported) return;
  try {
    const status = await BackgroundTask.getStatusAsync();
    if (status !== BackgroundTask.BackgroundTaskStatus.Available) return;
    if (await TaskManager.isTaskRegisteredAsync(REMINDERS_REFRESH_TASK)) return;
    await BackgroundTask.registerTaskAsync(REMINDERS_REFRESH_TASK, {
      minimumInterval: MINIMUM_INTERVAL_MIN,
    });
  } catch {
    // Tâches de fond indisponibles : les rappels restent mis à jour à chaque ouverture.
  }
}
