// Fichier généré par `pnpm db:types` (supabase gen types) à partir des migrations.
// Écrit à la main pour les migrations 0001 à 0004, nutrition (Phase 6), coachs (Phases 7-8) et photo de repas (Phase 9) ; à régénérer dès que Supabase local tourne.
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type SourceType = 'manual' | 'healthkit' | 'health_connect' | 'garmin' | 'strava' | 'file_import' | 'ai_estimate' | 'computed';
type GoalType = 'fat_loss' | 'muscle_gain' | 'recomposition' | 'maintenance' | 'performance' | 'endurance' | 'strength' | 'mobility' | 'recovery';
type SportType = 'running' | 'strength_training' | 'tennis' | 'cycling' | 'swimming' | 'hiking' | 'team_sports' | 'yoga_mobility' | 'other';
type SportLevel = 'beginner' | 'intermediate' | 'advanced' | 'competitive';
type ActivityGoalMetric = 'race_5k' | 'race_10k' | 'race_half' | 'race_marathon' | 'weekly_distance' | 'exercise_1rm' | 'weekly_sessions';
type ConstraintCategory = 'injury' | 'medical' | 'allergy' | 'intolerance' | 'schedule' | 'other';
type RunningType = 'easy' | 'repetitions' | 'intervals' | 'threshold' | 'long_run' | 'recovery' | 'free_run' | 'run_walk';
type StrengthFormat = 'traditional' | 'circuit' | 'hiit' | 'hirt';
type TennisType = 'match' | 'training' | 'technique' | 'physical';
type PlannedStatus = 'planned' | 'completed' | 'cancelled' | 'replaced';
type DataQuality = 'measured' | 'estimated' | 'declared';
type LoadSensitivity = 'conservative' | 'standard' | 'relaxed';
type ConsentType = 'terms' | 'privacy_policy' | 'health_data' | 'ai_coach' | 'photos' | 'integration_healthkit' | 'integration_health_connect' | 'integration_garmin' | 'integration_strava';

type MealSlot = 'breakfast' | 'snack' | 'lunch' | 'pre_workout' | 'post_workout' | 'dinner' | 'custom';
type QuantityUnit = 'g' | 'ml' | 'portion' | 'serving';
type FoodSource = 'ciqual' | 'off' | 'user';
type DayCategory = 'rest' | 'running' | 'strength' | 'tennis' | 'recovery' | 'custom';
type CarbLevel = 'low' | 'moderate' | 'high';
type Nutrients = { energy_kcal: number | null; protein_g: number | null; carbs_g: number | null; sugars_g: number | null; fat_g: number | null; sat_fat_g: number | null; fiber_g: number | null; salt_g: number | null; alcohol_g: number | null; micros: Json };
type NutrientsInput = Partial<Nutrients>;
type FoodLineRow = { id: string; user_id: string; meal_slot: MealSlot; meal_label: string | null; food_item_id: string | null; recipe_id: string | null; quantity: number; unit: QuantityUnit; portion_label: string | null; grams: number; position: number; created_at: string };
type FoodLineInsert = { meal_slot: MealSlot; meal_label?: string | null; food_item_id?: string | null; recipe_id?: string | null; quantity: number; unit: QuantityUnit; portion_label?: string | null; grams: number; position?: number };
type FoodLineUpdate = { meal_slot?: MealSlot; meal_label?: string | null; quantity?: number; unit?: QuantityUnit; portion_label?: string | null; grams?: number; position?: number };
type FoodItemRow = { id: string; owner_user_id: string | null; source_code: FoodSource; source_version: string | null; external_id: string | null; barcode: string | null; name: string; brand: string | null; category: string | null; basis: 'g' | 'ml'; density_g_per_ml: number | null; data_quality: DataQuality; confidence: number | null; imported_at: string | null; search_text: string; created_at: string; updated_at: string } & Nutrients;

