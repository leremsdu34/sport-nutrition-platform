import type { Database, ImportSource, Json, SourceType } from '@tandem/domain';
import { importPayloadSchema, importSourceSchema, type ImportPayload } from '@tandem/validation';
import type { TandemClient } from './client';

/**
 * IntegrationService (cahier § 13 et § 15) : sources connectées, import de lots normalisés,
 * historique, suppression des données d'une source. Les lots passent par la RPC
 * import_health_data, seule voie qui pose la provenance « mesurée ».
 */
type Tables = Database['public']['Tables'];
export type DataSourceRow = Tables['data_sources']['Row'];
export type ImportBatchRow = Tables['import_batches']['Row'];
export type ActivityImportRow = Tables['activity_imports']['Row'];
export type SleepRecordRow = Tables['sleep_records']['Row'];

export interface ImportResult {
  batch_id: string;
  created: number;
  merged: number;
  ignored: number;
  known: number;
  sleep: number;
  daily: number;
  weights: number;
  skipped_health: number;
}

/** Activité existante, telle que le moteur de doublons la compare. */
export interface DedupActivity {
  id: string;
  sport: Database['public']['Enums']['sport_type'];
  started_at: string;
  duration_s: number;
  source_type: SourceType;
  external_id: string | null;
  title: string | null;
  distance_m: number | null;
  elevation_gain_m: number | null;
  avg_cadence_spm: number | null;
  energy_kcal: number | null;
  avg_hr: number | null;
  max_hr: number | null;
}

/** Libellé fixe de chaque source (clé unique de data_sources avec la source). */
export const SOURCE_ROW_LABELS: Record<ImportSource, string> = {
  health_connect: 'Health Connect',
  healthkit: 'Apple Santé',
  file_import: 'Fichiers FIT / TCX',
};

function unwrap<T>({ data, error }: { data: T; error: unknown }): T {
  if (error) throw error;
  return data;
}

