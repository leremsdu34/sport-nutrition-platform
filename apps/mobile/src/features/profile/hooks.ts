import { createProfileService, type ProfileService } from '@tandem/api-client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { useSessionStore } from '@/lib/session';
import { supabase } from '@/lib/supabase';

export const profileKeys = {
  all: ['profile'] as const,
  bundle: ['profile', 'bundle'] as const,
  constraints: ['profile', 'constraints'] as const,
  weight: ['profile', 'weight'] as const,
  consents: ['profile', 'consents'] as const,
};

/** Service du profil de l'utilisateur connecté (null hors session ou sans configuration). */
export function useProfileService(): ProfileService | null {
  const userId = useSessionStore((s) => s.session?.user.id);
  return useMemo(
    () => (supabase && userId ? createProfileService(supabase, userId) : null),
    [userId],
  );
}

export function useProfile() {
  const service = useProfileService();
  return useQuery({
    queryKey: profileKeys.bundle,
    queryFn: () => service!.load(),
    enabled: service !== null,
  });
}

export function useConstraints(enabled = true) {
  const service = useProfileService();
  return useQuery({
    queryKey: profileKeys.constraints,
    queryFn: () => service!.listConstraints(),
    enabled: service !== null && enabled,
  });
}

export function useLatestWeight(enabled: boolean) {
  const service = useProfileService();
  return useQuery({
    queryKey: profileKeys.weight,
    queryFn: () => service!.latestWeight(),
    enabled: service !== null && enabled,
  });
}

export function useConsents() {
  const service = useProfileService();
  return useQuery({
    queryKey: profileKeys.consents,
    queryFn: () => service!.listConsents(),
    enabled: service !== null,
  });
}

/** Mutation du profil : invalide toutes les requêtes du profil une fois terminée. */
export function useProfileMutation<TInput>(
  run: (s: ProfileService, input: TInput) => Promise<unknown>,
) {
  const service = useProfileService();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: TInput) => {
      if (!service) throw new Error('Session absente');
      return run(service, input);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: profileKeys.all }),
  });
}
