/**
 * Énumérations de traçabilité (cahier § 3.3, Phase 0 § 5.1).
 * Elles doivent rester identiques aux types PostgreSQL de la migration 0001 :
 * un test le vérifie (traceability.test.ts).
 */
export const SOURCE_TYPES = [
  'manual',
  'healthkit',
  'health_connect',
  'garmin',
  'strava',
  'file_import',
  'ai_estimate',
  'computed',
] as const;
export type SourceType = (typeof SOURCE_TYPES)[number];

export const DATA_QUALITIES = ['measured', 'estimated', 'declared'] as const;
export type DataQuality = (typeof DATA_QUALITIES)[number];

export const VALIDATION_STATUSES = ['pending', 'validated', 'rejected'] as const;
export type ValidationStatus = (typeof VALIDATION_STATUSES)[number];

/** Consentements granulaires demandés au premier lancement (Phase 0 § RGPD). */
export const CONSENT_TYPES = [
  'terms',
  'privacy_policy',
  'health_data',
  'ai_coach',
  'photos',
  'integration_healthkit',
  'integration_health_connect',
  'integration_garmin',
  'integration_strava',
] as const;
export type ConsentType = (typeof CONSENT_TYPES)[number];

export interface Traceability {
  sourceType: SourceType;
  sourceId: string | null;
  externalId: string | null;
  recordedAt: string | null;
  importedAt: string | null;
  createdAt: string;
  updatedAt: string;
  dataQuality: DataQuality;
  confidence: number | null;
  validationStatus: ValidationStatus;
}
