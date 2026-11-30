import type {
  Allergen,
  BodyArea,
  Budget,
  ConstraintCategory,
  Diet,
  EatingHabit,
  Equipment,
  GoalType,
  IsoWeekday,
  NutritionFocus,
  Severity,
  SportLevel,
  SportType,
  TimeSlot,
} from '@tandem/domain';

/** Libellés français du profil (le code reste en anglais, l'interface en français). */
export const goalLabels: Record<GoalType, string> = {
  fat_loss: 'Perte de masse grasse',
  muscle_gain: 'Prise de muscle',
  recomposition: 'Recomposition corporelle',
  maintenance: 'Maintien',
  performance: 'Performance',
  endurance: 'Endurance',
  strength: 'Force',
  mobility: 'Mobilité',
  recovery: 'Récupération',
};

export const sportLabels: Record<SportType, string> = {
  running: 'Running',
  strength_training: 'Musculation et renforcement',
  tennis: 'Tennis',
  cycling: 'Vélo',
  swimming: 'Natation',
  hiking: 'Randonnée, trail',
  team_sports: 'Sports collectifs',
  yoga_mobility: 'Yoga, mobilité',
  other: 'Autre',
};

export const levelLabels: Record<SportLevel, string> = {
  beginner: 'Débutant',
  intermediate: 'Intermédiaire',
  advanced: 'Confirmé',
  competitive: 'Compétition',
};

export const dayLabels: Record<IsoWeekday, string> = {
  1: 'Lun',
  2: 'Mar',
  3: 'Mer',
  4: 'Jeu',
  5: 'Ven',
  6: 'Sam',
  7: 'Dim',
};

export const slotLabels: Record<TimeSlot, string> = {
  early_morning: 'Tôt le matin',
  morning: 'Matin',
  midday: 'Midi',
  afternoon: 'Après-midi',
  evening: 'Soir',
};

export const equipmentLabels: Record<Equipment, string> = {
  none: 'Aucun matériel',
  dumbbells: 'Haltères',
  barbell: 'Barre',
  kettlebell: 'Kettlebell',
  resistance_bands: 'Élastiques',
  pull_up_bar: 'Barre de traction',
  bench: 'Banc',
  gym_access: 'Salle de sport',
  treadmill: 'Tapis de course',
  home_trainer: 'Home trainer',
  pool_access: 'Piscine',
  tennis_court: 'Court de tennis',
  heart_rate_monitor: 'Cardiofréquencemètre',
};

export const dietLabels: Record<Diet, string> = {
  omnivore: 'Omnivore',
  flexitarian: 'Flexitarien',
  pescatarian: 'Pescétarien',
  vegetarian: 'Végétarien',
  vegan: 'Végétalien',
};

export const budgetLabels: Record<Budget, string> = {
  tight: 'Serré',
  moderate: 'Moyen',
  comfortable: 'Confortable',
};

export const habitLabels: Record<EatingHabit, string> = {
  skips_breakfast: 'Je saute le petit-déjeuner',
  intermittent_fasting: 'Jeûne intermittent',
  eats_out_often: 'Je mange souvent dehors',
  batch_cooking: 'Je cuisine à l’avance',
  late_dinner: 'Dîner tardif',
  snacks_often: 'Je grignote souvent',
  shift_work: 'Horaires décalés',
};

export const focusLabels: Record<NutritionFocus, string> = {
  more_protein: 'Plus de protéines',
  more_fiber: 'Plus de fibres',
  less_added_sugar: 'Moins de sucres ajoutés',
  more_vegetables: 'Plus de légumes',
  hydration: 'Mieux m’hydrater',
  regular_meals: 'Des repas réguliers',
  sport_fueling: 'Bien manger autour du sport',
};

export const categoryLabels: Record<ConstraintCategory, string> = {
  injury: 'Blessure ou douleur',
  medical: 'Situation médicale',
  allergy: 'Allergie',
  intolerance: 'Intolérance',
  schedule: 'Contrainte d’emploi du temps',
  other: 'Autre contrainte',
};

export const allergenLabels: Record<Allergen, string> = {
  gluten: 'Gluten',
  crustaceans: 'Crustacés',
  eggs: 'Œufs',
  fish: 'Poisson',
  peanuts: 'Arachide',
  soy: 'Soja',
  milk: 'Lait',
  tree_nuts: 'Fruits à coque',
  celery: 'Céleri',
  mustard: 'Moutarde',
  sesame: 'Sésame',
  sulphites: 'Sulfites',
  lupin: 'Lupin',
  molluscs: 'Mollusques',
  lactose: 'Lactose',
  fructose: 'Fructose',
  other: 'Autre',
};

export const bodyAreaLabels: Record<BodyArea, string> = {
  neck: 'Cou',
  shoulder: 'Épaule',
  elbow: 'Coude',
  wrist_hand: 'Poignet, main',
  back: 'Dos',
  hip: 'Hanche',
  knee: 'Genou',
  ankle_foot: 'Cheville, pied',
  thigh: 'Cuisse',
  calf: 'Mollet',
  other: 'Autre',
};

export const severityLabels: Record<Severity, string> = {
  mild: 'Légère',
  moderate: 'Modérée',
  severe: 'Sévère',
};

/** Basculer une valeur dans une liste (sélection multiple). */
export function toggleIn<T>(list: readonly T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}
