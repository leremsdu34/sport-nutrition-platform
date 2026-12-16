/**
 * Coachs IA (cahier § 9, § 10 et § 16 ; dossier Phase 0 § 12 et § 13 ; migration du coach).
 * Types partagés par l'app (affichage) et le serveur (Edge Function, ai-engine).
 * Les listes contrôlées par CHECK en base sont vérifiées par test (coach.test.ts).
 */
import { addDays, startOfWeek } from './training';
import type { MealSlot } from './nutrition';
import type { SportType } from './profile';
import type { ReadinessLevel } from './recovery';
import type {
  RunningSessionType,
  StrengthFormat,
  StructureItem,
  TennisSessionType,
} from './training';

/**
 * nutrition : coach alimentaire (écran Nutrition) ; sport : coach entraînement (écran Sport) ;
 * global : coach de l'onglet Coach, qui réunit les deux (demande de Remi du 08/12/2026). Chacun
 * maîtrise les deux domaines ; les spécialistes partent de leur écran.
 */
export const COACH_KINDS = ['nutrition', 'sport', 'global'] as const;
export type CoachKind = (typeof COACH_KINDS)[number];

export const PROPOSAL_KINDS = [
  'meal',
  'day_template',
  'target_change',
  'memory',
  'training_change',
  'nutrition_plan',
] as const;
export type ProposalKind = (typeof PROPOSAL_KINDS)[number];

export const PROPOSAL_STATUSES = ['pending', 'accepted', 'rejected', 'expired'] as const;
export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number];

/**
 * Politique de validation (Phase 0 § 12.1) : `confirm` pour une journée ou un repas,
 * `confirm_explicit` pour un objectif. Rien de significatif n'est appliqué automatiquement.
 */
export const VALIDATION_LEVELS = ['confirm', 'confirm_explicit'] as const;
export type ValidationLevel = (typeof VALIDATION_LEVELS)[number];

export const MEMORY_CATEGORIES = [
  'goals',
  'preferences',
  'constraints',
  'habits',
  'decisions',
  'communication',
] as const;
export type MemoryCategory = (typeof MEMORY_CATEGORIES)[number];

/** Une ligne d'aliment ou de recette, quantité résolue en grammes. */
export interface ProposalLine {
  food_item_id: string | null;
  recipe_id: string | null;
  grams: number;
}

/** Totaux affichés sur une carte de proposition : calculés par le moteur nutritionnel. */
export interface ProposalTotals {
  energy_kcal: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  fiber_g: number | null;
  /** Nutriments dont une ligne est inconnue : la valeur est un minimum. */
  incomplete: string[];
}

export interface ComputedLine extends ProposalLine {
  name: string;
  source: string;
  energy_kcal: number | null;
  protein_g: number | null;
}

export interface MealProposalPayload {
  date: string;
  meal_slot: MealSlot;
  meal_label: string | null;
  items: ProposalLine[];
}

export interface DayTemplateProposalPayload {
  name: string;
  category: 'rest' | 'running' | 'strength' | 'tennis' | 'recovery' | 'custom';
  notes: string | null;
  meals: { meal_slot: MealSlot; meal_label: string | null; items: ProposalLine[] }[];
}

export type TargetField = 'energy_kcal' | 'protein_g' | 'carbs_g' | 'fat_g' | 'fiber_g';

export interface TargetChangeProposalPayload {
  day_type_id: string;
  targets: Partial<Record<TargetField, number>>;
  /** Date de dernière modification du type de journée lue par le serveur (pas d'écrasement). */
  base_updated_at: string;
  algorithm_version: string;
}

export interface MemoryProposalPayload {
  category: MemoryCategory;
  content: string;
  replaces_id: string | null;
}

/** Séance prévue proposée par le coach sportif (colonnes de planned_sessions). */
export interface SessionDraft {
  sport: SportType;
  title: string | null;
  scheduled_on: string;
  start_time: string | null;
  planned_duration_min: number | null;
  planned_distance_m: number | null;
  target_rpe: number | null;
  running_type: RunningSessionType | null;
  strength_format: StrengthFormat | null;
  tennis_type: TennisSessionType | null;
  structure: StructureItem[];
  notes: string | null;
}

