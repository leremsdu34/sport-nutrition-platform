import type { Database } from '@tandem/domain';
import {
  constraintInputSchema,
  goalsInputSchema,
  nutritionPreferencesUpdateSchema,
  preferencesUpdateSchema,
  profileUpdateSchema,
  trainingPreferencesUpdateSchema,
  userSportInputSchema,
  weightInputSchema,
  type ConstraintInput,
  type GoalsInput,
  type NutritionPreferencesUpdate,
  type PreferencesUpdate,
  type ProfileUpdate,
  type TrainingPreferencesUpdate,
  type UserSportInput,
  type WeightInput,
} from '@tandem/validation';
import type { TandemClient } from './client';

/**
 * ProfileService (cahier § 15) : chaque écriture est validée par Zod avant l'envoi,
 * la RLS reste la garantie côté base. Les fonctions lèvent l'erreur Supabase telle quelle.
 */
type Tables = Database['public']['Tables'];
export type ProfileRow = Tables['user_profiles']['Row'];
export type PreferencesRow = Tables['user_preferences']['Row'];
export type GoalRow = Tables['user_goals']['Row'];
export type SportRow = Tables['user_sports']['Row'];
export type TrainingPreferencesRow = Tables['user_training_preferences']['Row'];
export type NutritionPreferencesRow = Tables['user_nutrition_preferences']['Row'];
export type ConstraintRow = Tables['user_constraints']['Row'];
export type MeasurementRow = Tables['body_measurements']['Row'];

/** Version des textes de consentement affichés dans l'app. */
export const CONSENT_DOCUMENT_VERSION = '1.0';

/** Retire les clés undefined (exactOptionalPropertyTypes) : une clé absente n'est pas modifiée. */
export function defined<T extends object>(v: T): { [K in keyof T]?: Exclude<T[K], undefined> } {
  return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined)) as {
    [K in keyof T]?: Exclude<T[K], undefined>;
  };
}

function unwrap<T>({ data, error }: { data: T; error: unknown }): T {
  if (error) throw error;
  return data;
}

export interface ProfileBundle {
  profile: ProfileRow;
  preferences: PreferencesRow;
  goals: GoalRow[];
  sports: SportRow[];
  training: TrainingPreferencesRow;
  nutrition: NutritionPreferencesRow;
  healthConsent: boolean;
}

export function createProfileService(client: TandemClient, userId: string) {
  const own = <K extends keyof Tables>(table: K) => client.from(table);

  return {
    async load(): Promise<ProfileBundle> {
      const [profile, preferences, goals, sports, training, nutrition, healthConsent] =
        await Promise.all([
          own('user_profiles').select('*').eq('user_id', userId).single().then(unwrap),
          own('user_preferences').select('*').eq('user_id', userId).single().then(unwrap),
          own('user_goals').select('*').order('priority').then(unwrap),
          own('user_sports').select('*').order('created_at').then(unwrap),
          own('user_training_preferences').select('*').eq('user_id', userId).single().then(unwrap),
          own('user_nutrition_preferences').select('*').eq('user_id', userId).single().then(unwrap),
          client.rpc('has_consent', { p_type: 'health_data' }).then(unwrap),
        ]);
      return {
        profile: profile as ProfileRow,
        preferences: preferences as PreferencesRow,
        goals: goals as GoalRow[],
        sports: sports as SportRow[],
        training: training as TrainingPreferencesRow,
        nutrition: nutrition as NutritionPreferencesRow,
        healthConsent: healthConsent === true,
      };
    },

    async updateProfile(input: ProfileUpdate) {
      const v = defined(profileUpdateSchema.parse(input));
      await own('user_profiles').update(v).eq('user_id', userId).then(unwrap);
    },

    async updatePreferences(input: PreferencesUpdate) {
      const v = defined(preferencesUpdateSchema.parse(input));
      await own('user_preferences').update(v).eq('user_id', userId).then(unwrap);
    },

    async setGoals(input: GoalsInput) {
      const goals = goalsInputSchema.parse(input);
      return client.rpc('set_user_goals', { p_goals: goals }).then(unwrap);
    },

    async upsertSport(input: UserSportInput) {
      const v = userSportInputSchema.parse(input);
      await own('user_sports').upsert(v, { onConflict: 'user_id,sport' }).then(unwrap);
    },

    async deleteSport(id: string) {
      await own('user_sports').delete().eq('id', id).then(unwrap);
    },

    async updateTraining(input: TrainingPreferencesUpdate) {
      const v = defined(trainingPreferencesUpdateSchema.parse(input));
      await own('user_training_preferences').update(v).eq('user_id', userId).then(unwrap);
    },

    async updateNutrition(input: NutritionPreferencesUpdate) {
      const v = defined(nutritionPreferencesUpdateSchema.parse(input));
      await own('user_nutrition_preferences').update(v).eq('user_id', userId).then(unwrap);
    },

    /** Contraintes visibles : celles de santé n'apparaissent qu'avec le consentement. */
    async listConstraints(): Promise<ConstraintRow[]> {
      return (await own('user_constraints')
        .select('*')
        .order('created_at')
        .then(unwrap)) as ConstraintRow[];
    },

    async saveConstraint(input: ConstraintInput, id?: string) {
      const v = constraintInputSchema.parse(input);
      if (id) await own('user_constraints').update(v).eq('id', id).then(unwrap);
      else await own('user_constraints').insert(v).then(unwrap);
    },

    async deleteConstraint(id: string) {
      await own('user_constraints').delete().eq('id', id).then(unwrap);
    },

    async latestWeight(): Promise<MeasurementRow | null> {
      const rows = (await own('body_measurements')
        .select('*')
        .not('weight_kg', 'is', null)
        .order('measured_at', { ascending: false })
        .limit(1)
        .then(unwrap)) as MeasurementRow[];
      return rows[0] ?? null;
    },

    async addWeight(input: WeightInput) {
      const { weight_kg, measured_at } = weightInputSchema.parse(input);
      await own('body_measurements')
        .insert(measured_at ? { weight_kg, measured_at } : { weight_kg })
        .then(unwrap);
    },

    /**
     * Consentement santé. Le retrait efface en base les données de santé
     * (contraintes de santé, poids) : l'interface doit le dire avant.
     */
    async setHealthConsent(granted: boolean) {
      await own('user_consents')
        .insert({
          consent_type: 'health_data',
          document_version: CONSENT_DOCUMENT_VERSION,
          granted,
        })
        .then(unwrap);
    },

    async listConsents() {
      return client.from('user_consents_current').select('*').then(unwrap);
    },

    async setConsent(consentType: Database['public']['Enums']['consent_type'], granted: boolean) {
      await own('user_consents')
        .insert({ consent_type: consentType, document_version: CONSENT_DOCUMENT_VERSION, granted })
        .then(unwrap);
    },
  };
}

export type ProfileService = ReturnType<typeof createProfileService>;
