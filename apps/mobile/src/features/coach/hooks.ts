import {
  CoachDocumentError,
  CoachRequestError,
  createCoachService,
  sendCoachMessage,
  uploadCoachDocument,
  type CoachMessageRow,
  type CoachService,
} from '@tandem/api-client';
import {
  COACH_DOCUMENT_MAX_PER_MESSAGE,
  type CoachKind,
  type CoachStreamEvent,
  type MemoryCategory,
} from '@tandem/domain';
import type { CoachPreset } from '@tandem/validation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetch as expoFetch } from 'expo/fetch';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { pickCoachDocument } from '@/features/coach/documents';
import { useConsents, useProfileMutation } from '@/features/profile/hooks';
import { useSessionStore } from '@/lib/session';
import { supabase } from '@/lib/supabase';

export const coachKeys = {
  all: ['coach'] as const,
  conversations: (coach: CoachKind | 'all') => ['coach', 'conversations', coach] as const,
  day: (coach: CoachKind, date: string) => ['coach', 'day-conversation', coach, date] as const,
  messages: (id: string) => ['coach', 'messages', id] as const,
  proposals: (id: string) => ['coach', 'proposals', id] as const,
  documents: (id: string) => ['coach', 'documents', id] as const,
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

/** Conversations d'un coach, ou de tous les coachs (null : onglet Coach). */
export function useConversations(coach: CoachKind | null) {
  const s = useCoachService();
  return useQuery({
    queryKey: coachKeys.conversations(coach ?? 'all'),
    queryFn: () => s!.listConversations(coach),
    enabled: s !== null,
  });
}

/** Échange sur une journée ouvert depuis la carte du coach (écran Nutrition ou Sport). */
export function useDayConversation(coach: CoachKind, date: string) {
  const s = useCoachService();
  return useQuery({
    queryKey: coachKeys.day(coach, date),
    queryFn: () => s!.findDayConversation(coach, date),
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
  /** Noms des documents joints au message. */
  documents: string[];
  text: string;
  status: string | null;
  proposals: string[];
  error: string | null;
  /** Messages déjà chargés au moment de l'envoi : ceux qui arrivent ensuite sont ce tour-ci. */
  knownIds: ReadonlySet<string>;
}

/**
 * Le message envoyé est enregistré en base dès le début du tour : dès que la conversation est
 * rechargée (nouvelle conversation, retour dans l'appli…), il revient de la base alors que la
 * bulle « en cours » l'affiche déjà. On repère ces échos pour ne pas afficher le message deux fois
 * (signalé par Remi le 13/12/2026), de même pour la réponse enregistrée à la fin du tour.
 */
export function pendingEchoes(
  messages: readonly CoachMessageRow[] | undefined,
  pending: PendingTurn | null,
): { user: boolean; reply: boolean } {
  if (!pending || !messages) return { user: false, reply: false };
  const fresh = messages.filter((m) => !pending.knownIds.has(m.id));
  const user = fresh.some((m) => m.role === 'user' && m.content.trim() === pending.userText);
  const reply = user && !pending.error && fresh.some((m) => m.role === 'assistant');
  return { user, reply };
}

/** Conversation avec un coach : envoi, flux de la réponse, rechargement à la fin. */
export function useCoachChat(coach: CoachKind, initialConversation: string | null = null) {
  const qc = useQueryClient();
  const session = useSessionStore((s) => s.session);
  const [conversationId, setConversationId] = useState<string | null>(initialConversation);
  const [pending, setPending] = useState<PendingTurn | null>(null);
  const busy = useRef(false);

  const send = useCallback(
    async (
      message: string,
      preset: CoachPreset | null = null,
      screen: string | null = 'coach',
      documents: readonly { id: string; name: string }[] = [],
      /** Journée affichée dont parle l'utilisateur (carte du coach, écran Nutrition ou Sport). */
      day: string | null = null,
    ) => {
      const text = message.trim();
      if (!text || busy.current || !session) return false;
      busy.current = true;
      const loaded = conversationId
        ? qc.getQueryData<CoachMessageRow[]>(coachKeys.messages(conversationId))
        : [];
      setPending({
        userText: text,
        documents: documents.map((d) => d.name),
        text: '',
        status: null,
        proposals: [],
        error: null,
        knownIds: new Set((loaded ?? []).map((m) => m.id)),
      });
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
          request: {
            conversation_id: conv,
            message: text,
            screen,
            preset,
            ...(documents.length ? { document_ids: documents.map((d) => d.id) } : {}),
            ...(day ? { day } : {}),
          },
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
            qc.invalidateQueries({ queryKey: coachKeys.documents(conv) }),
          ]);
        }
        void qc.invalidateQueries({ queryKey: ['coach', 'conversations'] });
        void qc.invalidateQueries({ queryKey: ['coach', 'day-conversation'] });
        setPending((p) => (p && p.error ? p : null));
      } catch (e) {
        console.warn('coach', e instanceof Error ? e.message : e);
        const msg =
          e instanceof CoachRequestError
            ? e.message
            : 'Le coach n’a pas pu répondre. Vérifie ta connexion.';
        update((p) => ({ ...p, error: msg, status: null }));
        return false;
      } finally {
        busy.current = false;
      }
      return true;
    },
    [coach, conversationId, qc, session],
  );

  return {
    coach,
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

export function useConversationDocuments(conversationId: string | null) {
  const s = useCoachService();
  return useQuery({
    queryKey: coachKeys.documents(conversationId ?? 'none'),
    queryFn: () => s!.listDocuments(conversationId!),
    enabled: s !== null && conversationId !== null,
  });
}

/** Document joint au prochain message : lecture en cours, prêt, ou en erreur. */
export interface Attachment {
  key: string;
  name: string;
  status: 'reading' | 'ready' | 'error';
  id?: string;
  kind?: string;
  error?: string;
}

/**
 * Documents joints au prochain message : choix sur l'appareil, envoi au serveur qui en lit le
 * texte (coach-document), puis envoi avec le message. Trois au plus.
 */
export function useAttachments(coach: CoachKind) {
  const session = useSessionStore((s) => s.session);
  const [items, setItems] = useState<Attachment[]>([]);
  const patch = (key: string, p: Partial<Attachment>) =>
    setItems((list) => list.map((a) => (a.key === key ? { ...a, ...p } : a)));

  const add = useCallback(async () => {
    if (!session) return;
    const picked = await pickCoachDocument();
    if (picked.status === 'cancelled') return;
    const key = `${Date.now()}-${Math.random()}`;
    if (picked.status === 'error') {
      setItems((l) => [...l, { key, name: 'Document', status: 'error', error: picked.message }]);
      return;
    }
    setItems((l) => [...l, { key, name: picked.doc.name, status: 'reading' }]);
    try {
      const doc = await uploadCoachDocument({
        supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL as string,
        anonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY as string,
        accessToken: session.access_token,
        request: {
          coach,
          name: picked.doc.name,
          mime: picked.doc.mime,
          data_base64: picked.doc.base64,
        },
        fetch: (url, init) => globalThis.fetch(url, init),
      });
      patch(key, { status: 'ready', id: doc.id, kind: doc.kind });
    } catch (e) {
      patch(key, {
        status: 'error',
        error:
          e instanceof CoachDocumentError ? e.message : 'La lecture du document n’a pas abouti.',
      });
    }
  }, [coach, session]);

  const ready = items.filter(
    (a): a is Attachment & { id: string } => a.status === 'ready' && !!a.id,
  );
  return {
    items,
    ready: ready.map((a) => ({ id: a.id, name: a.name })),
    reading: items.some((a) => a.status === 'reading'),
    full: items.filter((a) => a.status !== 'error').length >= COACH_DOCUMENT_MAX_PER_MESSAGE,
    add,
    remove: (key: string) => setItems((l) => l.filter((a) => a.key !== key)),
    clear: () => setItems([]),
  };
}
