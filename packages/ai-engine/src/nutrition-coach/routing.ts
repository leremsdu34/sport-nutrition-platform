import type { CoachKind } from '@tandem/domain';

/**
 * Choix du modèle selon la demande (demande de Remi du 11/12/2026) : tant que le modèle est
 * gratuit (offre Gemini de Google AI Studio), privilégier les modèles les plus performants, en
 * réservant les meilleurs quotas dans cet ordre :
 *   1. analyse des séances de sport (progression, préconisations pour les suivantes) ;
 *   2. analyse des repas et suggestions ;
 *   3. bilan de la journée (et de la semaine).
 * Les quotas gratuits de Gemini sont comptés par modèle : chaque priorité commence par son
 * propre modèle et ne descend que vers des modèles moins demandés, pour ne pas épuiser celui
 * de la priorité au-dessus. Les modèles Flash-Lite, aux quotas plus larges, ferment chaque
 * chaîne. Un modèle indisponible (404) ou épuisé (429) passe au suivant (voir gemini.ts).
 */
export type CoachPriority = 1 | 2 | 3;

/** Flash du plus récent au plus ancien, puis les Flash-Lite (quotas gratuits plus larges). */
const LITE = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-flash-lite-latest'];
export const GEMINI_ROUTES: Record<CoachPriority, readonly string[]> = {
  1: ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3.5-flash', ...LITE],
  2: ['gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3.5-flash', ...LITE],
  3: ['gemini-3.6-flash', 'gemini-3.5-flash', ...LITE],
};

/**
 * Réflexion du modèle par priorité (jetons) : sans plafond pour l'analyse des séances, la plus
 * exigeante ; plafonnée ensuite pour répondre plus vite.
 */
export const GEMINI_THINKING_BY_PRIORITY: Record<CoachPriority, number | null> = {
  1: null,
  2: 2048,
  3: 1024,
};

export interface PriorityInput {
  coach: CoachKind;
  /** Synthèse demandée par l'app (meal, day, session…), sinon null. */
  brief: string | null;
  preset: string | null | undefined;
  /** Conversation du coach repas, ou bilan d'une journée demandé depuis l'écran Nutrition. */
  mealContext: boolean;
  /** Documents joints (export Garmin des intervalles, plan alimentaire…). */
  documents: boolean;
}

/** Priorité d'une demande au coach. */
export function coachPriority(i: PriorityInput): CoachPriority {
  // Bilans : du jour (Accueil, onglet Coach) et de la semaine.
  if (i.brief === 'day' || i.preset === 'weekly_review') return 3;
  if (i.brief === 'meal' || i.mealContext) return 2;
  // Séances : coach entraînement (analyse après une séance comprise) et documents de la montre.
  if (i.coach === 'sport' || i.brief === 'session' || i.documents) return 1;
  if (i.preset === 'daily_review') return 3;
  // Questions tapées au coach unique ou au coach alimentaire : repas et suggestions.
  return 2;
}

/**
 * Chaîne de modèles d'une demande : modèle imposé (COACH_MODEL) s'il y en a un, sinon la route
 * de sa priorité, puis les modèles de repli configurés (GEMINI_FALLBACK_MODELS).
 */
export function geminiChain(
  priority: CoachPriority,
  forced: string | null,
  fallbacks: readonly string[] | null | undefined,
): string[] {
  return [...new Set([...(forced ? [forced] : GEMINI_ROUTES[priority]), ...(fallbacks ?? [])])];
}