/**
 * Modification du programme (coach sportif) : créations, modifications (dont déplacement) et
 * annulations de séances prévues, appliquées ensemble ou pas du tout. Les séances modifiées
 * portent leur date de mise à jour lue par le serveur : une séance changée depuis n'est pas
 * réécrite.
 */
export interface TrainingChangePayload {
  creates: SessionDraft[];
  updates: { id: string; base_updated_at: string; changes: Partial<SessionDraft> }[];
  cancels: { id: string; base_updated_at: string }[];
  /** Les créations forment un bloc (series_id commun), par exemple un cycle de plusieurs semaines. */
  block: boolean;
  /**
   * Types de journée inscrits au plan alimentaire avec les séances (absent des anciennes
   * propositions). `base_day_type_id` : type lu par le serveur, un jour changé depuis n'est pas
   * réécrit.
   */
  day_types?: { date: string; day_type_id: string; base_day_type_id: string | null }[];
}

export type TrainingOperationKind = 'create' | 'update' | 'cancel';

/** Ligne affichée sur la carte d'une modification du programme. */
export interface TrainingOperationView {
  op: TrainingOperationKind;
  sport: SportType;
  title: string;
  date: string;
  /** Date avant déplacement. */
  previous_date: string | null;
  duration_min: number | null;
  target_rpe: number | null;
  /** Charge prévue (durée × effort, méthode sRPE) ; null si durée ou effort manquant. */
  load: number | null;
  /** Résumé de la séance structurée (étapes, exercices). */
  summary: string | null;
}

export interface TrainingComputed {
  operations: TrainingOperationView[];
  /** Charge prévue par semaine concernée, avant et après la modification (sRPE). */
  weeks: { week_start: string; before: number; after: number; unknown_sessions: number }[];
  /** Charge réalisée moyenne des 4 dernières semaines (sRPE), null sans historique. */
  recent_weekly_load: number | null;
  /**
   * 'min' : weeks et recent_weekly_load sont des minutes de séance (volume, depuis le 15/12/2026) ;
   * absent : anciennes cartes en charge sRPE.
   */
  volume_unit?: 'min';
  readiness: ReadinessLevel | null;
  /** Types de journée programmés (plan alimentaire), avec l'ancien quand il change. */
  day_types?: TrainingDayTypeView[];
}

/** Ligne « type de journée » de la carte d'un programme. */
export interface TrainingDayTypeView {
  date: string;
  name: string;
  carb_level: 'low' | 'moderate' | 'high' | null;
  previous: string | null;
  /** Séances du jour après validation (libellés courts). */
  sessions: string[];
}

/**
 * Plan alimentaire daté (coach alimentaire) : pour chaque date, type de journée, repas prévus
 * et note, appliqués ensemble ou pas du tout. Chaque jour porte l'état du plan lu par le serveur
 * (date de mise à jour, lignes déjà prévues) : un plan modifié depuis n'est pas réécrit.
 */
export interface NutritionPlanDayPayload {
  date: string;
  /** Type de journée à poser (null : inchangé). */
  day_type_id: string | null;
  /** Journée type d'origine, quand les repas en sont copiés. */
  template_id: string | null;
  notes: string | null;
  /** true : les repas déjà prévus ce jour-là sont remplacés ; false : les repas s'ajoutent. */
  replace_meals: boolean;
  meals: { meal_slot: MealSlot; meal_label: string | null; items: ProposalLine[] }[];
  /** null : pas de plan pour cette date au moment de la proposition. */
  base_updated_at: string | null;
  /** Lignes déjà prévues au moment de la proposition (triées), contrôlées avant un remplacement. */
  base_item_ids: string[];
}

export interface NutritionPlanPayload {
  days: NutritionPlanDayPayload[];
}

/** Ligne de la carte d'un plan alimentaire, calculée par le moteur. */
export interface NutritionPlanDayView {
  date: string;
  /** Type de journée après validation, et l'ancien quand il change. */
  day_type: { name: string; changed: boolean; previous: string | null } | null;
  /** Type suggéré par le moteur nutritionnel selon les séances du jour. */
  suggested_day_type: string | null;
  /** Séances prévues ce jour-là (libellés courts). */
  sessions: string[];
  template_name: string | null;
  meals: {
    meal_slot: MealSlot;
    meal_label: string | null;
    totals: ProposalTotals;
    lines: ComputedLine[];
  }[];
  /** Total des repas proposés (null sans repas). */
  totals: ProposalTotals | null;
  /** Objectif d'énergie du type de journée retenu. */
  target_kcal: number | null;
  /** Lignes déjà prévues remplacées par le plan. */
  replaced_items: number;
  notes: string | null;
}

