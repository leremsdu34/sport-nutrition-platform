import type { ThemePreference } from '@tandem/domain';
import { useQuery } from '@tanstack/react-query';
import { useColorScheme } from 'react-native';

import { useSessionStore } from '@/lib/session';
import { supabase } from '@/lib/supabase';

/** Schéma de couleurs effectif : préférence du profil, sinon celui de l'appareil. */
export function useThemeScheme(): 'light' | 'dark' {
  const device = useColorScheme() === 'dark' ? 'dark' : 'light';
  const userId = useSessionStore((s) => s.session?.user.id);
  const { data } = useQuery({
    // Sous la clé du profil : invalidée à chaque modification des paramètres.
    queryKey: ['profile', 'theme', userId],
    queryFn: async (): Promise<ThemePreference> => {
      const { data: row, error } = await supabase!
        .from('user_preferences')
        .select('theme')
        .eq('user_id', userId!)
        .single();
      if (error) throw error;
      return row.theme;
    },
    enabled: Boolean(supabase && userId),
  });
  return data === 'light' || data === 'dark' ? data : device;
}