export function createIntegrationService(client: TandemClient) {
  return {
    async listSources(): Promise<DataSourceRow[]> {
      return (await client
        .from('data_sources')
        .select('*')
        .order('created_at')
        .then(unwrap)) as DataSourceRow[];
    },

    /** Enregistre la connexion d'une source et les autorisations accordées sur l'appareil. */
    async saveSource(source: ImportSource, grantedScopes: readonly string[], isActive = true) {
      importSourceSchema.parse(source);
      await client
        .from('data_sources')
        .upsert(
          {
            source_type: source,
            label: SOURCE_ROW_LABELS[source],
            granted_scopes: [...grantedScopes].slice(0, 40),
            is_active: isActive,
          },
          { onConflict: 'user_id,source_type,label' },
        )
        .then(unwrap);
    },

    async listBatches(limit = 30): Promise<ImportBatchRow[]> {
      return (await client
        .from('import_batches')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(limit)
        .then(unwrap)) as ImportBatchRow[];
    },

    /** Liens d'import d'une activité (provenance affichée sur la fiche). */
    async listActivityImports(activityId: string): Promise<ActivityImportRow[]> {
      return (await client
        .from('activity_imports')
        .select('*')
        .eq('activity_id', activityId)
        .order('imported_at')
        .then(unwrap)) as ActivityImportRow[];
    },

    /**
     * Activités et liens d'import d'une fenêtre (instants ISO), pour la détection des doublons.
     * La FC n'est jointe qu'avec le consentement santé (la RLS masque sinon activity_health).
     */
    async dedupContext(fromIso: string, toIso: string) {
      const [activities, health, known] = await Promise.all([
        client
          .from('activities')
          .select(
            'id, sport, started_at, duration_s, source_type, external_id, title, distance_m, elevation_gain_m, avg_cadence_spm, energy_kcal',
          )
          .gte('started_at', fromIso)
          .lte('started_at', toIso)
          .limit(2000)
          .then(unwrap),
        client
          .from('activity_health')
          .select('activity_id, avg_hr, max_hr, activities!inner(started_at)')
          .gte('activities.started_at', fromIso)
          .lte('activities.started_at', toIso)
          .limit(2000)
          .then(unwrap),
        client
          .from('activity_imports')
          .select('source_type, external_id')
          .gte('started_at', fromIso)
          .lte('started_at', toIso)
          .limit(5000)
          .then(unwrap),
      ]);
      const hr = new Map(
        (health as { activity_id: string; avg_hr: number | null; max_hr: number | null }[]).map(
          (h) => [h.activity_id, h],
        ),
      );
      const existing: DedupActivity[] = (
        activities as Omit<DedupActivity, 'avg_hr' | 'max_hr'>[]
      ).map((a) => ({
        ...a,
        distance_m: a.distance_m === null ? null : Number(a.distance_m),
        elevation_gain_m: a.elevation_gain_m === null ? null : Number(a.elevation_gain_m),
        avg_hr: hr.get(a.id)?.avg_hr ?? null,
        max_hr: hr.get(a.id)?.max_hr ?? null,
      }));
      return {
        existing,
        known: known as { source_type: SourceType; external_id: string }[],
      };
    },

    /** Envoie un lot confirmé. Validé par Zod avant l'envoi ; la base revérifie tout. */
    async importBatch(
      source: ImportSource,
      payload: ImportPayload,
      opts: { timezone: string; label?: string | null },
    ): Promise<ImportResult> {
      const s = importSourceSchema.parse(source);
      const p = importPayloadSchema.parse(payload);
      const data = await client
        .rpc('import_health_data', {
          p_source: s,
          p_payload: p as unknown as Json,
          p_timezone: opts.timezone,
          p_label: opts.label ?? null,
        })
        .then(unwrap);
      return data as unknown as ImportResult;
    },

    /** Supprime tout ce qu'une source a importé (restaure les saisies qu'elle avait complétées). */
    async deleteImportedData(source: ImportSource) {
      const data = await client
        .rpc('delete_imported_data', { p_source: importSourceSchema.parse(source) })
        .then(unwrap);
      return data as unknown as { activities: number; restored: number; health_rows: number };
    },

    /**
     * Données saisies dans Tandem depuis une date, à écrire dans Health Connect : séances,
     * mesures corporelles (RLS : avec le consentement santé), aliments notés, eau, et les
     * séances déjà liées à un import Health Connect (jamais réécrites).
     */
    async exportContext(fromIso: string, fromDate: string) {
      const DAY = 86_400_000;
      const linkFrom = new Date(Date.parse(fromIso) - DAY).toISOString();
      const [activities, links, measurements, foodEntries, hydration] = await Promise.all([
        client
          .from('activities')
          .select(
            'id, sport, title, started_at, duration_s, distance_m, energy_kcal, notes, source_type, updated_at',
          )
          .gte('started_at', fromIso)
          .limit(2000)
          .then(unwrap),
        client
          .from('activity_imports')
          .select('activity_id')
          .eq('source_type', 'health_connect')
          .gte('started_at', linkFrom)
          .limit(5000)
          .then(unwrap),
        client
          .from('body_measurements')
          .select('id, measured_at, weight_kg, body_fat_pct, source_type, created_at')
          .gte('measured_at', fromIso)
          .limit(2000)
          .then(unwrap),
        client
          .from('food_entries')
          .select(
            'id, local_date, meal_slot, consumed_time, name, energy_kcal, protein_g, carbs_g, sugars_g, fat_g, sat_fat_g, fiber_g, salt_g, validation_status, updated_at',
          )
          .gte('local_date', fromDate)
          .limit(5000)
          .then(unwrap),
        client
          .from('hydration_logs')
          .select('id, local_date, volume_ml, created_at')
          .gte('local_date', fromDate)
          .limit(5000)
          .then(unwrap),
      ]);
      const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
      type Act = Pick<
        Tables['activities']['Row'],
        | 'id'
        | 'sport'
        | 'title'
        | 'started_at'
        | 'duration_s'
        | 'distance_m'
        | 'energy_kcal'
        | 'notes'
        | 'source_type'
        | 'updated_at'
      >;
      type Body = Pick<
        Tables['body_measurements']['Row'],
        'id' | 'measured_at' | 'weight_kg' | 'body_fat_pct' | 'source_type' | 'created_at'
      >;
      type Food = Pick<
        Tables['food_entries']['Row'],
        | 'id'
        | 'local_date'
        | 'meal_slot'
        | 'consumed_time'
        | 'name'
        | 'energy_kcal'
        | 'protein_g'
        | 'carbs_g'
        | 'sugars_g'
        | 'fat_g'
        | 'sat_fat_g'
        | 'fiber_g'
        | 'salt_g'
        | 'validation_status'
        | 'updated_at'
      >;
      return {
        activities: (activities as Act[]).map((a) => ({
          ...a,
          distance_m: num(a.distance_m),
          energy_kcal: num(a.energy_kcal),
        })),
        hcLinkedActivityIds: (links as { activity_id: string | null }[])
          .map((l) => l.activity_id)
          .filter((id): id is string => id !== null),
        measurements: (measurements as Body[]).map((m) => ({
          ...m,
          weight_kg: num(m.weight_kg),
          body_fat_pct: num(m.body_fat_pct),
        })),
        foodEntries: (foodEntries as Food[]).map((f) => ({
          ...f,
          energy_kcal: num(f.energy_kcal),
          protein_g: num(f.protein_g),
          carbs_g: num(f.carbs_g),
          sugars_g: num(f.sugars_g),
          fat_g: num(f.fat_g),
          sat_fat_g: num(f.sat_fat_g),
          fiber_g: num(f.fiber_g),
          salt_g: num(f.salt_g),
        })),
        hydration: hydration as Pick<
          Tables['hydration_logs']['Row'],
          'id' | 'local_date' | 'volume_ml' | 'created_at'
        >[],
      };
    },

    /** Nuits mesurées (vide sans consentement santé : la RLS masque les lignes). */
    async listSleep(from: string, to: string): Promise<SleepRecordRow[]> {
      return (await client
        .from('sleep_records')
        .select('*')
        .gte('local_date', from)
        .lte('local_date', to)
        .order('local_date')
        .then(unwrap)) as SleepRecordRow[];
    },
  };
}

export type IntegrationService = ReturnType<typeof createIntegrationService>;
