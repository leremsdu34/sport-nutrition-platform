import { CONSENT_TYPES, COACH_TONES, THEME_PREFERENCES, UNIT_SYSTEMS } from '@tandem/domain';
import { z } from 'zod';

/** Les bornes reprennent les contraintes CHECK de la migration 0001. */
export const profileUpdateSchema = z
  .object({
    display_name: z.string().trim().min(1).max(60).nullable(),
    birth_date: z.iso.date().nullable(),
    height_m: z.number().min(0.5).max(2.6).nullable(),
    biological_sex: z.enum(['female', 'male']).nullable(),
    timezone: z.string().min(1).max(64),
  })
  .partial();
export type ProfileUpdate = z.infer<typeof profileUpdateSchema>;

export const preferencesUpdateSchema = z
  .object({
    unit_system: z.enum(UNIT_SYSTEMS),
    locale: z.string().min(2).max(16),
    coach_tone: z.enum(COACH_TONES),
    theme: z.enum(THEME_PREFERENCES),
    reduce_motion: z.boolean(),
  })
  .partial();
export type PreferencesUpdate = z.infer<typeof preferencesUpdateSchema>;

export const consentInputSchema = z.object({
  consent_type: z.enum(CONSENT_TYPES),
  document_version: z.string().min(1).max(32),
  granted: z.boolean(),
});
export type ConsentInput = z.infer<typeof consentInputSchema>;
