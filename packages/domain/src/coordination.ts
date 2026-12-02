/**
 * Moteur de coordination entre le coach sportif et le coach alimentaire (cahier § 10,
 * Phase 0 § 12) : alertes de contradiction et journal des décisions.
 */
export const COORDINATION_RULES = [
  'hard_session_low_carb',
  'rest_type_on_session_day',
  'hard_session_while_ease',
  'hard_session_while_watch',
] as const;
export type CoordinationRule = (typeof COORDINATION_RULES)[number];

export const COORDINATION_ALERT_STATUSES = [
  'open',
  'accepted',
  'dismissed',
  'resolved',
  'expired',
] as const;
export type CoordinationAlertStatus = (typeof COORDINATION_ALERT_STATUSES)[number];

export type CoordinationSeverity = 'info' | 'warning';

/** Action proposée par une alerte : changer le type de journée, ou en parler au coach. */
export type CoordinationSuggestion =
  | {
      kind: 'set_day_type';
      day_type_id: string;
      day_type_name: string;
      /** Plan de la date au moment de l'alerte : un plan modifié depuis n'est pas écrasé. */
      plan_day_id: string;
      plan_updated_at: string;
    }
  | {
      kind: 'ask_coach';
      coach: 'sport' | 'nutrition';
      /** Question pré-remplie pour le coach. */
      prompt: string;
    };

export const COORDINATION_STATUS_LABELS: Record<CoordinationAlertStatus, string> = {
  open: 'À traiter',
  accepted: 'Acceptée',
  dismissed: 'Ignorée',
  resolved: 'Résolue d’elle-même',
  expired: 'Expirée',
};

/** Statuts des propositions des coachs, pour le journal des décisions. */
export const PROPOSAL_STATUS_LABELS: Record<
  'pending' | 'accepted' | 'rejected' | 'expired',
  string
> = {
  pending: 'En attente',
  accepted: 'Validée',
  rejected: 'Refusée',
  expired: 'Expirée',
};

/** Types d'événements qui déclenchent un nouveau contrôle croisé (Phase 0 § 12.2). */
export const COORDINATION_TRIGGER_EVENTS = [
  'training.plan_changed',
  'training.activity_changed',
  'nutrition.plan_changed',
  'nutrition.targets_changed',
  'recovery.checkin_changed',
  'recovery.metrics_changed',
  'recovery.sleep_changed',
  'profile.training_preferences_changed',
] as const;
