import type { Database } from '@tandem/domain';
import { createClient, type SupportedStorage } from '@supabase/supabase-js';

export interface TandemClientConfig {
  url: string;
  /** Clé publique (anon / publishable). Jamais la clé service_role côté client. */
  anonKey: string;
  /** Stockage de session : SecureStore sur mobile, localStorage sur le web. */
  storage?: SupportedStorage;
  /** true sur le web (retour des liens magiques / OAuth dans l'URL). */
  detectSessionInUrl?: boolean;
}

export function createTandemClient(config: TandemClientConfig) {
  if (!config.url || !config.anonKey) {
    throw new Error(
      'Configuration Supabase manquante : EXPO_PUBLIC_SUPABASE_URL et EXPO_PUBLIC_SUPABASE_ANON_KEY',
    );
  }
  if (/service_role/.test(decodeJwtRole(config.anonKey))) {
    throw new Error('Clé service_role refusée côté client');
  }
  return createClient<Database>(config.url, config.anonKey, {
    auth: {
      ...(config.storage ? { storage: config.storage } : {}),
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: config.detectSessionInUrl ?? false,
      flowType: 'pkce',
    },
  });
}

export type TandemClient = ReturnType<typeof createTandemClient>;

function decodeJwtRole(key: string): string {
  const payload = key.split('.')[1];
  if (!payload) return '';
  try {
    const json = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))) as {
      role?: string;
    };
    return json.role ?? '';
  } catch {
    return '';
  }
}
