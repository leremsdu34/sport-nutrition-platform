import type {
  CoachBrief,
  CoachDocumentErrorCode,
  CoachErrorCode,
  CoachKind,
  CoachStreamEvent,
  Database,
  MemoryCategory,
} from '@tandem/domain';
import {
  COACH_DOCUMENT_ENDPOINT,
  coachDocumentRequestSchema,
  type CoachDocumentRequest,
  COACH_ENDPOINTS,
  coachMemoryInputSchema,
  coachMessageRequestSchema,
  type CoachMemoryInput,
  type CoachMessageRequest,
} from '@tandem/validation';
import { addDays, COACH_LIMITS, coachDayTitle, type CoachUsage } from '@tandem/domain';
import type { TandemClient } from './client';

type Tables = Database['public']['Tables'];
export type CoachConversationRow = Tables['coach_conversations']['Row'];
export type CoachMessageRow = Tables['coach_messages']['Row'];
export type CoachProposalRow = Tables['coach_proposals']['Row'];
export type CoachMemoryRow = Tables['coach_memory_items']['Row'];
/** Document importé, sans son texte (lu par le serveur seulement). */
export type CoachDocumentInfo = Pick<
  Tables['coach_documents']['Row'],
  | 'id'
  | 'coach'
  | 'conversation_id'
  | 'name'
  | 'mime'
  | 'size_bytes'
  | 'kind'
  | 'title'
  | 'summary'
  | 'truncated'
  | 'created_at'
>;
const DOCUMENT_COLUMNS =
  'id, coach, conversation_id, name, mime, size_bytes, kind, title, summary, truncated, created_at';

/** Synthèse du jour préparée par un coach (Accueil). */
export interface DailyBrief {
  brief: CoachBrief;
  conversation: CoachConversationRow;
  /** Dernière version (la dernière réussie, sinon la dernière tentative) ; null en cours. */
  message: CoachMessageRow | null;
  /** Versions automatiques réussies (limite : briefMaxPerDay). */
  versions: number;
}

/** Analyse d'une séance enregistrée par le coach entraînement (brief 'session'). */
export interface SessionAnalysis {
  activityId: string;
  conversationId: string;
  /** Dernière version réussie, sinon la dernière tentative. */
  message: CoachMessageRow;
  /** Versions réussies (limite : SESSION_ANALYSIS_MAX_PER_SESSION). */
  versions: number;
  /** Tentatives, échecs compris. */
  attempts: number;
}

function unwrap<T>({ data, error }: { data: T; error: unknown }): T {
  if (error) throw error;
  return data;
}

/**
 * Coach IA côté app : lecture des conversations et propositions, décisions (RPC
 * decide_coach_proposal, seule voie d'application), mémoire du coach. Les messages et les
 * propositions sont écrits par l'Edge Function, jamais par l'app.
 */
