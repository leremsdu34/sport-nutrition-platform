import {
  MEAL_PHOTO_BUCKET,
  type Database,
  type Json,
  type MealPhotoErrorCode,
} from '@tandem/domain';
import {
  foodEntryInputSchema,
  foodEstimateRequestSchema,
  MEAL_PHOTO_ENDPOINT,
  mealPhotoRequestSchema,
  type FoodEntryInput,
  type FoodEstimate,
  type MealPhotoRequest,
} from '@tandem/validation';
import type { TandemClient } from './client';

export type MealPhotoAnalysisRow = Database['public']['Tables']['meal_photo_analyses']['Row'];

function unwrap<T>({ data, error }: { data: T; error: unknown }): T {
  if (error) throw error;
  return data;
}

/**
 * Photo de repas côté app : historique des analyses, validation (RPC confirm_meal_photo, seule
 * voie vers le journal), écart, conservation de la photo. L'analyse elle-même est faite par
 * l'Edge Function meal-photo (analyzeMealPhoto).
 */
export function createMealPhotoService(client: TandemClient) {
  return {
    async listAnalyses(limit = 60): Promise<MealPhotoAnalysisRow[]> {
      return (await client
        .from('meal_photo_analyses')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(limit)
        .then(unwrap)) as MealPhotoAnalysisRow[];
    },
    async getAnalysis(id: string): Promise<MealPhotoAnalysisRow | null> {
      return (await client
        .from('meal_photo_analyses')
        .select('*')
        .eq('id', id)
        .maybeSingle()
        .then(unwrap)) as MealPhotoAnalysisRow | null;
    },
    /** Les lignes corrigées entrent au journal en une fois (estimation IA validée). */
    async confirm(id: string, entries: readonly FoodEntryInput[]): Promise<number> {
      const rows = entries.map((e) => foodEntryInputSchema.parse(e));
      return (await client
        .rpc('confirm_meal_photo', { p_id: id, p_entries: rows as unknown as Json })
        .then(unwrap)) as number;
    },
    async discard(id: string) {
      await client.rpc('discard_meal_photo', { p_id: id }).then(unwrap);
    },
    async setKeepPhoto(id: string, keep: boolean) {
      await client.from('meal_photo_analyses').update({ keep_photo: keep }).eq('id', id).then(unwrap);
    },
    /** URL temporaire (5 min) de la photo, lisible seulement par son propriétaire. */
    async photoUrl(path: string, seconds = 300): Promise<string | null> {
      const { data, error } = await client.storage.from(MEAL_PHOTO_BUCKET).createSignedUrl(path, seconds);
      return error ? null : data.signedUrl;
    },
    async deletePhoto(path: string) {
      await client.storage.from(MEAL_PHOTO_BUCKET).remove([path]);
    },
    /** Supprime l'analyse et sa photo (les repas déjà validés restent au journal). */
    async deleteAnalysis(row: Pick<MealPhotoAnalysisRow, 'id' | 'photo_path'>) {
      if (row.photo_path) await client.storage.from(MEAL_PHOTO_BUCKET).remove([row.photo_path]);
      await client.from('meal_photo_analyses').delete().eq('id', row.id).then(unwrap);
    },
    /** Toutes les photos de l'utilisateur (retrait du consentement « photos »). */
    async deleteAllPhotos(userId: string) {
      for (let i = 0; i < 20; i++) {
        const { data } = await client.storage.from(MEAL_PHOTO_BUCKET).list(userId, { limit: 100 });
        const names = (data ?? []).map((f) => `${userId}/${f.name}`);
        if (!names.length) return;
        await client.storage.from(MEAL_PHOTO_BUCKET).remove(names);
        if (names.length < 100) return;
      }
    },
  };
}
export type MealPhotoService = ReturnType<typeof createMealPhotoService>;

export class MealPhotoRequestError extends Error {
  constructor(
    readonly code: MealPhotoErrorCode,
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: string },
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

/** Envoie la photo à l'Edge Function meal-photo ; renvoie l'analyse en attente de validation. */
export async function analyzeMealPhoto(opts: {
  supabaseUrl: string;
  anonKey: string;
  accessToken: string;
  request: MealPhotoRequest;
  fetch: FetchLike;
}): Promise<MealPhotoAnalysisRow> {
  const body = mealPhotoRequestSchema.parse(opts.request);
  let res: Awaited<ReturnType<FetchLike>>;
  try {
    res = await opts.fetch(`${opts.supabaseUrl}/functions/v1/${MEAL_PHOTO_ENDPOINT}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${opts.accessToken}`,
        apikey: opts.anonKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new MealPhotoRequestError('INTERNAL_ERROR', 'L’analyse n’a pas pu être envoyée. Vérifie ta connexion.', 0);
  }
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    // corps illisible
  }
  const j = json as { analysis?: MealPhotoAnalysisRow; error?: { code?: MealPhotoErrorCode; message?: string } } | null;
  if (!res.ok || !j?.analysis) {
    throw new MealPhotoRequestError(
      j?.error?.code ?? 'INTERNAL_ERROR',
      j?.error?.message ?? 'L’analyse n’a pas abouti. Réessaie dans un instant.',
      res.status,
    );
  }
  return j.analysis;
}

/** Aliment introuvable : demande à l'Edge Function meal-photo une composition estimée pour 100 g. */
export async function estimateFood(opts: {
  supabaseUrl: string;
  anonKey: string;
  accessToken: string;
  query: string;
  fetch: FetchLike;
}): Promise<FoodEstimate> {
  const body = foodEstimateRequestSchema.parse({ kind: 'estimate', query: opts.query });
  let res: Awaited<ReturnType<FetchLike>>;
  try {
    res = await opts.fetch(`${opts.supabaseUrl}/functions/v1/${MEAL_PHOTO_ENDPOINT}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${opts.accessToken}`,
        apikey: opts.anonKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new MealPhotoRequestError('INTERNAL_ERROR', 'L’estimation n’a pas pu être envoyée. Vérifie ta connexion.', 0);
  }
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    // corps illisible
  }
  const j = json as { estimate?: FoodEstimate; error?: { code?: MealPhotoErrorCode; message?: string } } | null;
  if (!res.ok || !j?.estimate) {
    throw new MealPhotoRequestError(
      j?.error?.code ?? 'INTERNAL_ERROR',
      j?.error?.message ?? 'L’estimation n’a pas abouti. Réessaie dans un instant.',
      res.status,
    );
  }
  return j.estimate;
}