/** Ce que la carte affiche, calculé par le moteur au moment de la proposition. */
export interface ProposalComputed {
  lines?: ComputedLine[];
  meals?: {
    meal_slot: MealSlot;
    meal_label: string | null;
    totals: ProposalTotals;
    lines: ComputedLine[];
  }[];
  totals?: ProposalTotals;
  /** Objectifs du jour (type de journée) et reste après ce repas, quand ils sont connus. */
  dayTargets?: Partial<Record<TargetField, number | null>> | null;
  /** Avant / après pour un changement d'objectif. */
  before?: Partial<Record<TargetField, number | null>>;
  after?: Partial<Record<TargetField, number | null>>;
  dayTypeName?: string;
  /** Modification du programme sportif. */
  training?: TrainingComputed;
  /** Plan alimentaire daté. */
  plan?: { days: NutritionPlanDayView[] };
  /** Contrôles appliqués (texte court, affiché sous « Pourquoi ? »). */
  checks: string[];
  warnings: string[];
}

/** Événements envoyés par les Edge Functions des coachs (Server-Sent Events). */
export type CoachStreamEvent =
  | { type: 'conversation'; conversationId: string }
  | { type: 'status'; tool: string; label: string }
  | { type: 'text'; delta: string }
  /** Le texte déjà reçu est remplacé (contrôle des chiffres : réponse reformulée). */
  | { type: 'reset' }
  | { type: 'proposal'; proposalId: string; kind: ProposalKind }
  | { type: 'done'; messageId: string; toolsUsed: string[] }
  | { type: 'error'; code: CoachErrorCode; message: string };

export const COACH_ERROR_CODES = [
  'UNAUTHENTICATED',
  'CONSENT_REQUIRED',
  'COACH_UNAVAILABLE',
  'DAILY_LIMIT',
  'MONTHLY_LIMIT',
  'VALIDATION_ERROR',
  'REFUSED',
  'UPSTREAM_ERROR',
  'INTERNAL_ERROR',
  /** Bilan automatique de la semaine déjà fait (ou désactivé). */
  'ALREADY_DONE',
] as const;
export type CoachErrorCode = (typeof COACH_ERROR_CODES)[number];

/** Libellé lisible de l'outil consulté, affiché pendant la réponse et sous « Pourquoi ? ». */
export const COACH_TOOL_LABELS: Record<string, string> = {
  get_user_profile: 'ton profil et tes préférences',
  get_training_schedule: 'ton calendrier sportif',
  get_nutrition_targets: 'tes objectifs du jour',
  get_meal_analysis: 'tes repas du jour et ton plan',
  get_food_diary: 'ton journal alimentaire',
  get_weekly_nutrition_summary: 'ton bilan nutritionnel',
  get_body_composition: 'ton poids et ta composition',
  get_recovery_status: 'ta récupération',
  search_foods: 'la base alimentaire',
  get_nutrition_library: 'tes recettes et journées types',
  calculate_nutrition_summary: 'le moteur nutritionnel',
  get_coach_memory: 'la mémoire du coach',
  create_meal_proposal: 'une proposition de repas',
  create_day_template_proposal: 'une proposition de journée type',
  propose_target_change: 'une proposition d’objectif',
  propose_memory_update: 'une proposition de mémoire',
  get_training_status: 'ta charge et ta récupération',
  get_recovery_data: 'ton sommeil, ta récupération et ton alimentation',
  get_training_history: 'ton historique d’entraînement',
  get_session_analysis: 'l’analyse de ta séance',
  get_exercise_library: 'la bibliothèque d’exercices',
  get_training_calendar: 'ton calendrier sportif',
  propose_training_change: 'une proposition de programme',
  get_nutrition_plan: 'ton plan alimentaire',
  propose_nutrition_plan: 'une proposition de plan alimentaire',
};