export function createCoachService(client: TandemClient) {
  return {
    /** Conversations d'un coach, ou de tous les coachs (null). */
    async listConversations(
      coach: CoachKind | null = 'nutrition',
      limit = 30,
    ): Promise<CoachConversationRow[]> {
      let q = client.from('coach_conversations').select('*');
      if (coach) q = q.eq('coach', coach);
      return (
        (await q
          // Les synthèses du jour (Accueil) ne s'empilent pas dans l'historique du coach.
          .neq('origin', 'auto_daily')
          .order('last_message_at', { ascending: false })
          .limit(limit)
          .then(unwrap)) as CoachConversationRow[]
      );
    },
    /**
     * Échange sur une journée ouvert depuis la carte du coach (écran Nutrition ou Sport) :
     * conversation titrée « Journée du … » par le serveur, la plus récente.
     */
    async findDayConversation(
      coach: CoachKind,
      date: string,
    ): Promise<CoachConversationRow | null> {
      const rows = (await client
        .from('coach_conversations')
        .select('*')
        .eq('coach', coach)
        .eq('origin', 'user')
        .eq('title', coachDayTitle(date))
        .order('last_message_at', { ascending: false })
        .limit(1)
        .then(unwrap)) as CoachConversationRow[];
      return rows[0] ?? null;
    },
    /** Bilans automatiques d'une semaine (un par coach au plus). */
    async listAutoReviews(week: string): Promise<CoachConversationRow[]> {
      return (await client
        .from('coach_conversations')
        .select('*')
        .eq('origin', 'auto_weekly')
        .eq('review_week', week)
        .then(unwrap)) as CoachConversationRow[];
    },
    /**
     * Synthèses d'un jour (Accueil) : conversation, dernière version (message du coach) et
     * nombre de versions, par synthèse.
     */
    async listDailyBriefs(date: string): Promise<DailyBrief[]> {
      const convs = (await client
        .from('coach_conversations')
        .select('*')
        .eq('origin', 'auto_daily')
        .eq('brief_date', date)
        .then(unwrap)) as CoachConversationRow[];
      if (!convs.length) return [];
      const msgs = (await client
        .from('coach_messages')
        .select('*')
        .in(
          'conversation_id',
          convs.map((c) => c.id),
        )
        .eq('role', 'assistant')
        .order('created_at', { ascending: false })
        .then(unwrap)) as CoachMessageRow[];
      return convs.flatMap((c) => {
        // Versions : tours demandés par l'app (pas les réponses aux questions posées ensuite).
        const own = msgs.filter((m) => m.conversation_id === c.id && m.automatic !== false);
        const done = own.filter((m) => m.status === 'complete');
        return c.brief
          ? [
              {
                brief: c.brief,
                conversation: c,
                message: done[0] ?? own[0] ?? null,
                versions: done.length,
              },
            ]
          : [];
      });
    },
    /**
     * Analyses automatiques des séances données (bilan après une séance enregistrée), par
     * séance : dernière version, versions réussies et tentatives.
     */
    async listSessionAnalyses(
      activityIds: readonly string[],
    ): Promise<Record<string, SessionAnalysis>> {
      if (!activityIds.length) return {};
      const msgs = (await client
        .from('coach_messages')
        .select('*')
        .in('activity_id', [...activityIds])
        .eq('role', 'assistant')
        .eq('automatic', true)
        .order('created_at', { ascending: false })
        .then(unwrap)) as CoachMessageRow[];
      const out: Record<string, SessionAnalysis> = {};
      for (const id of activityIds) {
        const own = msgs.filter((m) => m.activity_id === id);
        const done = own.filter((m) => m.status === 'complete');
        const message = done[0] ?? own[0];
        if (message)
          out[id] = {
            activityId: id,
            conversationId: message.conversation_id,
            message,
            versions: done.length,
            attempts: own.length,
          };
      }
      return out;
    },
    /**
     * Dernière donnée utile à une synthèse arrivée dans l'app (ISO), pour l'actualiser :
     * nuits et mesures importées, séances, programme, aliments notés. Dates de création (une
     * resynchronisation qui réécrit la même nuit ne compte pas), sauf le programme modifié.
     */
    async briefDataAt(brief: CoachBrief, date: string): Promise<string | null> {
      const latest = async (
        table:
          'sleep_records' | 'recovery_metrics' | 'activities' | 'food_entries' | 'planned_sessions',
        column: 'created_at' | 'updated_at',
        dateColumn: 'local_date' | 'scheduled_on',
        from: string,
      ): Promise<string | null> => {
        const rows = (await client
          .from(table)
          .select(column)
          .gte(dateColumn, from)
          .order(column, { ascending: false })
          .limit(1)
          .then(unwrap)) as Record<string, string>[];
        return rows[0]?.[column] ?? null;
      };
      const yesterday = addDays(date, -1);
      const all =
        brief === 'form'
          ? await Promise.all([
              latest('sleep_records', 'created_at', 'local_date', yesterday),
              latest('recovery_metrics', 'created_at', 'local_date', yesterday),
              latest('activities', 'created_at', 'local_date', yesterday),
            ])
          : brief === 'training'
            ? await Promise.all([
                latest('activities', 'created_at', 'local_date', addDays(date, -7)),
                latest('planned_sessions', 'updated_at', 'scheduled_on', date),
              ])
            : brief === 'meal'
              ? // Saisie ou quantité modifiée aujourd'hui.
                await Promise.all([latest('food_entries', 'updated_at', 'local_date', date)])
              : await Promise.all([latest('food_entries', 'created_at', 'local_date', date)]);
      return all.reduce<string | null>((m, v) => (v && (!m || v > m) ? v : m), null);
    },
    /** Usage du coach ce mois-ci et aujourd'hui (RPC coach_usage, limites de @tandem/domain). */
    async coachUsage(): Promise<CoachUsage> {
      const rows = (await client.rpc('coach_usage').then(unwrap)) as
        { month_tokens: number | string; today_messages: number | string }[] | null;
      const r = rows?.[0];
      return {
        monthTokens: Number(r?.month_tokens ?? 0),
        monthlyLimit: COACH_LIMITS.monthlyTokens,
        todayMessages: Number(r?.today_messages ?? 0),
        dailyLimit: COACH_LIMITS.dailyMessages,
      };
    },
    async listMessages(conversationId: string): Promise<CoachMessageRow[]> {
      return (await client
        .from('coach_messages')
        .select('*')
        .eq('conversation_id', conversationId)
        .order('created_at')
        .limit(200)
        .then(unwrap)) as CoachMessageRow[];
    },
    async listProposals(conversationId: string): Promise<CoachProposalRow[]> {
      return (await client
        .from('coach_proposals')
        .select('*')
        .eq('conversation_id', conversationId)
        .order('created_at')
        .then(unwrap)) as CoachProposalRow[];
    },
    async getProposal(id: string): Promise<CoachProposalRow> {
      return (await client
        .from('coach_proposals')
        .select('*')
        .eq('id', id)
        .single()
        .then(unwrap)) as CoachProposalRow;
    },
    /** Valider ou refuser. Un changement d'objectif demande explicit = true (confirmation). */
    async decideProposal(id: string, decision: 'accept' | 'reject', explicit = false) {
      return client
        .rpc('decide_coach_proposal', { p_id: id, p_decision: decision, p_explicit: explicit })
        .then(unwrap);
    },
    async listDocuments(conversationId: string): Promise<CoachDocumentInfo[]> {
      return (await client
        .from('coach_documents')
        .select(DOCUMENT_COLUMNS)
        .eq('conversation_id', conversationId)
        .order('created_at')
        .then(unwrap)) as CoachDocumentInfo[];
    },
    async deleteDocument(id: string) {
      await client.from('coach_documents').delete().eq('id', id).then(unwrap);
    },
    async deleteConversation(id: string) {
      await client.from('coach_conversations').delete().eq('id', id).then(unwrap);
    },
    async listMemory(): Promise<CoachMemoryRow[]> {
      return (await client
        .from('coach_memory_items')
        .select('*')
        .order('category')
        .order('created_at')
        .then(unwrap)) as CoachMemoryRow[];
    },
    async addMemory(input: CoachMemoryInput) {
      const v = coachMemoryInputSchema.parse(input);
      await client.from('coach_memory_items').insert(v).then(unwrap);
    },
    async updateMemory(id: string, input: { category: MemoryCategory; content: string }) {
      const v = coachMemoryInputSchema.parse(input);
      await client.from('coach_memory_items').update(v).eq('id', id).then(unwrap);
    },
    async deleteMemory(id: string) {
      await client.from('coach_memory_items').delete().eq('id', id).then(unwrap);
    },
  };
}
export type CoachService = ReturnType<typeof createCoachService>;

