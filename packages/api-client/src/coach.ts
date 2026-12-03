import type {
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
import type { TandemClient } from './client';

type Tables = Database['public']['Tables'];
export type CoachConversationRow = Tables['coach_conversations']['Row'];
export type CoachMessageRow = Tables['coach_messages']['Row'];
export type CoachProposalRow = Tables['coach_proposals']['Row'];
export type CoachMemoryRow = Tables['coach_memory_items']['Row'];
/** Document importé, sans son texte (lu par le serveur seulement). */
export type CoachDocumentInfo = Pick<
  Tables['coach_documents']['Row'],
  'id' | 'coach' | 'conversation_id' | 'name' | 'mime' | 'size_bytes' | 'kind' | 'title' | 'summary' | 'truncated' | 'created_at'
>;
const DOCUMENT_COLUMNS =
  'id, coach, conversation_id, name, mime, size_bytes, kind, title, summary, truncated, created_at';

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
    async listConversations(
      coach: CoachKind = 'nutrition',
      limit = 30,
    ): Promise<CoachConversationRow[]> {
      return (await client
        .from('coach_conversations')
        .select('*')
        .eq('coach', coach)
        .order('last_message_at', { ascending: false })
        .limit(limit)
        .then(unwrap)) as CoachConversationRow[];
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