type CoachKind = 'nutrition' | 'sport' | 'global';
type CoachBrief = 'form' | 'training' | 'nutrition' | 'meal' | 'session' | 'day';
type ProposalKind = 'meal' | 'day_template' | 'target_change' | 'memory' | 'training_change' | 'nutrition_plan';
type ProposalStatus = 'pending' | 'accepted' | 'rejected' | 'expired';
type MemoryCategory = 'goals' | 'preferences' | 'constraints' | 'habits' | 'decisions' | 'communication';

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
        Row: { user_id: string; unit_system: 'metric' | 'imperial'; locale: string; coach_tone: 'tu' | 'vous'; theme: 'system' | 'light' | 'dark'; reduce_motion: boolean; notify_training: boolean; notify_nutrition: boolean; notify_weekly_review: boolean; notify_checkin: boolean; reminder_morning: string; reminder_evening: string; week_starts_on: number; coach_auto_review: boolean; notify_morning_summary: boolean; weather_place: string | null; weather_latitude: number | null; weather_longitude: number | null; weather_use_location: boolean; progression_layout: 'feed' | 'tabs'; home_body_chart: boolean; weight_trend: boolean; created_at: string; updated_at: string };
        Insert: { user_id: string; unit_system?: 'metric' | 'imperial'; locale?: string; coach_tone?: 'tu' | 'vous'; theme?: 'system' | 'light' | 'dark'; reduce_motion?: boolean; notify_training?: boolean; notify_nutrition?: boolean; notify_weekly_review?: boolean; notify_checkin?: boolean; reminder_morning?: string; reminder_evening?: string; week_starts_on?: number; coach_auto_review?: boolean; notify_morning_summary?: boolean; weather_place?: string | null; weather_latitude?: number | null; weather_longitude?: number | null; weather_use_location?: boolean; progression_layout?: 'feed' | 'tabs'; home_body_chart?: boolean; weight_trend?: boolean };
        Update: { unit_system?: 'metric' | 'imperial'; locale?: string; coach_tone?: 'tu' | 'vous'; theme?: 'system' | 'light' | 'dark'; reduce_motion?: boolean; notify_training?: boolean; notify_nutrition?: boolean; notify_weekly_review?: boolean; notify_checkin?: boolean; reminder_morning?: string; reminder_evening?: string; week_starts_on?: number; coach_auto_review?: boolean; notify_morning_summary?: boolean; weather_place?: string | null; weather_latitude?: number | null; weather_longitude?: number | null; weather_use_location?: boolean; progression_layout?: 'feed' | 'tabs'; home_body_chart?: boolean; weight_trend?: boolean };
        Relationships: [];
      };
      user_consents: {
        Row: { id: string; user_id: string; consent_type: ConsentType; document_version: string; granted: boolean; recorded_at: string; user_agent: string | null };
        Insert: { user_id?: string; consent_type: ConsentType; document_version: string; granted: boolean; user_agent?: string | null };
        Update: never;
        Relationships: [];
      };
      data_sources: {
        Row: { id: string; user_id: string; source_type: SourceType; label: string; metric_priorities: Json; is_active: boolean; granted_scopes: string[]; last_synced_at: string | null; created_at: string; updated_at: string };
        Insert: { user_id?: string; source_type: SourceType; label: string; metric_priorities?: Json; is_active?: boolean; granted_scopes?: string[]; last_synced_at?: string | null };
        Update: { label?: string; metric_priorities?: Json; is_active?: boolean; granted_scopes?: string[]; last_synced_at?: string | null };
        Relationships: [];
      };
      activity_progress_settings: {
        Row: { user_id: string; sport: SportType; level: SportLevel; created_at: string; updated_at: string };
        Insert: { user_id?: string; sport: SportType; level: SportLevel };
        Update: { level?: SportLevel };
        Relationships: [];
      };
      activity_goals: {
        Row: { id: string; user_id: string; sport: SportType; metric: ActivityGoalMetric; exercise_id: string | null; target_value: number; target_date: string | null; created_at: string; updated_at: string };
        Insert: { id?: string; user_id?: string; sport: SportType; metric: ActivityGoalMetric; exercise_id?: string | null; target_value: number; target_date?: string | null };
        Update: { target_value?: number; target_date?: string | null };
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
        Row: { user_id: string; available_days: number[]; preferred_slots: string[]; equipment: string[]; load_sensitivity: LoadSensitivity; level_description: string | null; created_at: string; updated_at: string };
        Insert: never;
        Update: { available_days?: number[]; preferred_slots?: string[]; equipment?: string[]; load_sensitivity?: LoadSensitivity; level_description?: string | null };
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
        Row: { id: string; user_id: string; measured_at: string; weight_kg: number | null; body_fat_pct: number | null; body_fat_method: string | null; muscle_mass_kg: number | null; waist_cm: number | null; hip_cm: number | null; chest_cm: number | null; arm_cm: number | null; thigh_cm: number | null; source_type: SourceType; data_quality: 'measured' | 'estimated' | 'declared'; external_id: string | null; origin: string | null; imported_at: string | null; created_at: string };
        Insert: { measured_at?: string; weight_kg?: number | null; body_fat_pct?: number | null; body_fat_method?: string | null; muscle_mass_kg?: number | null; waist_cm?: number | null; hip_cm?: number | null; chest_cm?: number | null; arm_cm?: number | null; thigh_cm?: number | null };
        Update: never;
        Relationships: [];
      };
      body_composition_goals: {
        Row: { user_id: string; target_weight_kg: number | null; target_body_fat_pct: number | null; target_waist_cm: number | null; target_date: string | null; created_at: string; updated_at: string };
        Insert: { target_weight_kg?: number | null; target_body_fat_pct?: number | null; target_waist_cm?: number | null; target_date?: string | null };
        Update: { target_weight_kg?: number | null; target_body_fat_pct?: number | null; target_waist_cm?: number | null; target_date?: string | null };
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
        Row: { id: string; user_id: string; local_date: string; resting_hr: number | null; hrv_rmssd_ms: number | null; steps: number | null; pain_area: string | null; pain_level: number | null; source_type: SourceType; data_quality: DataQuality; external_id: string | null; origin: string | null; imported_at: string | null; created_at: string; updated_at: string };
        Insert: { local_date: string; resting_hr?: number | null; hrv_rmssd_ms?: number | null; pain_area?: string | null; pain_level?: number | null };
        Update: { resting_hr?: number | null; hrv_rmssd_ms?: number | null; pain_area?: string | null; pain_level?: number | null };
        Relationships: [];
      };
      import_batches: {
        Row: { id: string; user_id: string; source_type: SourceType; label: string | null; algorithm: string; created_count: number; merged_count: number; ignored_count: number; known_count: number; sleep_count: number; daily_count: number; weight_count: number; skipped_health: number; created_at: string };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      activity_imports: {
        Row: { id: string; user_id: string; activity_id: string | null; batch_id: string | null; source_type: SourceType; external_id: string; origin: string | null; source_sport: string | null; started_at: string; duration_s: number; resolution: 'created' | 'merged' | 'ignored'; fill_only: boolean; previous: Json | null; imported_at: string };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      sleep_records: {
        Row: { id: string; user_id: string; local_date: string; started_at: string; ended_at: string; asleep_min: number; awake_min: number | null; deep_min: number | null; light_min: number | null; rem_min: number | null; source_type: SourceType; data_quality: DataQuality; external_id: string; origin: string | null; imported_at: string; created_at: string; updated_at: string };
        Insert: never;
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
      food_sources: {
        Row: { code: FoodSource; name: string; publisher: string; license: string; license_url: string | null; attribution: string; version: string | null; reliability: 'reference' | 'label' | 'user'; updated_at: string };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      food_items: {
        Row: FoodItemRow;
        Insert: { id?: string; source_code: 'user' | 'off'; external_id?: string | null; barcode?: string | null; name: string; brand?: string | null; category?: string | null; basis?: 'g' | 'ml'; density_g_per_ml?: number | null } & NutrientsInput;
        Update: { name?: string; brand?: string | null; category?: string | null; basis?: 'g' | 'ml'; density_g_per_ml?: number | null } & NutrientsInput;
        Relationships: [];
      };
      food_portions: {
        Row: { id: string; food_item_id: string; owner_user_id: string | null; label: string; grams: number; created_at: string };
        Insert: { food_item_id: string; label: string; grams: number };
        Update: never;
        Relationships: [];
      };
      food_favorites: {
        Row: { user_id: string; food_item_id: string; created_at: string };
        Insert: { food_item_id: string };
        Update: never;
        Relationships: [];
      };
      food_item_completions: {
        Row: { user_id: string; food_item_id: string; energy_kcal: number | null; protein_g: number | null; carbs_g: number | null; sugars_g: number | null; fat_g: number | null; sat_fat_g: number | null; fiber_g: number | null; salt_g: number | null; alcohol_g: number | null; created_at: string; updated_at: string };
        Insert: { food_item_id: string; energy_kcal?: number | null; protein_g?: number | null; carbs_g?: number | null; sugars_g?: number | null; fat_g?: number | null; sat_fat_g?: number | null; fiber_g?: number | null; salt_g?: number | null; alcohol_g?: number | null };
        Update: { food_item_id?: string; energy_kcal?: number | null; protein_g?: number | null; carbs_g?: number | null; sugars_g?: number | null; fat_g?: number | null; sat_fat_g?: number | null; fiber_g?: number | null; salt_g?: number | null; alcohol_g?: number | null };
        Relationships: [];
      };
      recipes: {
        Row: { id: string; user_id: string; name: string; servings: number; cooked_weight_g: number | null; notes: string | null; is_favorite: boolean; created_at: string; updated_at: string };
        Insert: { id?: string; name: string; servings?: number; cooked_weight_g?: number | null; notes?: string | null; is_favorite?: boolean };
        Update: { name?: string; servings?: number; cooked_weight_g?: number | null; notes?: string | null; is_favorite?: boolean };
        Relationships: [];
      };
      recipe_ingredients: {
        Row: { id: string; user_id: string; recipe_id: string; food_item_id: string; quantity: number; unit: QuantityUnit; portion_label: string | null; grams: number; position: number; created_at: string };
        Insert: { recipe_id: string; food_item_id: string; quantity: number; unit: QuantityUnit; portion_label?: string | null; grams: number; position?: number };
        Update: { food_item_id?: string; quantity?: number; unit?: QuantityUnit; portion_label?: string | null; grams?: number; position?: number };
        Relationships: [];
      };
      nutrition_day_types: {
        Row: { id: string; user_id: string; name: string; category: DayCategory; carb_level: CarbLevel | null; energy_kcal: number | null; protein_g: number | null; carbs_g: number | null; fat_g: number | null; fiber_g: number | null; water_ml: number | null; meal_split: Json; origin: 'manual' | 'engine' | 'coach'; algorithm_version: string | null; rationale: string | null; is_default: boolean; position: number; created_at: string; updated_at: string };
        Insert: { id?: string; name: string; category?: DayCategory; carb_level?: CarbLevel | null; energy_kcal?: number | null; protein_g?: number | null; carbs_g?: number | null; fat_g?: number | null; fiber_g?: number | null; water_ml?: number | null; meal_split?: Json; origin?: 'manual' | 'engine' | 'coach'; algorithm_version?: string | null; rationale?: string | null; is_default?: boolean; position?: number };
        Update: { name?: string; category?: DayCategory; carb_level?: CarbLevel | null; energy_kcal?: number | null; protein_g?: number | null; carbs_g?: number | null; fat_g?: number | null; fiber_g?: number | null; water_ml?: number | null; meal_split?: Json; origin?: 'manual' | 'engine' | 'coach'; algorithm_version?: string | null; rationale?: string | null; is_default?: boolean; position?: number };
        Relationships: [];
      };
      nutrition_target_history: {
        Row: { id: number; user_id: string; day_type_id: string | null; op: 'insert' | 'update' | 'delete'; snapshot: Json; changed_at: string };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      nutrition_templates: {
        Row: { id: string; user_id: string; kind: 'day' | 'meal'; name: string; category: DayCategory | null; day_type_id: string | null; meal_slot: MealSlot | null; notes: string | null; is_favorite: boolean; created_at: string; updated_at: string };
        Insert: { id?: string; kind: 'day' | 'meal'; name: string; category?: DayCategory | null; day_type_id?: string | null; meal_slot?: MealSlot | null; notes?: string | null; is_favorite?: boolean };
        Update: { name?: string; category?: DayCategory | null; day_type_id?: string | null; meal_slot?: MealSlot | null; notes?: string | null; is_favorite?: boolean };
        Relationships: [];
      };
      nutrition_template_items: {
        Row: FoodLineRow & { template_id: string };
        Insert: FoodLineInsert & { template_id: string };
        Update: FoodLineUpdate;
        Relationships: [];
      };
      nutrition_plan_days: {
        Row: { id: string; user_id: string; local_date: string; day_type_id: string | null; template_id: string | null; notes: string | null; created_at: string; updated_at: string };
        Insert: { id?: string; local_date: string; day_type_id?: string | null; template_id?: string | null; notes?: string | null };
        Update: { day_type_id?: string | null; template_id?: string | null; notes?: string | null };
        Relationships: [];
      };
      nutrition_plan_items: {
        Row: FoodLineRow & { plan_day_id: string };
        Insert: FoodLineInsert & { plan_day_id: string };
        Update: FoodLineUpdate;
        Relationships: [];
      };
      food_entries: {
        Row: { id: string; user_id: string; local_date: string; meal_slot: MealSlot; meal_label: string | null; consumed_time: string | null; food_item_id: string | null; recipe_id: string | null; plan_item_id: string | null; quantity: number; unit: QuantityUnit; portion_label: string | null; grams: number; name: string; brand: string | null; source_code: FoodSource | null; algorithm_version: string | null; source_type: SourceType; validation_status: 'pending' | 'validated' | 'rejected'; photo_analysis_id: string | null; created_at: string; updated_at: string } & Nutrients;
        Insert: { local_date: string; meal_slot: MealSlot; meal_label?: string | null; consumed_time?: string | null; food_item_id?: string | null; recipe_id?: string | null; plan_item_id?: string | null; quantity: number; unit: QuantityUnit; portion_label?: string | null; grams: number; name: string; brand?: string | null; source_code?: FoodSource | null; algorithm_version?: string | null } & NutrientsInput;
        Update: { local_date?: string; meal_slot?: MealSlot; meal_label?: string | null; consumed_time?: string | null; quantity?: number; unit?: QuantityUnit; portion_label?: string | null; grams?: number; algorithm_version?: string | null } & NutrientsInput;
        Relationships: [];
      };
      hydration_logs: {
        Row: { id: string; user_id: string; local_date: string; volume_ml: number; created_at: string };
        Insert: { local_date: string; volume_ml: number };
        Update: never;
        Relationships: [];
      };
      coach_conversations: {
        Row: { id: string; user_id: string; coach: CoachKind; title: string | null; origin: 'user' | 'auto_weekly' | 'auto_daily'; review_week: string | null; brief: CoachBrief | null; brief_date: string | null; created_at: string; last_message_at: string };
        Insert: never;
        Update: { title?: string | null };
        Relationships: [];
      };
      coach_messages: {
        Row: { id: string; user_id: string; conversation_id: string; role: 'user' | 'assistant'; content: string; status: 'complete' | 'error' | 'refused'; tools_used: string[]; number_check: Json | null; model: string | null; prompt_version: string | null; document_ids: string[]; automatic: boolean; activity_id: string | null; created_at: string };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      coach_proposals: {
        Row: { id: string; user_id: string; conversation_id: string; message_id: string | null; coach: CoachKind; kind: ProposalKind; status: ProposalStatus; validation_level: 'confirm' | 'confirm_explicit'; title: string; rationale: string | null; payload: Json; computed: Json; algorithms: string[]; applied_ref: Json | null; created_at: string; decided_at: string | null };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      meal_photo_analyses: {
        Row: { id: string; user_id: string; local_date: string; meal_slot: MealSlot; meal_label: string | null; status: 'pending' | 'validated' | 'discarded'; photo_path: string | null; keep_photo: boolean; photo_deleted_at: string | null; items: Json; questions: string[]; description: string | null; model: string | null; prompt_version: string | null; entry_count: number; created_at: string; decided_at: string | null };
        Insert: never;
        Update: { keep_photo?: boolean };
        Relationships: [];
      };
      coach_documents: {
        Row: { id: string; user_id: string; coach: CoachKind; conversation_id: string | null; name: string; mime: string; size_bytes: number; kind: string; title: string | null; summary: string | null; content: string; truncated: boolean; model: string | null; prompt_version: string | null; created_at: string };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      coordination_alerts: {
        Row: { id: string; user_id: string; local_date: string; rule: string; severity: 'info' | 'warning'; owner: 'sport' | 'nutrition'; title: string; reasons: string[]; suggestion: Json | null; data_used: Json; algorithms: string[]; inputs_hash: string; status: 'open' | 'accepted' | 'dismissed' | 'resolved' | 'expired'; applied_ref: Json | null; created_at: string; decided_at: string | null };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      coach_memory_items: {
        Row: { id: string; user_id: string; category: MemoryCategory; content: string; source: 'user' | 'coach'; proposal_id: string | null; created_at: string; updated_at: string };
        Insert: { category: MemoryCategory; content: string };
        Update: { category?: MemoryCategory; content?: string };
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
      search_foods: { Args: { p_query: string; p_limit?: number }; Returns: FoodItemRow[] };
      confirm_meal_photo: { Args: { p_id: string; p_entries: Json }; Returns: number };
      discard_meal_photo: { Args: { p_id: string }; Returns: undefined };
      duplicate_recipe: { Args: { p_id: string; p_name?: string | null }; Returns: string };
      duplicate_template: { Args: { p_id: string; p_name?: string | null }; Returns: string };
      apply_nutrition_template: {
        Args: { p_template_id: string; p_dates: string[]; p_replace?: boolean; p_slot?: MealSlot | null };
        Returns: number;
      };
      has_consent: { Args: { p_type: ConsentType }; Returns: boolean };
      coach_usage: {
        Args: Record<string, never>;
        Returns: { month_tokens: number; today_messages: number }[];
      };
      import_health_data: {
        Args: { p_source: SourceType; p_payload: Json; p_timezone?: string; p_label?: string | null };
        Returns: Json;
      };
      delete_imported_data: { Args: { p_source: SourceType }; Returns: Json };
      save_activity: {
        Args: { p_activity: Json; p_sets?: Json; p_health?: Json | null; p_id?: string | null };
        Returns: string;
      };
      save_checkin: {
        Args: { p_date: string; p_checkin: Json | null; p_health?: Json | null };
        Returns: undefined;
      };
      replace_planned_session: { Args: { p_id: string; p_session: Json }; Returns: string };
      decide_coach_proposal: {
        Args: { p_id: string; p_decision: 'accept' | 'reject'; p_explicit?: boolean };
        Returns: Json;
      };
      verify_maintenance_token: {
        Args: { p_token: string };
        Returns: boolean;
      };
      run_daily_maintenance: {
        Args: Record<string, never>;
        Returns: Json;
      };
      decide_coordination_alert: {
        Args: { p_id: string; p_decision: 'accept' | 'dismiss' };
        Returns: Json;
      };
      export_my_data: {
        Args: Record<string, never>;
        Returns: Json;
      };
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