// ---------- Envoi d'un message (Server-Sent Events) ----------

export class CoachRequestError extends Error {
  constructor(
    readonly code: CoachErrorCode,
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** Découpe un flux SSE : renvoie les événements complets et le reste à compléter. */
export function parseSse(buffer: string): { events: CoachStreamEvent[]; rest: string } {
  const parts = buffer.split('\n\n');
  const rest = parts.pop() ?? '';
  const events: CoachStreamEvent[] = [];
  for (const part of parts) {
    const data = part
      .split('\n')
      .filter((l) => l.startsWith('data:'))
      .map((l) => l.slice(5).trimStart())
      .join('\n');
    if (!data) continue;
    try {
      events.push(JSON.parse(data) as CoachStreamEvent);
    } catch {
      // événement illisible ignoré
    }
  }
  return { events, rest };
}

type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal },
) => Promise<{
  ok: boolean;
  status: number;
  body?: { getReader(): { read(): Promise<{ done: boolean; value?: Uint8Array }> } } | null;
  text(): Promise<string>;
  json(): Promise<unknown>;
}>;

export interface SendCoachMessageOptions {
  supabaseUrl: string;
  anonKey: string;
  accessToken: string;
  request: CoachMessageRequest;
  onEvent: (e: CoachStreamEvent) => void;
  /** expo/fetch sur mobile (flux lisible au fil de l'eau), fetch global sur le web. */
  fetch: FetchLike;
  signal?: AbortSignal;
  /** Coach appelé (Edge Function coach-nutrition ou coach-sport). */
  coach?: CoachKind;
}

