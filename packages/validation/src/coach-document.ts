import {
  COACH_DOCUMENT_KINDS,
  COACH_DOCUMENT_MAX_BYTES,
  COACH_DOCUMENT_MAX_CHARS,
  COACH_DOCUMENT_MIME_TYPES,
  COACH_KINDS,
} from '@tandem/domain';
import { z } from 'zod';

/**
 * Document importé pour le coach : requête de l'app vers l'Edge Function coach-document, et
 * lecture du modèle (donnée non fiable, revalidée et bornée ici).
 */
export const COACH_DOCUMENT_ENDPOINT = 'coach-document';

const MAX_BASE64 = Math.ceil(COACH_DOCUMENT_MAX_BYTES / 3) * 4;

export const coachDocumentRequestSchema = z.object({
  coach: z.enum(COACH_KINDS),
  name: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .transform((s) => [...s].filter((c) => c.charCodeAt(0) >= 32).join('')),
  mime: z.enum(COACH_DOCUMENT_MIME_TYPES),
  data_base64: z
    .string()
    .min(4)
    .max(MAX_BASE64, 'Document trop lourd (5 Mo au plus)')
    .regex(/^[A-Za-z0-9+/]+={0,2}$/, 'Document illisible'),
});
export type CoachDocumentRequest = z.infer<typeof coachDocumentRequestSchema>;

const clean = (max: number) =>
  z
    .string()
    .catch('')
    .transform((s) => s.trim().slice(0, max));

/** Lecture d'un PDF ou d'une image par le modèle. */
export const coachDocumentModelOutputSchema = z.object({
  readable: z.boolean().catch(true),
  kind: z.enum(COACH_DOCUMENT_KINDS).catch('other'),
  title: clean(120),
  summary: clean(600),
  text: z
    .string()
    .catch('')
    .transform((s) => s.replace(/\r\n/g, '\n').trim()),
});
export type CoachDocumentModelOutput = z.infer<typeof coachDocumentModelOutputSchema>;

export const COACH_DOCUMENT_TEXT_LIMIT = COACH_DOCUMENT_MAX_CHARS;
