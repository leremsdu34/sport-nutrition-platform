import type { ProfileBundle } from '@tandem/api-client';
import {
  COACH_TONES,
  THEME_PREFERENCES,
  UNIT_SYSTEMS,
  type CoachTone,
  type ConsentType,
  type ThemePreference,
  type UnitSystem,
} from '@tandem/domain';
import { Button, Text, Toggle } from '@tandem/ui';
import { preferencesUpdateSchema, profileUpdateSchema } from '@tandem/validation';
import { useRouter } from 'expo-router';
import { useState } from 'react';

import { TextField } from '@/components/TextField';
import { COACH_AI_PROVIDER } from '@/features/coach/labels';
import { useMealPhotoService } from '@/features/meal-photo/hooks';
import { useSessionStore } from '@/lib/session';
import {
  ChipGroup,
  ProfileLoader,
  SaveBar,
  Section,
  firstIssue,
} from '@/features/profile/components';
import { useConsents, useProfileMutation } from '@/features/profile/hooks';

export default function SettingsScreen() {
  return <ProfileLoader title="Paramètres">{(b) => <SettingsEditor bundle={b} />}</ProfileLoader>;
}

const unitLabels: Record<UnitSystem, string> = {
  metric: 'Métrique (kg, cm)',
  imperial: 'Impérial (lb, in)',
};
const toneLabels: Record<CoachTone, string> = { tu: 'Tutoiement', vous: 'Vouvoiement' };
const themeLabels: Record<ThemePreference, string> = {
  system: 'Comme l’appareil',
  light: 'Clair',
  dark: 'Sombre',
};
const weekStartLabels: Record<1 | 7, string> = { 1: 'Lundi', 7: 'Dimanche' };

function deviceTimezone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? null;
  } catch {
    return null;
  }
}

function SettingsEditor({ bundle: b }: { bundle: ProfileBundle }) {
  const router = useRouter();
  const p = b.preferences;
  const [units, setUnits] = useState<UnitSystem>(p.unit_system);
  const [tone, setTone] = useState<CoachTone>(p.coach_tone);
  const [theme, setTheme] = useState<ThemePreference>(p.theme);
  const [reduceMotion, setReduceMotion] = useState(p.reduce_motion);
  const [weekStart, setWeekStart] = useState<1 | 7>(p.week_starts_on === 7 ? 7 : 1);
  const [notify, setNotify] = useState({
    notify_training: p.notify_training,
    notify_nutrition: p.notify_nutrition,
    notify_weekly_review: p.notify_weekly_review,
  });
  const [timezone, setTimezone] = useState(b.profile.timezone);
  const [status, setStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);
  const device = deviceTimezone();

  const save = useProfileMutation(
    async (
      s,
      v: {
        prefs: Parameters<typeof s.updatePreferences>[0];
        profile: Parameters<typeof s.updateProfile>[0];
      },
    ) => {
      await s.updatePreferences(v.prefs);
      await s.updateProfile(v.profile);
    },
  );

  const submit = async () => {
    const prefs = preferencesUpdateSchema.safeParse({
      unit_system: units,
      coach_tone: tone,
      theme,
      reduce_motion: reduceMotion,
      week_starts_on: weekStart,
      ...notify,
    });
    const profile = profileUpdateSchema.safeParse({ timezone: timezone.trim() });
    if (!prefs.success) return setError(firstIssue(prefs.error));
    if (!profile.success) return setError('Fuseau horaire invalide (ex. Europe/Paris)');
    setError(null);
    try {
      await save.mutateAsync({ prefs: prefs.data, profile: profile.data });
      setStatus('success');
    } catch {
      setStatus('error');
    }
  };

  const one =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      setStatus('idle');
      set(v);
    };

  return (
    <>
      <Section title="Unités" hint="Tes données restent stockées en unités internationales.">
        <ChipGroup
          options={UNIT_SYSTEMS}
          labels={unitLabels}
          selected={[units]}
          onToggle={one(setUnits)}
        />
      </Section>

      <Section title="Fuseau horaire" hint="Sert à dater tes séances et tes repas.">
        <TextField
          label="Fuseau (ex. Europe/Paris)"
          autoCapitalize="none"
          value={timezone}
          onChangeText={setTimezone}
        />
        {device && device !== timezone ? (
          <Button
            label={`Utiliser celui de l’appareil (${device})`}
            variant="secondary"
            onPress={() => setTimezone(device)}
          />
        ) : null}
      </Section>

      <Section title="Coachs">
        <ChipGroup
          options={COACH_TONES}
          labels={toneLabels}
          selected={[tone]}
          onToggle={one(setTone)}
        />
      </Section>

      <Section title="Affichage">
        <ChipGroup
          options={THEME_PREFERENCES}
          labels={themeLabels}
          selected={[theme]}
          onToggle={one(setTheme)}
        />
        <Toggle
          label="Réduire les animations"
          value={reduceMotion}
          onValueChange={one(setReduceMotion)}
        />
        <Text variant="caption">Premier jour de la semaine</Text>
        <ChipGroup
          options={[1, 7] as const}
          labels={weekStartLabels}
          selected={[weekStart]}
          onToggle={one(setWeekStart)}
        />
      </Section>

      <Section
        title="Notifications"
        hint="Tes choix sont enregistrés dès maintenant ; les rappels arriveront avec le calendrier sportif et nutritionnel."
      >
        <Toggle
          label="Séances prévues"
          value={notify.notify_training}
          onValueChange={(v) => setNotify((n) => ({ ...n, notify_training: v }))}
        />
        <Toggle
          label="Repas et apports"
          value={notify.notify_nutrition}
          onValueChange={(v) => setNotify((n) => ({ ...n, notify_nutrition: v }))}
        />
        <Toggle
          label="Bilan de la semaine"
          value={notify.notify_weekly_review}
          onValueChange={(v) => setNotify((n) => ({ ...n, notify_weekly_review: v }))}
        />
      </Section>

      <SaveBar
        onSave={() => void submit()}
        pending={save.isPending}
        status={status}
        error={error}
      />

      <PrivacySection onHealth={() => router.push('/profil/sante')} />
    </>
  );
}

