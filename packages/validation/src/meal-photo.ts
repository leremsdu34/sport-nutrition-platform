import {
  FOOD_BASES,
  MEAL_PHOTO_MAX_BYTES,
  MEAL_PHOTO_MAX_CANDIDATES,
  MEAL_PHOTO_MAX_ITEMS,
  MEAL_PHOTO_MIME_TYPES,
  MEAL_PHOTO_MODES,
  MEAL_SLOTS,
} from '@tandem/domain';
import { z } from 'zod';

/**
 * Photo de repas (Phase 9) : requête de l'app vers l'Edge Function meal-photo, sortie du modèle
 * d'IA (donnée non fiable, revalidée et bornée ici) et éléments enregistrés.
 */
export const MEAL_PHOTO_ENDPOINT = 'meal-photo';

/** Base64 d'au plus MEAL_PHOTO_MAX_BYTES octets (4 caractères pour 3 octets). */
const MAX_BASE64 = Math.ceil(MEAL_PHOTO_MAX_BYTES / 3) * 4;

export const mealPhotoRequestSchema = z
  .object({
    image_base64: z
      .string()
      .min(100)
      .max(MAX_BASE64, 'Photo trop lourde')
      .regex(/^[A-Za-z0-9+/]+={0,2}$/, 'Image illisible'),
    mime: z.enum(MEAL_PHOTO_MIME_TYPES),
    local_date: z.iso.date(),
    meal_slot: z.enum(MEAL_SLOTS),
    meal_label: z.string().trim().min(1).max(40).nullable().optional(),
    /** Photo d'assiette (par défaut) ou capture d'écran d'une autre application. */
    mode: z.enum(MEAL_PHOTO_MODES).optional(),
  })
  .refine((v) => v.meal_slot === 'custom' || !v.meal_label, {
    message: 'Nom de prise réservé à « autre prise »',
    path: ['meal_label'],
  });
export type MealPhotoRequest = z.infer<typeof mealPhotoRequestSchema>;

const clampNumber = (min: number, max: number, fallback: number) =>
  z.preprocess(
    (v) => (typeof v === 'string' ? Number(v.replace(',', '.')) : v),
    z
      .number()
      .catch(fallback)
      .transform((n) => (Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback)),
  );
const shownValue = (max: number) =>
  z.preprocess(
    (v) => (typeof v === 'string' ? Number(v.replace(',', '.')) : v),
    z
      .number()
      .min(0)
      .max(max)
      .nullable()
      .optional()
      .catch(null)
      .transform((n) => (n === undefined || n === null || !Number.isFinite(n) ? null : n)),
  );
const shortText = (max: number) =>
  z
    .string()
    .transform((s) => s.trim().replace(/\s+/g, ' ').slice(0, max))
    .pipe(z.string().min(1));

/** Élément tel que le modèle le renvoie (avant correspondance avec la base). */
export const mealPhotoModelItemSchema = z
  .object({
    name: shortText(120),
    search_terms: z
      .array(z.string())
      .catch([])
      .transform((a) =>
        [...new Set(a.map((t) => t.trim().replace(/\s+/g, ' ').slice(0, 60)).filter((t) => t.length >= 2))].slice(0, 3),
      ),
    grams: clampNumber(1, 2000, 100),
    grams_low: clampNumber(0, 2000, 0),
    grams_high: clampNumber(0, 2000, 0),
    confidence: clampNumber(0, 1, 0.5),
    packaged: z.boolean().catch(false),
    brand: z
      .string()
      .nullable()
      .optional()
      .catch(null)
      .transform((b) => (b && b.trim() ? b.trim().slice(0, 80) : null)),
    /** Capture d'écran : valeurs affichées pour la quantité notée (null si absentes). */
    shown: z
      .object({
        energy_kcal: shownValue(5000),
        protein_g: shownValue(500),
        carbs_g: shownValue(1000),
        fat_g: shownValue(500),
      })
      .nullable()
      .optional()
      .catch(null)
      .transform((v) => (v && v.energy_kcal !== null ? v : null)),
  })
  .transform((i) => {
    // Fourchette cohérente : basse ≤ estimation ≤ haute (±30 % si absente).
    const low = i.grams_low > 0 && i.grams_low <= i.grams ? i.grams_low : Math.max(1, Math.round(i.grams * 0.7));
    const high = i.grams_high >= i.grams ? i.grams_high : Math.min(2000, Math.round(i.grams * 1.3));
    return { ...i, grams_low: low, grams_high: high };
  });
export type MealPhotoModelItem = z.infer<typeof mealPhotoModelItemSchema>;

export const mealPhotoModelOutputSchema = z.object({
  is_food: z.boolean().catch(true),
  description: z
    .string()
    .catch('')
    .transform((s) => s.trim().slice(0, 500)),
  items: z
    .array(z.unknown())
    .catch([])
    .transform((a) =>
      a
        .map((x) => mealPhotoModelItemSchema.safeParse(x))
        .flatMap((r) => (r.success ? [r.data] : []))
        .slice(0, MEAL_PHOTO_MAX_ITEMS),
    ),
  questions: z
    .array(z.string())
    .catch([])
    .transform((a) => a.map((q) => q.trim().slice(0, 200)).filter(Boolean).slice(0, 3)),
});
export type MealPhotoModelOutput = z.infer<typeof mealPhotoModelOutputSchema>;

const nutrientValue = z.number().min(0).max(1000).nullable();
const candidateNutrients = z.object({
  energy_kcal: nutrientValue,
  protein_g: nutrientValue,
  carbs_g: nutrientValue,
  sugars_g: nutrientValue,
  fat_g: nutrientValue,
  sat_fat_g: nutrientValue,
  fiber_g: nutrientValue,
  salt_g: nutrientValue,
  alcohol_g: nutrientValue,
  micros: z.record(z.string(), z.number()),
});
export const mealPhotoCandidateSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('food'),
    food_item_id: z.uuid(),
    name: z.string().min(1).max(200),
    brand: z.string().max(80).nullable(),
    source_code: z.enum(['ciqual', 'off', 'user']),
  }),
  z.object({
    kind: z.literal('off'),
    barcode: z.string().regex(/^\d{8,14}$/),
    name: z.string().min(1).max(200),
    brand: z.string().max(80).nullable(),
    basis: z.enum(FOOD_BASES),
    nutrients: candidateNutrients,
  }),
  z.object({
    kind: z.literal('read'),
    name: z.string().min(1).max(200),
    brand: z.string().max(80).nullable(),
    basis: z.enum(FOOD_BASES),
    nutrients: candidateNutrients,
  }),
]);

export const mealPhotoItemSchema = z.object({
  label: z.string().min(1).max(120),
  grams: z.number().min(1).max(2000),
  grams_low: z.number().min(1).max(2000),
  grams_high: z.number().min(1).max(2000),
  confidence: z.number().min(0).max(1),
  packaged: z.boolean(),
  candidates: z.array(mealPhotoCandidateSchema).max(MEAL_PHOTO_MAX_CANDIDATES),
});

/** Éléments enregistrés avec une analyse (lecture tolérante : élément invalide ignoré). */
export function parseMealPhotoItems(raw: unknown) {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((x) => {
    const r = mealPhotoItemSchema.safeParse(x);
    return r.success ? [r.data] : [];
  });
}
