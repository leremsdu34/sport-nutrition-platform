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

/**
 * Chaîne courte (incident du 11/12/2026) : les Flash 3.5 à 3.8 gratuits, surchargés, mettaient
 * 1 à 2 min à répondre ou ne répondaient pas, alors que gemini-3-flash-preview répondait en
 * 6 à 8 s et les Flash-Lite en moins de 5 s. Chaque priorité garde son modèle préféré, puis un
 * Flash rapide et les Flash-Lite (quotas plus larges) ; un modèle lent est écarté 10 min.
 */
const FAST = ['gemini-3-flash-preview', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
export const GEMINI_ROUTES: Record<CoachPriority, readonly string[]> = {
  1: ['gemini-3.8-flash', ...FAST],
  2: ['gemini-3.7-flash', ...FAST],
  3: ['gemini-3.6-flash', ...FAST],
};

/**
 * Réflexion du modèle par priorité (jetons) : la plus large pour l'analyse des séances, la plus
 * exigeante ; plus courte ensuite pour répondre plus vite. Toujours plafonnée : sans plafond,
 * la réponse ne commence qu'après une réflexion de durée imprévisible.
 */
export const GEMINI_THINKING_BY_PRIORITY: Record<CoachPriority, number | null> = {
  1: 4096,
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
