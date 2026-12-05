import type { SportType } from './profile';
import type { SourceType } from './traceability';

/**
 * Intégrations santé (cahier § 13, Phase 0 § 10) : Android Health Connect, Apple Santé
 * (HealthKit) et fichiers FIT / TCX. Les montres (Garmin, Polar, Coros…) écrivent déjà dans
 * Health Connect ou Apple Santé ; leurs fichiers d'activité s'importent aussi directement.
 * Pas d'API Garmin ni Strava à ce stade (accès partenaire payant, reportés).
 */

/** Sources d'import gérées. Miroir de la contrainte SQL de import_health_data. */
export const IMPORT_SOURCES = ['health_connect', 'healthkit', 'file_import'] as const;
export type ImportSource = (typeof IMPORT_SOURCES)[number] & SourceType;

/** Consentement d'intégration propre à chaque source synchronisée (null : import manuel). */
export const IMPORT_SOURCE_CONSENT = {
  health_connect: 'integration_health_connect',
  healthkit: 'integration_healthkit',
  file_import: null,
} as const satisfies Record<ImportSource, string | null>;

export const IMPORT_SOURCE_LABELS: Record<ImportSource, string> = {
  health_connect: 'Health Connect',
  healthkit: 'Apple Santé',
  file_import: 'Fichier FIT / TCX',
};

/** Familles de données importées, chacune avec sa propre priorité de sources. */
export const IMPORT_METRICS = [
  'activities',
  'heart_rate',
  'resting_hr',
  'hrv',
  'sleep',
  'weight',
] as const;
export type ImportMetric = (typeof IMPORT_METRICS)[number];

export const IMPORT_METRIC_LABELS: Record<ImportMetric, string> = {
  activities: 'Activités',
  heart_rate: 'Fréquence cardiaque des séances',
  resting_hr: 'FC de repos',
  hrv: 'Variabilité cardiaque (VFC)',
  sleep: 'Sommeil',
  weight: 'Poids',
};

/**
 * Priorité par défaut, de la plus fiable à la moins fiable (cahier § 13.5). Le fichier FIT
 * est l'enregistrement d'origine de la montre ; Health Connect et Apple Santé en sont des
 * copies (parfois résumées) ; la saisie manuelle est déclarative. L'utilisateur peut
 * réordonner par famille (data_sources.metric_priorities).
 */
export const DEFAULT_SOURCE_PRIORITY: Record<ImportMetric, readonly SourceType[]> = {
  activities: ['file_import', 'health_connect', 'healthkit', 'manual'],
  heart_rate: ['file_import', 'health_connect', 'healthkit', 'manual'],
  resting_hr: ['health_connect', 'healthkit', 'manual'],
  hrv: ['health_connect', 'manual'],
  sleep: ['health_connect', 'healthkit', 'manual'],
  weight: ['health_connect', 'healthkit', 'file_import', 'manual'],
};

/** Activité normalisée, quelle que soit la source (unités SI, instants ISO 8601 UTC). */
export interface NormalizedActivity {
  source: ImportSource;
  /** Identifiant stable dans la source : identifiant Health Connect, UUID HealthKit, empreinte FIT. */
  externalId: string;
  /** Application ou appareil d'origine (ex. com.garmin.android.apps.connectmobile, Garmin 4440). */
  origin: string | null;
  sport: SportType;
  /** Libellé du sport dans la source, conservé pour la traçabilité (ex. FIT 10/20). */
  sourceSport: string;
  title: string | null;
  startedAt: string;
  durationS: number;
  distanceM: number | null;
  elevationGainM: number | null;
  avgCadenceSpm: number | null;
  energyKcal: number | null;
  avgHr: number | null;
  maxHr: number | null;
}

/** Nuit de sommeil mesurée. local_date : jour du réveil, dans le fuseau de l'utilisateur. */
export interface NormalizedSleep {
  source: ImportSource;
  externalId: string;
  origin: string | null;
  localDate: string;
  startedAt: string;
  endedAt: string;
  asleepMin: number;
  awakeMin: number | null;
  deepMin: number | null;
  lightMin: number | null;
  remMin: number | null;
}

/** Mesures physiologiques d'un jour (agrégées si la source en fournit plusieurs). */
export interface NormalizedDailyMetric {
  source: ImportSource;
  localDate: string;
  origin: string | null;
  restingHr: number | null;
  /** rMSSD uniquement : la SDNN d'Apple Santé n'est pas comparable et n'est pas importée. */
  hrvRmssdMs: number | null;
  /** Pas du jour (total Health Connect, sans double comptage entre appareils). */
  steps?: number | null;
  externalId: string;
}

/** Mesure corporelle importée : poids, masse grasse (balance), ou les deux. */
export interface NormalizedWeight {
  source: ImportSource;
  externalId: string;
  origin: string | null;
  measuredAt: string;
  weightKg: number | null;
  /** Masse grasse en % du poids, mesurée par l'appareil (balance à impédance). */
  bodyFatPct: number | null;
}

/** Lot normalisé, prêt pour la planification (doublons) puis l'envoi au serveur. */
export interface NormalizedBatch {
  activities: NormalizedActivity[];
  sleep: NormalizedSleep[];
  daily: NormalizedDailyMetric[];
  weights: NormalizedWeight[];
  /** Éléments écartés à la normalisation, avec la raison (jamais silencieusement). */
  rejected: { kind: string; externalId: string | null; reason: string }[];
}

export const emptyBatch = (): NormalizedBatch => ({
  activities: [],
  sleep: [],
  daily: [],
  weights: [],
  rejected: [],
});

/** Décision d'import d'une activité, proposée par le moteur puis confirmée par l'utilisateur. */
export const IMPORT_ACTIONS = ['create', 'merge', 'ignore', 'known'] as const;
export type ImportAction = (typeof IMPORT_ACTIONS)[number];

/** Résolution stockée dans activity_imports. */
export const IMPORT_RESOLUTIONS = ['created', 'merged', 'ignored'] as const;
export type ImportResolution = (typeof IMPORT_RESOLUTIONS)[number];

export const IMPORT_RESOLUTION_LABELS: Record<ImportResolution, string> = {
  created: 'Ajoutée',
  merged: 'Fusionnée',
  ignored: 'Ignorée',
};
