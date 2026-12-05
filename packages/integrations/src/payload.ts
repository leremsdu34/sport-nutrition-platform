import type { NormalizedBatch } from '@tandem/domain';
import type { ImportPayload } from '@tandem/validation';
import type { ActivityPlanItem } from './dedupe';

/**
 * Plan confirmé par l'utilisateur + lot normalisé → corps de la RPC import_health_data.
 * Les séances « known » ne sont pas envoyées (déjà importées).
 */
export function toImportPayload(
  plan: readonly ActivityPlanItem[],
  batch: Pick<NormalizedBatch, 'sleep' | 'daily' | 'weights'>,
): ImportPayload {
  return {
    activities: plan
      .filter((p) => p.action !== 'known')
      .map((p) => ({
        action: p.action as 'create' | 'merge' | 'ignore',
        target_id: p.action === 'create' ? null : (p.target?.id ?? null),
        fill_only: p.action === 'merge' && p.fillOnly,
        external_id: p.activity.externalId,
        origin: p.activity.origin,
        source_sport: p.activity.sourceSport.slice(0, 40),
        sport: p.activity.sport,
        title: p.activity.title,
        started_at: p.activity.startedAt,
        duration_s: p.activity.durationS,
        distance_m: p.activity.distanceM,
        elevation_gain_m: p.activity.elevationGainM,
        avg_cadence_spm: p.activity.avgCadenceSpm,
        energy_kcal: p.activity.energyKcal,
        avg_hr: p.activity.avgHr,
        max_hr: p.activity.maxHr,
      })),
    sleep: batch.sleep.map((s) => ({
      local_date: s.localDate,
      started_at: s.startedAt,
      ended_at: s.endedAt,
      asleep_min: s.asleepMin,
      awake_min: s.awakeMin,
      deep_min: s.deepMin,
      light_min: s.lightMin,
      rem_min: s.remMin,
      external_id: s.externalId,
      origin: s.origin,
    })),
    daily: batch.daily
      .filter((d) => d.restingHr !== null || d.hrvRmssdMs !== null || (d.steps ?? null) !== null)
      .map((d) => ({
        local_date: d.localDate,
        resting_hr: d.restingHr,
        hrv_rmssd_ms: d.hrvRmssdMs,
        steps: d.steps ?? null,
        external_id: d.externalId,
        origin: d.origin,
      })),
    weights: batch.weights.map((w) => ({
      measured_at: w.measuredAt,
      weight_kg: w.weightKg,
      body_fat_pct: w.bodyFatPct,
      external_id: w.externalId,
      origin: w.origin,
    })),
  };
}
