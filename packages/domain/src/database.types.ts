// Fichier généré par `pnpm db:types` (supabase gen types) à partir des migrations.
// Écrit à la main pour les migrations 0001 et 0002 ; à régénérer dès que Supabase local tourne.
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type SourceType = 'manual' | 'healthkit' | 'health_connect' | 'garmin' | 'strava' | 'file_import' | 'ai_estimate' | 'computed';
type GoalType = 'fat_loss' | 'muscle_gain' | 'recomposition' | 'maintenance' | 'performance' | 'endurance' | 'strength' | 'mobility' | 'recovery';
type SportType = 'running' | 'strength_training' | 'tennis' | 'cycling' | 'swimming' | 'hiking' | 'team_sports' | 'yoga_mobility' | 'other';
type SportLevel = 'beginner' | 'intermediate' | 'advanced' | 'competitive';
type ConstraintCategory = 'injury' | 'medical' | 'allergy' | 'intolerance' | 'schedule' | 'other';
type ConsentType = 'terms' | 'privacy_policy' | 'health_data' | 'ai_coach' | 'photos' | 'integration_healthkit' | 'integration_health_connect' | 'integration_garmin' | 'integration_strava';

export interface Database {
  public: {
    Tables: {
      user_profiles: {
        Row: { user_id: string; display_name: string | null; birth_date: string | null; height_m: number | null; biological_sex: 'female' | 'male' | null; timezone: string; onboarding_completed_at: string | null; sport_level: SportLevel | null; created_at: string; updated_at: string };
        Insert: { user_id: string; display_name?: string | null; birth_date?: string | null; height_m?: number | null; biological_sex?: 'female' | 'male' | null; timezone?: string; onboarding_completed_at?: string | null; sport_level?: SportLevel | null };
        Update: { display_name?: string | null; birth_date?: string | null; height_m?: number | null; biological_sex?: 'female' | 'male' | null; timezone?: string; onboarding_completed_at?: string | null; sport_level?: SportLevel | null };
        Relationships: [];
      };
      user_preferences: {
        Row: { user_id: string; unit_system: 'metric' | 'imperial'; locale: string; coach_tone: 'tu' | 'vous'; theme: 'system' | 'light' | 'dark'; reduce_motion: boolean; notify_training: boolean; notify_nutrition: boolean; notify_weekly_review: boolean; week_starts_on: number; created_at: string; updated_at: string };
        Insert: { user_id: string; unit_system?: 'metric' | 'imperial'; locale?: string; coach_tone?: 'tu' | 'vous'; theme?: 'system' | 'light' | 'dark'; reduce_motion?: boolean; notify_training?: boolean; notify_nutrition?: boolean; notify_weekly_review?: boolean; week_starts_on?: number };
        Update: { unit_system?: 'metric' | 'imperial'; locale?: string; coach_tone?: 'tu' | 'vous'; theme?: 'system' | 'light' | 'dark'; reduce_motion?: boolean; notify_training?: boolean; notify_nutrition?: boolean; notify_weekly_review?: boolean; week_starts_on?: number };
        Relationships: [];
      };
      user_consents: {
        Row: { id: string; user_id: string; consent_type: ConsentType; document_version: string; granted: boolean; recorded_at: string; user_agent: string | null };
        Insert: { user_id?: string; consent_type: ConsentType; document_version: string; granted: boolean; user_agent?: string | null };
        Update: never;
        Relationships: [];
      };
      data_sources: {
        Row: { id: string; user_id: string; source_type: SourceType; label: string; metric_priorities: Json; is_active: boolean; created_at: string; updated_at: string };
        Insert: { user_id?: string; source_type: SourceType; label: string; metric_priorities?: Json; is_active?: boolean };
        Update: { label?: string; metric_priorities?: Json; is_active?: boolean };
        Relationships: [];
      };
      user_goals: {
        Row: { id: string; user_id: string; goal_type: GoalType; priority: number; created_at: string; updated_at: string };
        Insert: { user_id?: string; goal_type: GoalType; priority: number };
        Update: { goal_type?: GoalType; priority?: number };
        Relationships: [];
      };
      user_sports: {
        Row: { id: string; user_id: string; sport: SportType; level: SportLevel | null; sessions_per_week: number | null; usual_duration_min: number | null; created_at: string; updated_at: string };
        Insert: { user_id?: string; sport: SportType; level?: SportLevel | null; sessions_per_week?: number | null; usual_duration_min?: number | null };
        Update: { sport?: SportType; level?: SportLevel | null; sessions_per_week?: number | null; usual_duration_min?: number | null };
        Relationships: [];
      };
      user_training_preferences: {
        Row: { user_id: string; available_days: number[]; preferred_slots: string[]; equipment: string[]; created_at: string; updated_at: string };
        Insert: never;
        Update: { available_days?: number[]; preferred_slots?: string[]; equipment?: string[] };
        Relationships: [];
      };
      user_nutrition_preferences: {
        Row: { user_id: string; diet: string | null; meals_per_day: number | null; meal_times: string[]; cooking_time_min: number | null; budget: string | null; habits: string[]; liked_foods: string[]; excluded_foods: string[]; nutrition_focus: string[]; created_at: string; updated_at: string };
        Insert: never;
        Update: { diet?: string | null; meals_per_day?: number | null; meal_times?: string[]; cooking_time_min?: number | null; budget?: string | null; habits?: string[]; liked_foods?: string[]; excluded_foods?: string[]; nutrition_focus?: string[] };
        Relationships: [];
      };
      user_constraints: {
        Row: { id: string; user_id: string; category: ConstraintCategory; is_health: boolean; label: string; details: string | null; allergen: string | null; body_area: string | null; severity: string | null; starts_on: string | null; ends_on: string | null; is_active: boolean; created_at: string; updated_at: string };
        Insert: { category: ConstraintCategory; label: string; details?: string | null; allergen?: string | null; body_area?: string | null; severity?: string | null; starts_on?: string | null; ends_on?: string | null; is_active?: boolean };
        Update: { category?: ConstraintCategory; label?: string; details?: string | null; allergen?: string | null; body_area?: string | null; severity?: string | null; starts_on?: string | null; ends_on?: string | null; is_active?: boolean };
        Relationships: [];
      };
      body_measurements: {
        Row: { id: string; user_id: string; measured_at: string; weight_kg: number; source_type: SourceType; data_quality: 'measured' | 'estimated' | 'declared'; external_id: string | null; created_at: string };
        Insert: { measured_at?: string; weight_kg: number };
        Update: never;
        Relationships: [];
      };
      algorithm_versions: {
        Row: { algorithm_id: string; version: string; description: string; released_at: string; deprecated_at: string | null };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      privacy_requests: {
        Row: { id: string; user_id: string; kind: 'export' | 'delete'; status: 'pending' | 'processing' | 'completed' | 'failed'; requested_at: string; completed_at: string | null };
        Insert: { user_id?: string; kind: 'export' | 'delete' };
        Update: never;
        Relationships: [];
      };
    };
    Views: {
      user_consents_current: {
        Row: { user_id: string; consent_type: ConsentType; document_version: string; granted: boolean; recorded_at: string };
        Relationships: [];
      };
    };
    Functions: {
      has_consent: { Args: { p_type: ConsentType }; Returns: boolean };
      set_user_goals: {
        Args: { p_goals: GoalType[] };
        Returns: { id: string; user_id: string; goal_type: GoalType; priority: number; created_at: string; updated_at: string }[];
      };
    };
    Enums: {
      source_type: SourceType;
      data_quality: 'measured' | 'estimated' | 'declared';
      validation_status: 'pending' | 'validated' | 'rejected';
      consent_type: ConsentType;
      goal_type: GoalType;
      sport_type: SportType;
      sport_level: SportLevel;
      constraint_category: ConstraintCategory;
    };
    CompositeTypes: { [_ in never]: never };
  };
}
