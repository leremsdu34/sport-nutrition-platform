import type {
  CoachKind,
  MemoryCategory,
  ProposalKind,
  TargetField,
  TrainingOperationKind,
} from '@tandem/domain';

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
  training_change: 'Programme',
  nutrition_plan: 'Plan alimentaire',
};

export const coachLabels: Record<CoachKind, string> = {
  nutrition: 'Alimentation',
  sport: 'Entraînement',
  global: 'Alimentation et entraînement',
};

export const coachIntros: Record<CoachKind, string> = {
  nutrition:
    'Ton coach alimentaire lit tes données, calcule avec le moteur de l’app et te propose repas, journées types ou plan de la semaine. Il peut aussi programmer tes séances. Rien ne change sans ta validation.',
  sport:
    'Ton coach sportif lit ta charge, ta récupération et ton calendrier, et te propose des séances ou un programme, avec les fichiers pour ta montre Garmin, et les repas qui vont avec. Rien ne change sans ta validation.',
  global:
    'Un seul coach pour ton alimentation et ton entraînement : il relie tes repas à tes séances, à ta charge et à ta récupération, et te propose repas, plan de la semaine, séances ou programme. Rien ne change sans ta validation.',
};

export const trainingOpLabels: Record<TrainingOperationKind, string> = {
  create: 'Nouvelle',
  update: 'Modifiée',
  cancel: 'Annulée',
};

export const targetFieldLabels: Record<TargetField, string> = {
  energy_kcal: 'Énergie',
  protein_g: 'Protéines',
  carbs_g: 'Glucides',
  fat_g: 'Lipides',
  fiber_g: 'Fibres',
};

export const targetUnit = (k: TargetField) => (k === 'energy_kcal' ? 'kcal' : 'g');

/** Questions de départ (cahier § 9 : exemples de demandes aux coachs). */
export const SUGGESTED_PROMPTS: Record<CoachKind, readonly string[]> = {
  nutrition: [
    'Que manger ce midi avant ma séance de ce soir ?',
    'Il me reste combien de protéines pour aujourd’hui ?',
    'Prépare mon plan alimentaire de la semaine selon mes séances.',
    'Prépare-moi une journée type pour mes jours de musculation.',
    'Programme mes séances et mes repas de la semaine.',
    'Mon dîner d’hier était-il adapté à ma sortie longue ?',
  ],
  sport: [
    'Ma séance de demain est-elle toujours adaptée ?',
    'Je ne peux pas m’entraîner jeudi, réorganise ma semaine.',
    'Prépare-moi un bloc de 4 semaines pour un 10 km.',
    'Crée-moi une séance de fractionné pour ma montre.',
    'Programme ma semaine : séances et repas qui vont avec.',
  ],
  global: [
    'Ma séance de ce soir est-elle adaptée, et que manger ce midi ?',
    'Programme mes séances et mes repas de la semaine.',
    'Je me sens fatigué : faut-il alléger ma séance ou manger plus ?',
    'Prépare-moi un bloc de 4 semaines pour un 10 km, avec les repas qui vont avec.',
    'Il me reste combien de protéines pour aujourd’hui ?',
    'Je ne peux pas m’entraîner jeudi, réorganise ma semaine.',
  ],
};

export const DECISION_ERRORS: Record<string, string> = {
  '40001': 'Tes données ont changé depuis cette proposition : demande au coach de la refaire.',
  '55000': 'Tu as déjà répondu à cette proposition.',
  '42501': 'Confirme le changement avant de valider.',
};