const consentCopy: Partial<Record<ConsentType, { label: string; description: string }>> = {
  ai_coach: {
    label: 'Coachs IA',
    description: `Autorise l’envoi d’un profil minimisé au modèle d’IA ${COACH_AI_PROVIDER}, uniquement depuis nos serveurs, pour les conversations avec les coachs.`,
  },
  photos: {
    label: 'Photos de repas',
    description: `Autorise l’envoi des photos de repas que tu prends au modèle d’IA ${COACH_AI_PROVIDER}, depuis nos serveurs, pour estimer leur contenu. Retirer cet accord supprime tes photos et leurs analyses (les repas notés restent).`,
  },
};

function PrivacySection({ onHealth }: { onHealth: () => void }) {
  const consents = useConsents();
  const photos = useMealPhotoService();
  const userId = useSessionStore((st) => st.session?.user.id);
  const set = useProfileMutation(async (s, v: { type: ConsentType; granted: boolean }) => {
    // Retrait de l'accord « photos » : les fichiers sont supprimés, la base efface les analyses.
    if (v.type === 'photos' && !v.granted && photos && userId) {
      await photos.deleteAllPhotos(userId).catch(() => undefined);
    }
    return s.setConsent(v.type, v.granted);
  });
  const current = (t: ConsentType) =>
    consents.data?.find((c) => c.consent_type === t)?.granted === true;

  return (
    <Section
      title="Confidentialité"
      hint="Chaque accord est daté et conservé comme preuve. Tu peux le retirer à tout moment."
    >
      {(Object.keys(consentCopy) as ConsentType[]).map((t) => (
        <Toggle
          key={t}
          label={consentCopy[t]!.label}
          description={consentCopy[t]!.description}
          value={current(t)}
          disabled={consents.isPending || set.isPending}
          onValueChange={(granted) => set.mutate({ type: t, granted })}
        />
      ))}
      <Button label="Données de santé" variant="secondary" onPress={onHealth} />
    </Section>
  );
}
