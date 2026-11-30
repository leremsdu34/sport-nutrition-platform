// Fichier généré par `pnpm db:types` (supabase gen types) à partir des migrations.
// Version initiale écrite à la main pour la migration 0001 ; à régénérer dès que Supabase local tourne.
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type SourceType = 'manual' | 'healthkit' | 'health_connect' | 'garmin' | 'strava' | 'file_import' | 'ai_estimate' | 'computed';
type ConsentType = 'terms' | 'privacy_policy' | 'health_data' | 'ai_coach' | 'photos' | 'integration_healthkit' | 'integration_health_connect' | 'integration_garmin' | 'integration_strava';

export interface Database {
  public: {
    Tables: {
      user_profiles: {
        Row: { user_id: string; display_name: string | null; birth_date: string | null; height_cm: number | null; biological_sex: 'female' | 'male' | null; timezone: string; onboarding_completed_at: string | null; created_at: string; updated_at: string };
        Insert: { user_id: string; display_name?: string | null; birth_date?: string | null; height_cm?: number | null; biological_sex?: 'female' | 'male' | null; timezone?: string; onboarding_completed_at?: string | null };
        Update: { display_name?: string | null; birth_date?: string | null; height_cm?: number | null; biological_sex?: 'female' | 'male' | null; timezone?: string; onboarding_completed_at?: string | null };
        Relationships: [];
      };
      user_preferences: {
        Row: { user_id: string; unit_system: 'metric' | 'imperial'; locale: string; coach_tone: 'tu' | 'vous'; theme: 'system' | 'light' | 'dark'; reduce_motion: boolean; created_at: string; updated_at: string };
        Insert: { user_id: string; unit_system?: 'metric' | 'imperial'; locale?: string; coach_tone?: 'tu' | 'vous'; theme?: 'system' | 'light' | 'dark'; reduce_motion?: boolean };
        Update: { unit_system?: 'metric' | 'imperial'; locale?: string; coach_tone?: 'tu' | 'vous'; theme?: 'system' | 'light' | 'dark'; reduce_motion?: boolean };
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
    Views: { [_ in never]: never };
    Functions: { [_ in never]: never };
    Enums: {
      source_type: SourceType;
      data_quality: 'measured' | 'estimated' | 'declared';
      validation_status: 'pending' | 'validated' | 'rejected';
      consent_type: ConsentType;
    };
    CompositeTypes: { [_ in never]: never };
  };
}