/**
 * Semaine résumée par le bilan automatique : la dernière semaine complète (la semaine en cours
 * n'est jamais résumée, même son dernier jour). Renvoie son premier jour.
 */
export function autoReviewWeek(today: string, weekStartsOn: 1 | 7): string {
  return addDays(startOfWeek(today, weekStartsOn), -7);
}

// ---------- Synthèses du jour (Accueil) ----------

/**
 * Synthèses préparées par les coachs (migrations coach_daily_briefs, coach_meal_brief,
 * coach_day_brief). Liste vérifiée par le CHECK de coach_conversations.brief.
 *  - `day` : LE bilan du jour (demande de Remi du 11/12/2026, « un seul bilan par jour ») :
 *    forme, entraînement et alimentation dans une seule réponse du coach unique, faite une fois
 *    par jour. L'Accueil en affiche les trois parties sans redemander au coach.
 *  - `meal` : analyse en direct des repas du jour (écran Nutrition), après chaque saisie.
 *  - `form`, `training`, `nutrition` : anciennes synthèses séparées (avant le 11/12/2026),
 *    gardées pour l'historique ; l'app ne les demande plus.
 */
export const COACH_BRIEFS = ['form', 'training', 'nutrition', 'meal', 'session', 'day'] as const;
export type CoachBrief = (typeof COACH_BRIEFS)[number];

/** Synthèses de l'Accueil : le bilan du jour unique. */
export const HOME_BRIEFS = ['day'] as const satisfies readonly CoachBrief[];

export const COACH_BRIEF_COACH: Record<CoachBrief, CoachKind> = {
  form: 'sport',
  training: 'sport',
  nutrition: 'nutrition',
  meal: 'nutrition',
  day: 'global',
  session: 'sport',
};

/** Anciennes synthèses : actualisations automatiques au plus par jour. */
export const COACH_BRIEF_MAX_PER_DAY = 4;
/** Anciennes synthèses : versions au plus par jour, relances à la main comprises. */
export const COACH_BRIEF_MAX_WITH_RELAUNCH = 8;
/**
 * Bilan du jour : fait une fois, automatiquement, à la première ouverture du jour ; deux
 * relances à la main au plus (bouton « Refaire le bilan »), jamais d'actualisation automatique.
 */
export const DAY_BRIEF_MAX_PER_DAY = 3;
/** Analyses automatiques des repas au plus par jour (une par saisie, après une pause). */
export const MEAL_BRIEF_MAX_PER_DAY = 12;
/** Versions au plus par jour, selon la synthèse (relances à la main comprises). */
export function briefMaxPerDay(brief: CoachBrief): number {
  return brief === 'meal'
    ? MEAL_BRIEF_MAX_PER_DAY
    : brief === 'day'
      ? DAY_BRIEF_MAX_PER_DAY
      : brief === 'session'
        ? SESSION_ANALYSIS_MAX_PER_DAY
        : COACH_BRIEF_MAX_WITH_RELAUNCH;
}
/** Délai minimal entre deux actualisations automatiques d'une même synthèse. */
export const COACH_BRIEF_REFRESH_MIN_MS = 2 * 60 * 60_000;

/** Parties du bilan du jour, dans l'ordre, avec le titre que le coach écrit. */
export const DAY_BRIEF_SECTIONS = [
  { key: 'form', title: 'Forme' },
  { key: 'training', title: 'Entraînement' },
  { key: 'nutrition', title: 'Alimentation' },
] as const;
export type DayBriefSection = (typeof DAY_BRIEF_SECTIONS)[number]['key'];

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    // émoticône ou puce devant le titre (« 💪 Forme : ») tolérée
    .replace(/^[^a-z]+/, '');

/**
 * Découpe le bilan du jour en ses trois parties (« Forme : », « Entraînement : »,
 * « Alimentation : » en début de ligne, gras ou titre Markdown tolérés). Le texte qui précède
 * la première partie (verdict du jour) est rendu à part. Une partie absente vaut ''.
 */
