/**
 * Sécurité et RGPD : droits de la personne (accès, portabilité, effacement), documents
 * légaux acceptés à l'inscription et durées de conservation (docs/security/registre.md).
 */

/** Version des conditions d'utilisation et de la politique de confidentialité affichées. */
export const LEGAL_DOCUMENT_VERSION = '1.0';

/** Phrase à taper pour confirmer la suppression du compte. */
export const ACCOUNT_DELETION_PHRASE = 'SUPPRIMER';

/**
 * La suppression exige une connexion récente : l'app redemande le mot de passe juste avant,
 * le serveur vérifie la date de la dernière connexion.
 */
export const RECENT_SIGN_IN_MINUTES = 10;

/** Exports de toutes les données : au plus ce nombre par 24 heures. */
export const EXPORTS_PER_DAY = 5;

/** Version du format du fichier d'export (JSON). */
export const EXPORT_FORMAT_VERSION = 1;

export const PRIVACY_ENDPOINT = 'privacy';

export const PRIVACY_ERROR_CODES = [
  'UNAUTHENTICATED',
  'VALIDATION_ERROR',
  'REAUTHENTICATION_REQUIRED',
  'SERVICE_DISABLED',
  'INTERNAL_ERROR',
] as const;
export type PrivacyErrorCode = (typeof PRIVACY_ERROR_CODES)[number];

/** Durées de conservation appliquées (tâche quotidienne et règles de l'app). */
export const RETENTION = {
  /** Photo de repas non gardée. */
  mealPhotoDays: 30,
  /** Conversation avec un coach sans nouveau message. */
  coachConversationMonths: 12,
  /** Document importé jamais envoyé au coach. */
  unsentDocumentHours: 24,
  /** Événement technique déjà traité. */
  processedEventDays: 90,
  /** Journal d'audit (anonymisé dès la suppression du compte). */
  auditLogMonths: 12,
  /** Trace d'une demande d'export ou de suppression traitée. */
  privacyRequestMonths: 12,
} as const;

/** Fichier d'export : une clé par table, une ligne par enregistrement. */
export interface PrivacyExport {
  format_version: number;
  generated_at: string;
  account: { id: string; email: string | null; created_at: string | null };
  tables: Record<string, Record<string, unknown>[]>;
  files: { bucket: string; path: string }[];
}

export const exportFileName = (generatedAt: string) =>
  `tandem-mes-donnees-${generatedAt.slice(0, 10)}.json`;