export async function sendCoachMessage(opts: SendCoachMessageOptions): Promise<void> {
  const body = coachMessageRequestSchema.parse(opts.request);
  const res = await opts.fetch(
    `${opts.supabaseUrl}/functions/v1/${COACH_ENDPOINTS[opts.coach ?? 'nutrition']}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${opts.accessToken}`,
        apikey: opts.anonKey,
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
      },
      body: JSON.stringify(body),
      ...(opts.signal ? { signal: opts.signal } : {}),
    },
  );
  if (!res.ok) {
    let code: CoachErrorCode = 'INTERNAL_ERROR';
    let message = 'Le coach n’a pas pu répondre.';
    try {
      const j = (await res.json()) as { error?: { code?: CoachErrorCode; message?: string } };
      code = j.error?.code ?? code;
      message = j.error?.message ?? message;
    } catch {
      // corps illisible
    }
    throw new CoachRequestError(code, message, res.status);
  }
  const reader = res.body?.getReader();
  if (!reader) {
    for (const e of parseSse(`${await res.text()}\n\n`).events) opts.onEvent(e);
    return;
  }
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (value) buffer += decoder.decode(value, { stream: !done });
    const { events, rest } = parseSse(buffer);
    buffer = rest;
    for (const e of events) opts.onEvent(e);
    if (done) break;
  }
  if (buffer.trim()) for (const e of parseSse(`${buffer}\n\n`).events) opts.onEvent(e);
}

// ---------- Import d'un document (lu par le serveur, texte seul conservé) ----------

export class CoachDocumentError extends Error {
  constructor(
    readonly code: CoachDocumentErrorCode,
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

type JsonFetch = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: string },
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export async function uploadCoachDocument(opts: {
  supabaseUrl: string;
  anonKey: string;
  accessToken: string;
  request: CoachDocumentRequest;
  fetch: JsonFetch;
}): Promise<CoachDocumentInfo> {
  const body = coachDocumentRequestSchema.parse(opts.request);
  let res: Awaited<ReturnType<JsonFetch>>;
  try {
    res = await opts.fetch(`${opts.supabaseUrl}/functions/v1/${COACH_DOCUMENT_ENDPOINT}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${opts.accessToken}`,
        apikey: opts.anonKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new CoachDocumentError(
      'INTERNAL_ERROR',
      'Le document n’a pas pu être envoyé. Vérifie ta connexion.',
      0,
    );
  }
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    // corps illisible
  }
  const j = json as {
    document?: CoachDocumentInfo;
    error?: { code?: CoachDocumentErrorCode; message?: string };
  } | null;
  if (!res.ok || !j?.document) {
    throw new CoachDocumentError(
      j?.error?.code ?? 'INTERNAL_ERROR',
      j?.error?.message ?? 'La lecture du document n’a pas abouti. Réessaie dans un instant.',
      res.status,
    );
  }
  return j.document;
}
