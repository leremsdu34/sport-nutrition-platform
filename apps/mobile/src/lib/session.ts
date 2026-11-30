import type { Session } from '@supabase/supabase-js';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { create } from 'zustand';
import { supabase } from './supabase';

interface SessionState {
  session: Session | null;
  ready: boolean;
}

export const useSessionStore = create<SessionState>(() => ({ session: null, ready: false }));

/** Synchronise la session Supabase avec le store ; à monter une fois à la racine. */
export function useSessionBootstrap() {
  useEffect(() => {
    if (!supabase) {
      useSessionStore.setState({ ready: true });
      return;
    }
    const client = supabase;
    client.auth
      .getSession()
      .then(({ data }) => useSessionStore.setState({ session: data.session, ready: true }));
    const { data: sub } = client.auth.onAuthStateChange((_event, session) =>
      useSessionStore.setState({ session }),
    );

    // Sur mobile, le rafraîchissement du jeton ne tourne qu'au premier plan.
    const appState =
      Platform.OS === 'web'
        ? null
        : AppState.addEventListener('change', (s) =>
            s === 'active' ? client.auth.startAutoRefresh() : client.auth.stopAutoRefresh(),
          );
    return () => {
      sub.subscription.unsubscribe();
      appState?.remove();
    };
  }, []);
}
