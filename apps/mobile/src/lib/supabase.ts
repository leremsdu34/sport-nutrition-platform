import { createTandemClient } from '@tandem/api-client';
import { Platform } from 'react-native';
import { secureStorage } from './secure-storage';

export const isSupabaseConfigured = Boolean(
  process.env.EXPO_PUBLIC_SUPABASE_URL && process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
);

export const supabase = isSupabaseConfigured
  ? createTandemClient({
      url: process.env.EXPO_PUBLIC_SUPABASE_URL as string,
      anonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY as string,
      // Web : localStorage par défaut de supabase-js. Natif : trousseau.
      ...(Platform.OS === 'web' ? { detectSessionInUrl: true } : { storage: secureStorage }),
    })
  : null;