export function splitDayBrief(text: string): Record<DayBriefSection, string> & { intro: string } {
  const out = { intro: '', form: '', training: '', nutrition: '' };
  let current: DayBriefSection | 'intro' = 'intro';
  for (const raw of text.split('\n')) {
    const line = raw
      .replace(/\*\*/g, '')
      .replace(/^#+\s*/, '')
      .trim();
    const head = /^([^:]{3,20})\s?:\s*(.*)$/.exec(line);
    const section = head
      ? DAY_BRIEF_SECTIONS.find((s) => fold(head[1] as string) === fold(s.title))
      : undefined;
    if (section && head) {
      current = section.key;
      if (head[2]) out[current] += `${head[2]}\n`;
    } else {
      out[current] += `${raw}\n`;
    }
  }
  for (const k of Object.keys(out) as (keyof typeof out)[]) out[k] = out[k].trim();
  return out;
}

const BRIEF_TITLES: Record<CoachBrief, string> = {
  form: 'État de forme',
  training: 'Bilan entraînement',
  nutrition: 'Bilan alimentation',
  meal: 'Coach repas',
  day: 'Bilan du jour',
  session: 'Analyse des séances',
};

/** Titre de la conversation d'une synthèse : « État de forme du 5 décembre ». */
export function coachBriefTitle(brief: CoachBrief, date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  const day = d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' });
  return `${BRIEF_TITLES[brief]} du ${day}`;
}

/**
 * Titre de la conversation sur une journée, ouverte depuis la carte du coach (écran Nutrition ou
 * Sport) : « Journée du 30 novembre ». L'app retrouve ainsi l'échange du jour affiché.
 */
export function coachDayTitle(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  const day = d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' });
  return `Journée du ${day}`;
}

/**
 * Actualisation automatique d'une synthèse : des données sont arrivées depuis sa dernière
 * version, celle-ci date d'au moins COACH_BRIEF_REFRESH_MIN_MS et la limite du jour n'est
 * pas atteinte.
 */
export function briefRefreshDue(input: {
  /** Date (ISO) de la dernière version de la synthèse. */
  generatedAt: string;
  /** Dernière donnée utile arrivée (ISO), null si aucune. */
  lastDataAt: string | null;
  versions: number;
  now: number;
}): boolean {
  if (input.versions >= COACH_BRIEF_MAX_PER_DAY) return false;
  if (!input.lastDataAt || input.lastDataAt <= input.generatedAt) return false;
  return input.now - Date.parse(input.generatedAt) >= COACH_BRIEF_REFRESH_MIN_MS;
}

/**
 * Analyse des repas automatique : une seule fois par jour, à 20 h 30 (heure de l'appareil), une
 * fois le repas du soir noté (demande de Remi du 11/12/2026 : plus d'analyse après chaque
 * saisie). Le reste de la journée, l'analyse se fait à la demande.
 */
export const EVENING_MEAL_BRIEF_AT = { hour: 20, minute: 30 } as const;

/** Heure (ms) de l'analyse du soir le jour de `now`, en heure locale. */
export function eveningMealBriefTime(now: number): number {
  const d = new Date(now);
  d.setHours(EVENING_MEAL_BRIEF_AT.hour, EVENING_MEAL_BRIEF_AT.minute, 0, 0);
  return d.getTime();
}

/**
 * Coach repas : lancer l'analyse du soir ? Après 20 h 30, au moins un repas noté aujourd'hui,
 * aucune analyse faite depuis 20 h 30, sous la limite du jour.
 */
export function mealBriefDue(input: {
  versions: number;
  /** Date (ISO) de la dernière analyse réussie. */
  analyzedAt: string | null;
  /** Nombre d'aliments notés aujourd'hui. */
  entries: number;
  now: number;
}): boolean {
  const at = eveningMealBriefTime(input.now);
  if (input.now < at || input.entries === 0) return false;
  if (input.versions >= MEAL_BRIEF_MAX_PER_DAY) return false;
  return !input.analyzedAt || Date.parse(input.analyzedAt) < at;
}

// ---------- Limites d'usage du coach ----------

/**
 * Limites d'usage du coach IA par utilisateur (valeurs par défaut des Edge Functions, que
 * COACH_DAILY_MESSAGES et COACH_MONTHLY_TOKENS peuvent remplacer). Jetons du mois : entrée
 * facturée plein tarif (hors jetons relus dans le cache) et sortie, tous coachs confondus.
 * 11/12/2026 : 3 M atteints dès le 9 décembre (synthèses séparées actualisées plusieurs fois
 * par jour, analyses de séance) ; limite portée à 15 M avec le bilan du jour unique. Appliquées
 * seulement avec un modèle payant : tant que Gemini est gratuit, seuls ses quotas comptent
 * (demande de Remi du 11/12/2026, CoachEnv.enforceLimits).
 */
export const COACH_LIMITS = {
  dailyMessages: 40,
  monthlyTokens: 15_000_000,
} as const;

export interface CoachUsage {
  /** Jetons consommés depuis le 1er du mois (UTC). */
  monthTokens: number;
  monthlyLimit: number;
  /** Messages envoyés aujourd'hui (UTC), questions et demandes automatiques comprises. */
  todayMessages: number;
  dailyLimit: number;
}

/** Part de la limite mensuelle utilisée (0 à 1) et date de renouvellement (AAAA-MM-JJ). */
export function coachUsageSummary(
  u: CoachUsage,
  now: Date,
): { ratio: number; remaining: number; renewsOn: string; reached: boolean } {
  const ratio = u.monthlyLimit > 0 ? Math.min(1, u.monthTokens / u.monthlyLimit) : 1;
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return {
    ratio,
    remaining: Math.max(0, u.monthlyLimit - u.monthTokens),
    renewsOn: next.toISOString().slice(0, 10),
    reached: u.monthTokens >= u.monthlyLimit,
  };
}

/** Date de renouvellement de la limite mensuelle, en toutes lettres : « 1er janvier ». */
export function renewalLabel(now: Date): string {
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  const month = next.toLocaleDateString('fr-FR', { month: 'long', timeZone: 'UTC' });
  return `1er ${month}`;
}

// ---------- Bilan après une séance (demande de Remi du 11/12/2026) ----------

/**
 * Analyse d'une séance enregistrée (saisie ou importée de la montre), préparée automatiquement
 * par le coach entraînement : une première analyse, plus une relance à la main (données ajoutées
 * ensuite : effort perçu, document de la montre). Contrôlé aussi par le serveur.
 */
export const SESSION_ANALYSIS_MAX_PER_SESSION = 2;
/** Analyses de séance au plus par jour, toutes séances confondues (garde-fou de coût). */
export const SESSION_ANALYSIS_MAX_PER_DAY = 6;
/**
 * Pause après l'enregistrement (ou la dernière modification) d'une séance avant de l'analyser :
 * le temps de noter l'effort perçu, ou que la montre envoie la fréquence cardiaque.
 */
export const SESSION_ANALYSIS_QUIET_MS = 60_000;
/** Une séance de moins de 10 minutes ne déclenche pas d'analyse automatique. */
export const SESSION_ANALYSIS_MIN_DURATION_S = 10 * 60;
/**
 * Séances analysées automatiquement : enregistrées depuis moins de 36 heures (pas l'historique
 * importé d'un coup lors de la première synchronisation), d'hier ou d'aujourd'hui.
 */
export const SESSION_ANALYSIS_RECENT_MS = 36 * 60 * 60_000;
/** Ancienneté maximale (jours) d'une séance dont on peut demander l'analyse à la main. */
export const SESSION_ANALYSIS_MAX_AGE_DAYS = 60;

/**
 * Séance à analyser automatiquement maintenant ? Récente, assez longue, jamais analysée (ni
 * tentée), et enregistrée ou modifiée depuis au moins SESSION_ANALYSIS_QUIET_MS.
 */
export function sessionAnalysisDue(input: {
  activity: { local_date: string; duration_s: number; created_at: string; updated_at: string };
  /** Analyses déjà faites ou tentées pour cette séance. */
  attempts: number;
  today: string;
  now: number;
}): boolean {
  const { activity: a, attempts, today, now } = input;
  if (attempts > 0) return false;
  if (a.duration_s < SESSION_ANALYSIS_MIN_DURATION_S) return false;
  if (a.local_date > today || a.local_date < addDays(today, -1)) return false;
  if (now - Date.parse(a.created_at) > SESSION_ANALYSIS_RECENT_MS) return false;
  return now - Date.parse(a.updated_at) >= SESSION_ANALYSIS_QUIET_MS;
}
