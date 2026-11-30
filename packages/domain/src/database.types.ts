// Fichier généré par `pnpm db:types` (supabase gen types) à partir des migrations.
// Écrit à la main pour les migrations 0001 à 0004 ; à régénérer dès que Supabase local tourne.
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type SourceType = 'manual' | 'healthkit' | 'health_connect' | 'garmin' | 'strava' | 'file_import' | 'ai_estimate' | 'computed';
type GoalType = 'fat_loss' | 'muscle_gain' | 'recomposition' | 'maintenance' | 'performance' | 'endurance' | 'strength' | 'mobility' | 'recovery';
type SportType = 'running' | 'strength_training' | 'tennis' | 'cycling' | 'swimming' | 'hiking' | 'team_sports' | 'yoga_mobility' | 'other';
type SportLevel = 'beginner' | 'intermediate' | 'advanced' | 'competitive';
type ConstraintCategory = 'injury' | 'medical' | 'allergy' | 'intolerance' | 'schedule' | 'other';
type RunningType = 'easy' | 'repetitions' | 'intervals' | 'threshold' | 'long_run' | 'recovery' | 'free_run' | 'run_walk';
type StrengthFormat = 'traditional' | 'circuit' | 'hiit' | 'hirt';
type TennisType = 'match' | 'training' | 'technique' | 'physical';
type PlannedStatus = 'planned' | 'completed' | 'cancelled' | 'replaced';
type DataQuality = 'measured' | 'estimated' | 'declared';
type LoadSensitivity = 'conservative' | 'standard' | 'relaxed';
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
        Row: { user_id: string; available_days: number[]; preferred_slots: string[]; equipment: string[]; load_sensitivity: LoadSensitivity; created_at: string; updated_at: string };
        Insert: never;
        Update: { available_days?: number[]; preferred_slots?: string[]; equipment?: string[]; load_sensitivity?: LoadSensitivity };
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
      exercises: {
        Row: { id: string; user_id: string | null; slug: string | null; name: string; muscle_group: string; secondary_muscles: string[]; required_equipment: string[]; level: SportLevel; measure: 'reps' | 'time'; description: string | null; instructions: string | null; default_sets: number | null; default_reps: number | null; default_rest_s: number | null; created_at: string; updated_at: string };
        Insert: { name: string; muscle_group: string; secondary_muscles?: string[]; required_equipment?: string[]; level?: SportLevel; measure?: 'reps' | 'time'; description?: string | null; instructions?: string | null; default_sets?: number | null; default_reps?: number | null; default_rest_s?: number | null };
        Update: { name?: string; muscle_group?: string; secondary_muscles?: string[]; required_equipment?: string[]; level?: SportLevel; measure?: 'reps' | 'time'; description?: string | null; instructions?: string | null; default_sets?: number | null; default_reps?: number | null; default_rest_s?: number | null };
        Relationships: [];
      };
      planned_sessions: {
        Row: { id: string; user_id: string; sport: SportType; title: string | null; scheduled_on: string; start_time: string | null; planned_duration_min: number | null; planned_distance_m: number | null; target_rpe: number | null; running_type: RunningType | null; strength_format: StrengthFormat | null; tennis_type: TennisType | null; structure: Json; notes: string | null; status: PlannedStatus; replaced_by_id: string | null; series_id: string | null; created_at: string; updated_at: string };
        Insert: { id?: string; sport: SportType; title?: string | null; scheduled_on: string; start_time?: string | null; planned_duration_min?: number | null; planned_distance_m?: number | null; target_rpe?: number | null; running_type?: RunningType | null; strength_format?: StrengthFormat | null; tennis_type?: TennisType | null; structure?: Json; notes?: string | null; series_id?: string | null };
        Update: { sport?: SportType; title?: string | null; scheduled_on?: string; start_time?: string | null; planned_duration_min?: number | null; planned_distance_m?: number | null; target_rpe?: number | null; running_type?: RunningType | null; strength_format?: StrengthFormat | null; tennis_type?: TennisType | null; structure?: Json; notes?: string | null; status?: PlannedStatus; replaced_by_id?: string | null; series_id?: string | null };
        Relationships: [];
      };
      activities: {
        Row: { id: string; user_id: string; sport: SportType; title: string | null; started_at: string; timezone: string; local_date: string; duration_s: number; distance_m: number | null; elevation_gain_m: number | null; avg_cadence_spm: number | null; rpe: number | null; fatigue_after: number | null; energy_kcal: number | null; energy_quality: DataQuality | null; running_type: RunningType | null; strength_format: StrengthFormat | null; tennis_type: TennisType | null; notes: string | null; planned_session_id: string | null; source_type: SourceType; data_quality: DataQuality; external_id: string | null; imported_at: string | null; created_at: string; updated_at: string };
        Insert: { sport: SportType; title?: string | null; started_at: string; timezone?: string; duration_s: number; distance_m?: number | null; elevation_gain_m?: number | null; avg_cadence_spm?: number | null; rpe?: number | null; fatigue_after?: number | null; energy_kcal?: number | null; energy_quality?: DataQuality | null; running_type?: RunningType | null; strength_format?: StrengthFormat | null; tennis_type?: TennisType | null; notes?: string | null; planned_session_id?: string | null };
        Update: { sport?: SportType; title?: string | null; started_at?: string; timezone?: string; duration_s?: number; distance_m?: number | null; elevation_gain_m?: number | null; avg_cadence_spm?: number | null; rpe?: number | null; fatigue_after?: number | null; energy_kcal?: number | null; energy_quality?: DataQuality | null; running_type?: RunningType | null; strength_format?: StrengthFormat | null; tennis_type?: TennisType | null; notes?: string | null; planned_session_id?: string | null };
        Relationships: [];
      };
      exercise_sets: {
        Row: { id: string; user_id: string; activity_id: string; exercise_id: string; position: number; set_number: number; reps: number | null; load_kg: number | null; duration_s: number | null; rest_s: number | null; tempo: string | null; is_warmup: boolean; round: number | null; created_at: string };
        Insert: { activity_id: string; exercise_id: string; position: number; set_number: number; reps?: number | null; load_kg?: number | null; duration_s?: number | null; rest_s?: number | null; tempo?: string | null; is_warmup?: boolean; round?: number | null };
        Update: never;
        Relationships: [];
      };
      activity_health: {
        Row: { activity_id: string; user_id: string; avg_hr: number | null; max_hr: number | null; discomfort_area: string | null; discomfort_level: number | null; discomfort_note: string | null; source_type: SourceType; data_quality: DataQuality; created_at: string; updated_at: string };
        Insert: { activity_id: string; avg_hr?: number | null; max_hr?: number | null; discomfort_area?: string | null; discomfort_level?: number | null; discomfort_note?: string | null };
        Update: { avg_hr?: number | null; max_hr?: number | null; discomfort_area?: string | null; discomfort_level?: number | null; discomfort_note?: string | null };
        Relationships: [];
      };
      daily_checkins: {
        Row: { id: string; user_id: string; local_date: string; sleep_duration_min: number | null; sleep_quality: number | null; fatigue: number | null; stress: number | null; soreness: number | null; note: string | null; source_type: SourceType; data_quality: DataQuality; created_at: string; updated_at: string };
        Insert: { local_date: string; sleep_duration_min?: number | null; sleep_quality?: number | null; fatigue?: number | null; stress?: number | null; soreness?: number | null; note?: string | null };
        Update: { sleep_duration_min?: number | null; sleep_quality?: number | null; fatigue?: number | null; stress?: number | null; soreness?: number | null; note?: string | null };
        Relationships: [];
      };
      recovery_metrics: {
        Row: { id: string; user_id: string; local_date: string; resting_hr: number | null; hrv_rmssd_ms: number | null; pain_area: string | null; pain_level: number | null; source_type: SourceType; data_quality: DataQuality; external_id: string | null; imported_at: string | null; created_at: string; updated_at: string };
        Insert: { local_date: string; resting_hr?: number | null; hrv_rmssd_ms?: number | null; pain_area?: string | null; pain_level?: number | null };
        Update: { resting_hr?: number | null; hrv_rmssd_ms?: number | null; pain_area?: string | null; pain_level?: number | null };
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
      save_activity: {
        Args: { p_activity: Json; p_sets?: Json; p_health?: Json | null; p_id?: string | null };
        Returns: string;
      };
      save_checkin: {
        Args: { p_date: string; p_checkin: Json | null; p_health?: Json | null };
        Returns: undefined;
      };
      replace_planned_session: { Args: { p_id: string; p_session: Json }; Returns: string };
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
      running_session_type: RunningType;
      strength_format: StrengthFormat;
      tennis_session_type: TennisType;
      planned_session_status: PlannedStatus;
    };
    CompositeTypes: { [_ in never]: never };
  };
}
