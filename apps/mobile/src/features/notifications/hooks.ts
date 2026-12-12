import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { useRouter, type Href } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { useSessionStore } from '@/lib/session';
import { supabase } from '@/lib/supabase';

import { registerRemindersRefresh } from './background';
import {
  reminderPermission,
  remindersSupported,
  requestReminderPermission,
  syncReminders,
} from './reminders';

// Rappel reçu app ouverte : affiché comme une notification normale.
if (remindersSupported) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

/** L'autorisation est demandée une seule fois d'office ; ensuite, depuis Paramètres. */
const ASKED_KEY = 'tandem.reminders.asked';
const DEBOUNCE_MS = 3_000;

export const reminderKeys = { permission: ['reminders', 'permission'] as const };

export function useReminderPermission() {
  return useQuery({
    queryKey: reminderKeys.permission,
    queryFn: reminderPermission,
    enabled: remindersSupported,
  });
}

/** Relance la programmation des rappels (après un changement de réglage, par exemple). */
export function useResyncReminders() {
  const userId = useSessionStore((s) => s.session?.user.id);
  return useCallback(() => {
    if (supabase && userId) void syncReminders(supabase, userId).catch(() => undefined);
  }, [userId]);
}

export function useAskReminderPermission() {
  const qc = useQueryClient();
  const resync = useResyncReminders();
  return useCallback(async () => {
    const p = await requestReminderPermission();
    qc.setQueryData(reminderKeys.permission, p);
    resync();
    return p;
  }, [qc, resync]);
}

/**
 * Monté une fois dans l'espace connecté : programme les rappels à l'ouverture, au retour sur
 * l'app et après chaque enregistrement (check-in, repas, séance, réglages), et ouvre l'écran
 * du rappel touché.
 */
export function useReminders() {
  const userId = useSessionStore((s) => s.session?.user.id);
  const qc = useQueryClient();
  const router = useRouter();
  const resync = useResyncReminders();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Ouverture : autorisation demandée la première fois, puis programmation.
  useEffect(() => {
    if (!remindersSupported || !userId) return;
    let cancelled = false;
    void (async () => {
      try {
        if (
          (await reminderPermission()) === 'undetermined' &&
          !(await SecureStore.getItemAsync(ASKED_KEY))
        ) {
          await SecureStore.setItemAsync(ASKED_KEY, '1');
          qc.setQueryData(reminderKeys.permission, await requestReminderPermission());
        }
      } catch {
        // Autorisation indisponible : les rappels restent coupés.
      }
      if (!cancelled) {
        resync();
        void registerRemindersRefresh();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, qc, resync]);

  // Retour sur l'app et enregistrements : programmation regroupée.
  useEffect(() => {
    if (!remindersSupported || !userId) return;
    const later = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(resync, DEBOUNCE_MS);
    };
    const app = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        void qc.invalidateQueries({ queryKey: reminderKeys.permission });
        later();
      }
    });
    const mutations = qc.getMutationCache().subscribe((e) => {
      if (e.type === 'updated' && e.action.type === 'success') later();
    });
    return () => {
      app.remove();
      mutations();
      if (timer.current) clearTimeout(timer.current);
    };
  }, [userId, qc, resync]);

  // Rappel touché (app ouverte ou lancée par le rappel) : ouverture de l'écran concerné.
  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (!remindersSupported || !userId) return;
    const open = (response: Notifications.NotificationResponse | null) => {
      if (!response) return;
      const id = response.notification.request.identifier;
      const url = (response.notification.request.content.data as { url?: unknown } | null)?.url;
      if (handled.current === id || typeof url !== 'string' || !url.startsWith('/')) return;
      handled.current = id;
      router.push(url as Href);
      void Notifications.clearLastNotificationResponseAsync().catch(() => undefined);
    };
    void Notifications.getLastNotificationResponseAsync()
      .then(open)
      .catch(() => undefined);
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, [userId, router]);
}
