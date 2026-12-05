import { IMPORT_SOURCES, SPORT_TYPES } from '@tandem/domain';
import { z } from 'zod';

/**
 * Lot envoyé à la RPC import_health_data. Les bornes reprennent les contraintes de la base
 * (migrations 0003, 0004 et intégrations santé) : un lot invalide est refusé avant l'envoi.
 */
const externalId = z.string().min(1).max(128);
const origin = z.string().max(120).nullable();
const instant = z.iso.datetime({ offset: true });
const int = (min: number, max: number) => z.number().int().min(min).max(max);

export const importActivitySchema = z
  .object({
    action: z.enum(['create', 'merge', 'ignore']),
    target_id: z.uuid().nullable(),
    fill_only: z.boolean(),
    external_id: externalId,
    origin,
    source_sport: z.string().max(40).nullable(),
    sport: z.enum(SPORT_TYPES),
    title: z.string().max(80).nullable(),
    started_at: instant,
    duration_s: int(60, 86400),
    distance_m: z.number().positive().max(1_000_000).nullable(),
    elevation_gain_m: z.number().min(0).max(20_000).nullable(),
    avg_cadence_spm: int(60, 260).nullable(),
    energy_kcal: int(0, 20_000).nullable(),
    avg_hr: int(30, 240).nullable(),
    max_hr: int(30, 240).nullable(),
  })
  .refine((a) => a.action !== 'merge' || a.target_id !== null, {
    message: 'Fusion sans activité cible',
    path: ['target_id'],
  });

export const importSleepSchema = z.object({
  local_date: z.iso.date(),
  started_at: instant,
  ended_at: instant,
  asleep_min: int(0, 1080),
  awake_min: int(0, 1080).nullable(),
  deep_min: int(0, 1080).nullable(),
  light_min: int(0, 1080).nullable(),
  rem_min: int(0, 1080).nullable(),
  external_id: externalId,
  origin,
});

export const importDailySchema = z.object({
  local_date: z.iso.date(),
  resting_hr: int(25, 150).nullable(),
  hrv_rmssd_ms: z.number().positive().max(500).nullable(),
  steps: int(0, 200000).nullable().default(null),
  external_id: externalId,
  origin,
});

export const importWeightSchema = z
  .object({
    measured_at: instant,
    weight_kg: z.number().min(20).max(400).nullable(),
    body_fat_pct: z.number().min(2).max(70).nullable().default(null),
    external_id: externalId,
    origin,
  })
  .refine((w) => w.weight_kg !== null || w.body_fat_pct !== null, {
    message: 'Poids ou masse grasse requis.',
  });

export const importPayloadSchema = z.object({
  activities: z.array(importActivitySchema).max(500),
  sleep: z.array(importSleepSchema).max(400),
  daily: z.array(importDailySchema).max(400),
  weights: z.array(importWeightSchema).max(1000),
});
export type ImportPayload = z.infer<typeof importPayloadSchema>;

export const importSourceSchema = z.enum(IMPORT_SOURCES);
