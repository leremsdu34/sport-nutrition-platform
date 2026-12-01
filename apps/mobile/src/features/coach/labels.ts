import type { MemoryCategory, ProposalKind, TargetField } from '@tandem/domain';

/** Fournisseur du modèle, nommé dans le consentement (à changer avec COACH_PROVIDER). */
export const COACH_AI_PROVIDER = 'Gemini (Google)';

export const memoryCategoryLabels: Record<MemoryCategory, string> = {
  goals: 'Objectifs',
  preferences: 'Préférences',
  constraints: 'Contraintes pratiques',
  habits: 'Habitudes',
  decisions: 'Décisions',
  communication: 'Façon d’échanger',
};

export const proposalKindLabels: Record<ProposalKind, string> = {
  meal: 'Repas proposé',
  day_template: 'Journée type proposée',
  target_change: 'Changement d’objectif',
  memory: 'À retenir',
};

export const targetFieldLabels: Record<TargetField, string> = {
  energy_kcal: 'Énergie',
  protein_g: 'Protéines',
  carbs_g: 'Glucides',
  fat_g: 'Lipides',
  fiber_g: 'Fibres',
};

export const targetUnit = (k: TargetField) => (k === 'energy_kcal' ? 'kcal' : 'g');

/** Questions de départ (cahier § 9 : exemples de demandes au coach alimentaire). */
export const SUGGESTED_PROMPTS = [
  'Que manger ce midi avant ma séance de ce soir ?',
  'Il me reste combien de protéines pour aujourd’hui ?',
  'Prépare-moi une journée type pour mes jours de musculation.',
  'Mon dîner d’hier était-il adapté à ma sortie longue ?',
] as const;

export const DECISION_ERRORS: Record<string, string> = {
  '40001': 'Tes objectifs ont changé depuis cette proposition : demande au coach de la refaire.',
  '55000': 'Tu as déjà répondu à cette proposition.',
  '42501': 'Confirme le changement d’objectif avant de valider.',
};
