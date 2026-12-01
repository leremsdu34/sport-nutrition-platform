import {
  CoachRequestError,
  createCoachService,
  sendCoachMessage,
  type CoachService,
} from '@tandem/api-client';
import type { CoachKind, CoachStreamEvent, MemoryCategory } from '@tandem/domain';
import type { CoachPreset } from '@tandem/validation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetch as expoFetch } from 'expo/fetch';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { useConsents, useProfileMutation } from '@/features/profile/hooks';
import { useSessionStore } from '@/lib/session';
import { supabase } from '@/lib/supabase';

export const coachKeys = {
  all: ['coach'] as const,
  conversations: (coach: CoachKind) => ['coach', 'conversations', coach] as const,
  messages: (id: string) => ['coach', 'messages', id] as const,
  proposals: (id: string) => ['coach', 'proposals', id] as const,
  memory: ['coach', 'memory'] as const,
};

export function useCoachService(): CoachService | null {
  const userId = useSessionStore((s) => s.session?.user.id);
  return useMemo(() => (supabase && userId ? createCoachService(supabase) : null), [userId]);
}

export function useAiConsent() {
  const consents = useConsents();
  const set = useProfileMutation((s, granted: boolean) => s.setConsent('ai_coach', granted));
  return {
    isPending: consents.isPending,
    granted: consents.data?.find((c) => c.consent_type === 'ai_coach')?.granted === true,
    grant: () => set.mutate(true),
    granting: set.isPending,
  };
}

export function useConversations(coach: CoachKind) {
  const s = useCoachService();
  return useQuery({
    queryKey: coachKeys.conversations(coach),
    queryFn: () => s!.listConversations(coach),
    enabled: s !== null,
  });
}

export function useMessages(conversationId: string | null) {
  const s = useCoachService();
  return useQuery({
    queryKey: coachKeys.messages(conversationId ?? 'none'),
    queryFn: () => s!.listMessages(conversationId!),
    enabled: s !== null && conversationId !== null,
  });
}

export function useProposals(conversationId: string | null) {
  const s = useCoachService();
  return useQuery({
    queryKey: coachKeys.proposals(conversationId ?? 'none'),
    queryFn: () => s!.listProposals(conversationId!),
    enabled: s !== null && conversationId !== null,
  });
}

/** Décision sur une proposition : appliquée en base par la RPC, puis tout est relu. */
export function useDecideProposal() {
  const s = useCoachService();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; decision: 'accept' | 'reject'; explicit?: boolean }) =>
      s!.decideProposal(v.id, v.decision, v.explicit ?? false),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: coachKeys.all });
      // Une proposition acceptée change les données nutrition ou le programme sportif.
      void qc.invalidateQueries({ queryKey: ['nutrition'] });
      void qc.invalidateQueries({ queryKey: ['sport'] });
    },
  });
}

export function useMemory() {
  const s = useCoachService();
  return useQuery({
    queryKey: coachKeys.memory,
    queryFn: () => s!.listMemory(),
    enabled: s !== null,
  });
}

export function useMemoryMutation<T>(fn: (s: CoachService, v: T) => Promise<unknown>) {
  const s = useCoachService();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: T) => fn(s!, v),
    onSettled: () => void qc.invalidateQueries({ queryKey: coachKeys.memory }),
  });
}
export type MemoryEdit = { id?: string; category: MemoryCategory; content: string };

/** Message en cours : texte reçu au fil de l'eau, outil consulté, propositions créées. */
export interface PendingTurn {
  userText: string;
  text: string;
  status: string | null;
  proposals: string[];
  error: string | null;
}

/** Conversation avec un coach : envoi, flux de la réponse, rechargement à la fin. */
export function useCoachChat(coach: CoachKind) {
  const qc = useQueryClient();
  const session = useSessionStore((s) => s.session);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingTurn | null>(null);
  const busy = useRef(false);

  const send = useCallback(
    async (message: string, preset: CoachPreset | null = null, screen: string | null = 'coach') => {
      const text = message.trim();
      if (!text || busy.current || !session) return;
      busy.current = true;
      setPending({ userText: text, text: '', status: null, proposals: [], error: null });
      let conv = conversationId;
      const update = (f: (p: PendingTurn) => PendingTurn) => setPending((p) => (p ? f(p) : p));
      const onEvent = (e: CoachStreamEvent) => {
        if (e.type === 'conversation') {
          conv = e.conversationId;
          setConversationId(e.conversationId);
        } else if (e.type === 'text')
          update((p) => ({ ...p, text: p.text + e.delta, status: null }));
        else if (e.type === 'reset') update((p) => ({ ...p, text: '' }));
        else if (e.type === 'status') update((p) => ({ ...p, status: `Je consulte ${e.label}…` }));
        else if (e.type === 'proposal') {
          update((p) => ({ ...p, proposals: [...p.proposals, e.proposalId] }));
          if (conv) void qc.invalidateQueries({ queryKey: coachKeys.proposals(conv) });
        } else if (e.type === 'error') update((p) => ({ ...p, error: e.message }));
      };
      try {
        await sendCoachMessage({
          supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL as string,
          anonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY as string,
          accessToken: session.access_token,
          request: { conversation_id: conv, message: text, screen, preset },
          coach,
          onEvent,
          // Toujours appeler fetch hors de l'objet d'options (sinon « Illegal invocation » sur le web).
          fetch: ((url: string, init: RequestInit) =>
            Platform.OS === 'web'
              ? globalThis.fetch(url, init)
              : expoFetch(url, init as never)) as never,
        });
        if (conv) {
          await Promise.all([
            qc.invalidateQueries({ queryKey: coachKeys.messages(conv) }),
            qc.invalidateQueries({ queryKey: coachKeys.proposals(conv) }),
          ]);
        }
        void qc.invalidateQueries({ queryKey: coachKeys.conversations(coach) });
        setPending((p) => (p && p.error ? p : null));
      } catch (e) {
        console.warn('coach', e instanceof Error ? e.message : e);
        const msg =
          e instanceof CoachRequestError
            ? e.message
            : 'Le coach n’a pas pu répondre. Vérifie ta connexion.';
        update((p) => ({ ...p, error: msg, status: null }));
      } finally {
        busy.current = false;
      }
    },
    [coach, conversationId, qc, session],
  );

  return {
    conversationId,
    open: (id: string | null) => {
      setPending(null);
      setConversationId(id);
    },
    pending,
    busy: pending !== null && pending.error === null,
    send,
    dismissError: () => setPending(null),
  };
}
