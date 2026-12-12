// DIAGNOSTIC : tâche de fond retirée (expo-background-task, expo-task-manager) pour isoler le
// plantage au démarrage.
export const REMINDERS_REFRESH_TASK = 'tandem.reminders.refresh';
export async function registerRemindersRefresh(): Promise<void> {}
