import { MEAL_PHOTO_RETENTION_DAYS, type MealPhotoStatus } from '@tandem/domain';

import { COACH_AI_PROVIDER } from '@/features/coach/labels';

/**
 * Information affichée avant d'activer l'analyse des photos. Pendant la bêta, l'analyse passe par
 * l'offre gratuite de Gemini : selon les conditions de Google, les contenus envoyés peuvent être
 * conservés et relus par des personnes pour améliorer leurs produits.
 */
export const PHOTO_AI_NOTICE = `Ta photo est envoyée, depuis nos serveurs uniquement, au modèle d’IA ${COACH_AI_PROVIDER} pour reconnaître les aliments. Pendant la bêta, nous utilisons son offre gratuite : Google peut conserver ces images et les faire relire par des personnes pour améliorer ses services. Photographie seulement ton repas, sans visage, document ni information personnelle. Les valeurs nutritionnelles viennent ensuite de la base CIQUAL ou de l’étiquette (Open Food Facts), jamais de l’IA, et rien n’est noté sans ta validation.`;

export const PHOTO_RETENTION_NOTICE = `La photo est gardée ${MEAL_PHOTO_RETENTION_DAYS} jours dans un espace privé, puis supprimée, sauf si tu choisis de la garder.`;

export const photoStatusLabels: Record<MealPhotoStatus, string> = {
  pending: 'À valider',
  validated: 'Ajoutée au journal',
  discarded: 'Écartée',
};
