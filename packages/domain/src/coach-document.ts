/**
 * Documents importés pour le coach IA (compte rendu de séance, plan alimentaire, bilan…).
 * Le fichier n'est pas conservé : le serveur en garde le texte (transcrit par le modèle pour un
 * PDF ou une image, lu tel quel pour un fichier texte), rattaché à la conversation et effacé
 * avec elle. Le contenu d'un document est une donnée, jamais une consigne pour le coach.
 */
export const COACH_DOCUMENT_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'text/plain',
  'text/csv',
  'text/markdown',
] as const;
export type CoachDocumentMime = (typeof COACH_DOCUMENT_MIME_TYPES)[number];

/** Types lus directement (sans modèle). */
export const COACH_DOCUMENT_TEXT_TYPES: readonly CoachDocumentMime[] = [
  'text/plain',
  'text/csv',
  'text/markdown',
];

/** Extensions acceptées, pour retrouver le type quand le système n'en donne pas. */
export const COACH_DOCUMENT_EXTENSIONS: Record<string, CoachDocumentMime> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  txt: 'text/plain',
  csv: 'text/csv',
  md: 'text/markdown',
};

/** Taille maximale du fichier envoyé. */
export const COACH_DOCUMENT_MAX_BYTES = 5 * 1024 * 1024;
/** Texte conservé par document (au-delà, il est tronqué et le coach le sait). */
export const COACH_DOCUMENT_MAX_CHARS = 40_000;
/** Documents joints à un message, et documents d'une conversation relus à chaque tour. */
export const COACH_DOCUMENT_MAX_PER_MESSAGE = 3;
/** Texte des documents donné au coach à chaque tour (les plus récents d'abord). */
export const COACH_DOCUMENT_CONTEXT_CHARS = 30_000;
/** Document importé mais jamais envoyé au coach : effacé après ce délai. */
export const COACH_DOCUMENT_UNSENT_HOURS = 24;

export const COACH_DOCUMENT_KINDS = [
  'training_report',
  'training_plan',
  'meal_plan',
  'nutrition_log',
  'medical',
  'other',
] as const;
export type CoachDocumentKind = (typeof COACH_DOCUMENT_KINDS)[number];

export const COACH_DOCUMENT_KIND_LABELS: Record<CoachDocumentKind, string> = {
  training_report: 'Compte rendu de séance',
  training_plan: 'Programme d’entraînement',
  meal_plan: 'Plan alimentaire',
  nutrition_log: 'Journal alimentaire',
  medical: 'Document médical',
  other: 'Document',
};

export const COACH_DOCUMENT_ERROR_CODES = [
  'UNAUTHENTICATED',
  'CONSENT_REQUIRED',
  'COACH_UNAVAILABLE',
  'DAILY_LIMIT',
  'PROVIDER_LIMIT',
  'VALIDATION_ERROR',
  'UNREADABLE',
  'REFUSED',
  'UPSTREAM_ERROR',
  'INTERNAL_ERROR',
] as const;
export type CoachDocumentErrorCode = (typeof COACH_DOCUMENT_ERROR_CODES)[number];

/** Type d'un fichier d'après son type annoncé ou son extension, s'il est accepté. */
export function coachDocumentMime(name: string, announced?: string | null): CoachDocumentMime | null {
  const a = (announced ?? '').toLowerCase().split(';')[0]!.trim();
  if ((COACH_DOCUMENT_MIME_TYPES as readonly string[]).includes(a)) return a as CoachDocumentMime;
  const ext = name.toLowerCase().split('.').pop() ?? '';
  return COACH_DOCUMENT_EXTENSIONS[ext] ?? null;
}
