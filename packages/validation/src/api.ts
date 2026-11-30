import { z } from 'zod';

/** Format d'erreur commun des Edge Functions (Phase 0 § 7.1). Jamais de donnée personnelle. */
export const apiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.array(z.unknown()).optional(),
  }),
});
export type ApiError = z.infer<typeof apiErrorSchema>;
