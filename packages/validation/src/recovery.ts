import { BODY_AREAS, CHECKIN_SCALE_MAX, CHECKIN_SCALE_MIN } from '@tandem/domain';
import { z } from 'zod';

/** Les bornes reprennent les contraintes CHECK de la migration 0004. */
const scale = z.number().int().min(CHECKIN_SCALE_MIN).max(CHECKIN_SCALE_MAX).nullable();
const isoDate = z.iso.date();

export const checkinInputSchema = z
  .object({
    sleep_duration_min: z.number().int().min(0).max(1080).nullable(),
    sleep_quality: scale,
    fatigue: scale,
    stress: scale,
    soreness: scale,
    note: z.string().trim().max(280).nullable(),
  })
  .refine(
    (v) =>
      [v.sleep_duration_min, v.sleep_quality, v.fatigue, v.stress, v.soreness].some(
        (x) => x != null,
      ),
    { message: 'Renseigne au moins une valeur', path: ['fatigue'] },
  );
export type CheckinInput = z.infer<typeof checkinInputSchema>;

/** Mesures du jour saisies à la main (données de santé : consentement requis). */
export const recoveryMetricsInputSchema = z
  .object({
    resting_hr: z.number().int().min(25).max(150).nullable(),
    hrv_rmssd_ms: z
      .number()
      .positive()
      .max(500)
      .refine((n) => Math.abs(n * 10 - Math.round(n * 10)) < 1e-9, { message: 'Au dixième' })
      .nullable(),
    pain_area: z.enum(BODY_AREAS).nullable(),
    pain_level: z.number().int().min(1).max(10).nullable(),
  })
  .refine((v) => v.pain_level == null || v.pain_area != null, {
    message: 'Précise la zone de la douleur',
    path: ['pain_area'],
  })
  .refine((v) => v.resting_hr != null || v.hrv_rmssd_ms != null || v.pain_area != null, {
    message: 'Aucune mesure',
    path: ['resting_hr'],
  });
export type RecoveryMetricsInput = z.infer<typeof recoveryMetricsInputSchema>;

/** Date de check-in : pas plus d'un jour dans le futur (fuseaux). */
export function checkinDateSchema(today: string) {
  return isoDate.refine(
    (d) => Date.parse(`${d}T00:00:00Z`) <= Date.parse(`${today}T00:00:00Z`) + 86_400_000,
    { message: 'Le check-in ne peut pas être daté dans le futur' },
  );
}
