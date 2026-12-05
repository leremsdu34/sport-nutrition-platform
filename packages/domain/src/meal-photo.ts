import type { FoodBasis, NutrientValues } from './nutrition';

/**
 * Photo de repas (Phase 9 ; cahier § 7.1 ; dossier Phase 0 § 13.4). Le modèle d'IA reconnaît les
 * aliments et estime les grammes ; chaque aliment est rapproché de la base (CIQUAL, tes
 * aliments, Open Food Facts) ; le moteur calcule les nutriments ; l'utilisateur corrige et
 * valide. Rien n'entre au journal avant la validation.
 */
export const MEAL_PHOTO_BUCKET = 'meal-photos';
/** Conservation de la photo, sauf si l'utilisateur choisit de la garder. */
export const MEAL_PHOTO_RETENTION_DAYS = 30;
export const MEAL_PHOTO_MAX_ITEMS = 12;
export const MEAL_PHOTO_MAX_CANDIDATES = 4;
/** Taille maximale de l'image envoyée (après réduction sur l'appareil). */
export const MEAL_PHOTO_MAX_BYTES = 4 * 1024 * 1024;
export const MEAL_PHOTO_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type MealPhotoMime = (typeof MEAL_PHOTO_MIME_TYPES)[number];

export const MEAL_PHOTO_STATUSES = ['pending', 'validated', 'discarded'] as const;
export type MealPhotoStatus = (typeof MEAL_PHOTO_STATUSES)[number];

/** Aliment de la base proposé pour un élément reconnu. */
export type MealPhotoCandidate =
  | {
      /** Aliment existant : CIQUAL ou aliment personnel (valeurs lues dans la base). */
      kind: 'food';
      food_item_id: string;
      name: string;
      brand: string | null;
      source_code: 'ciqual' | 'off' | 'user';
    }
  | {
      /**
       * Produit Open Food Facts pas encore dans tes aliments : valeurs de l'étiquette pour 100 g
       * (ou 100 ml), enregistrées comme aliment personnel seulement si tu valides la ligne.
       */
      kind: 'off';
      barcode: string;
      name: string;
      brand: string | null;
      basis: FoodBasis;
      nutrients: NutrientValues;
    }
  | {
      /**
       * Valeurs lues sur une capture d'écran d'une autre application, ramenées à 100 g :
       * enregistrées comme aliment personnel seulement si tu valides la ligne.
       */
      kind: 'read';
      name: string;
      brand: string | null;
      basis: FoodBasis;
      nutrients: NutrientValues;
    };

/** Analyse d'une photo d'assiette, ou d'une capture d'écran d'une autre application. */
export const MEAL_PHOTO_MODES = ['photo', 'screenshot'] as const;
export type MealPhotoMode = (typeof MEAL_PHOTO_MODES)[number];

/** Élément reconnu sur la photo, avec l'estimation du modèle et les correspondances. */
export interface MealPhotoItem {
  /** Nom de l'aliment tel que le modèle le décrit. */
  label: string;
  /** Grammes estimés et fourchette (estimation, jamais une mesure). */
  grams: number;
  grams_low: number;
  grams_high: number;
  /** Confiance du modèle dans la reconnaissance, de 0 à 1. */
  confidence: number;
  /** Produit emballé (marque visible) : Open Food Facts est aussi interrogé. */
  packaged: boolean;
  candidates: MealPhotoCandidate[];
}

export const MEAL_PHOTO_ERROR_CODES = [
  'UNAUTHENTICATED',
  'CONSENT_REQUIRED',
  'PHOTO_UNAVAILABLE',
  'DAILY_LIMIT',
  'PROVIDER_LIMIT',
  'VALIDATION_ERROR',
  'REFUSED',
  'UPSTREAM_ERROR',
  'INTERNAL_ERROR',
] as const;
export type MealPhotoErrorCode = (typeof MEAL_PHOTO_ERROR_CODES)[number];

/** Libellé d'une confiance (affiché à côté de chaque ligne). */
export function confidenceLabel(c: number): 'sûr' | 'probable' | 'à vérifier' {
  return c >= 0.8 ? 'sûr' : c >= 0.5 ? 'probable' : 'à vérifier';
}

/** La photo est-elle encore conservée (30 jours, ou gardée) ? */
export function photoRetained(createdAt: string, keep: boolean, now: Date = new Date()): boolean {
  if (keep) return true;
  return now.getTime() - Date.parse(createdAt) < MEAL_PHOTO_RETENTION_DAYS * 86_400_000;
}

/** Quantités proposées en un geste : fourchette du modèle et estimation, arrondies, triées. */
export function quantityChoices(item: Pick<MealPhotoItem, 'grams' | 'grams_low' | 'grams_high'>): number[] {
  const round = (g: number) => (g >= 100 ? Math.round(g / 10) * 10 : Math.max(1, Math.round(g / 5) * 5));
  const half = item.grams / 2;
  const values = [half, item.grams_low, item.grams, item.grams_high, item.grams * 1.5].map(round);
  return [...new Set(values)].filter((g) => g > 0 && g <= 2000).sort((a, b) => a - b);
}
