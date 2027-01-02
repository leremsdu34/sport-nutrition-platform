import type { ProfileBundle } from '@tandem/api-client';
import {
  COACH_TONES,
  THEME_PREFERENCES,
  UNIT_SYSTEMS,
  type CoachTone,
  type ConsentType,
  type ThemePreference,
  type UnitSystem,
  type WeatherPlace,
} from '@tandem/domain';
import { Button, Text, Toggle } from '@tandem/ui';
import { preferencesUpdateSchema, profileUpdateSchema } from '@tandem/validation';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Linking, View } from 'react-native';

import { TextField } from '@/components/TextField';
import { COACH_AI_PROVIDER, COACH_CHAT_PROVIDERS } from '@/features/coach/labels';
import { useMealPhotoService } from '@/features/meal-photo/hooks';
import {
  useAskReminderPermission,
  useReminderPermission,
  useResyncReminders,
} from '@/features/notifications/hooks';
import { remindersSupported } from '@/features/notifications/reminders';
import { requestLocationPermission } from '@/features/notifications/weather';
import { WeatherPlacePicker } from '@/features/notifications/WeatherPlacePicker';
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

const MORNING_TIMES = ['06:30', '07:00', '07:30', '08:00', '08:30', '09:00'] as const;
const EVENING_TIMES = ['19:00', '20:00', '20:30', '21:00', '21:30', '22:00'] as const;
/** Heures proposées, plus l'heure enregistrée si elle n'en fait pas partie. */
const withCurrent = (times: readonly string[], current: string): string[] =>
  (times.includes(current) ? [...times] : [...times, current]).sort();
const timeLabels = (times: readonly string[]): Record<string, string> =>
  Object.fromEntries(
    times.map((t) => {
      const [h = '0', m = '00'] = t.split(':');
      return [t, `${Number(h)} h${m === '00' ? '' : ` ${m}`}`];
    }),
  );

/** État de l'autorisation des notifications du téléphone, avec l'action qui va avec. */
function ReminderPermission() {
  const permission = useReminderPermission();
  const ask = useAskReminderPermission();
  if (!remindersSupported) {
    return (
      <Text variant="caption">
        Les rappels arrivent sur l’app Android ou iPhone ; tes réglages valent pour tous tes
        appareils.
      </Text>
    );
  }
  if (permission.data === 'granted') return null;
  if (permission.data === 'denied') {
    return (
      <View className="gap-s8">
        <Text variant="caption">
          Les notifications de Tandem sont bloquées sur ce téléphone : aucun rappel ne s’affichera.
        </Text>
        <Button
          label="Ouvrir les réglages du téléphone"
          variant="outline"
          onPress={() => void Linking.openSettings()}
        />
      </View>
    );
  }
  return <Button label="Autoriser les rappels" variant="outline" onPress={() => void ask()} />;
}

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
    notify_checkin: p.notify_checkin,
    notify_training: p.notify_training,
    notify_nutrition: p.notify_nutrition,
    notify_weekly_review: p.notify_weekly_review,
    coach_auto_review: p.coach_auto_review,
    notify_morning_summary: p.notify_morning_summary,
  });
  const [useLocation, setUseLocation] = useState(p.weather_use_location);
  const [locationRefused, setLocationRefused] = useState(false);
  const [place, setPlace] = useState<WeatherPlace | null>(
    p.weather_place && p.weather_latitude !== null && p.weather_longitude !== null
      ? { name: p.weather_place, latitude: p.weather_latitude, longitude: p.weather_longitude }
      : null,
  );
  const [morning, setMorning] = useState(p.reminder_morning.slice(0, 5));
  const [evening, setEvening] = useState(p.reminder_evening.slice(0, 5));
  const resyncReminders = useResyncReminders();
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
      weather_use_location: useLocation,
      weather_place: place?.name ?? null,
      weather_latitude: place?.latitude ?? null,
      weather_longitude: place?.longitude ?? null,
      reminder_morning: morning,
      reminder_evening: evening,
    });
    const profile = profileUpdateSchema.safeParse({ timezone: timezone.trim() });
    if (!prefs.success) return setError(firstIssue(prefs.error));
    if (!profile.success) return setError('Fuseau horaire invalide (ex. Europe/Paris)');
    setError(null);
    try {
      await save.mutateAsync({ prefs: prefs.data, profile: profile.data });
      setStatus('success');
      resyncReminders();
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
        title="Rappels"
        hint="Programmés sur ton téléphone pour les 7 prochains jours, et mis à jour à chaque ouverture : un rappel disparaît quand c’est déjà fait."
      >
        <ReminderPermission />
        <Toggle
          label="Résumé du matin"
          value={notify.notify_morning_summary}
          onValueChange={(v) => {
            setStatus('idle');
            setNotify((n) => ({ ...n, notify_morning_summary: v }));
          }}
        />
        <Text variant="caption">
          Une notification à l’heure des rappels du matin : type de journée (high, moderate, low),
          séance prévue, état de forme et météo, avec des émoticônes. L’état de forme est un niveau
          (favorable, à surveiller, à ménager), jamais une mesure.
        </Text>
        {notify.notify_morning_summary && remindersSupported ? (
          <Toggle
            label="Météo à ma position"
            value={useLocation}
            onValueChange={(v) => {
              setStatus('idle');
              setLocationRefused(false);
              if (!v) return setUseLocation(false);
              void requestLocationPermission().then((perm) => {
                setUseLocation(perm === 'granted');
                setLocationRefused(perm !== 'granted');
              });
            }}
          />
        ) : null}
        {locationRefused ? (
          <View className="gap-s8">
            <Text variant="caption">
              Position refusée : choisis une ville, ou autorise la position dans les réglages du
              téléphone.
            </Text>
            <Button
              label="Ouvrir les réglages du téléphone"
              variant="outline"
              onPress={() => void Linking.openSettings()}
            />
          </View>
        ) : null}
        {notify.notify_morning_summary && useLocation ? (
          <Text variant="caption">
            Position approximative (environ 1 km), gardée sur ton téléphone et jamais enregistrée
            sur nos serveurs. Seules ses coordonnées partent au service météo.
          </Text>
        ) : null}
        {notify.notify_morning_summary && !useLocation ? (
          <WeatherPlacePicker
            value={place}
            onChange={(v) => {
              setStatus('idle');
              setPlace(v);
            }}
          />
        ) : null}
        <Toggle
          label="État de forme du matin"
          value={notify.notify_checkin}
          onValueChange={(v) => setNotify((n) => ({ ...n, notify_checkin: v }))}
        />
        <Toggle
          label="Séances prévues et ressenti"
          value={notify.notify_training}
          onValueChange={(v) => setNotify((n) => ({ ...n, notify_training: v }))}
        />
        <Toggle
          label="Journal alimentaire du soir"
          value={notify.notify_nutrition}
          onValueChange={(v) => setNotify((n) => ({ ...n, notify_nutrition: v }))}
        />
        <Toggle
          label="Bilan de la semaine"
          value={notify.notify_weekly_review}
          onValueChange={(v) => setNotify((n) => ({ ...n, notify_weekly_review: v }))}
        />
        <Toggle
          label="Synthèses préparées par les coachs IA"
          value={notify.coach_auto_review}
          onValueChange={(v) => setNotify((n) => ({ ...n, coach_auto_review: v }))}
        />
        <Text variant="caption">
          Analyses automatiques du coach IA, une seule fois chacune : le bilan du jour dès que ta
          nuit est reçue, l’analyse de chaque séance enregistrée, et l’analyse de tes repas à 20 h
          30. Le reste du temps, le coach ne travaille qu’à ta demande.
        </Text>
        <Text variant="caption">Rappels du matin</Text>
        <ChipGroup
          options={withCurrent(MORNING_TIMES, morning)}
          labels={timeLabels(withCurrent(MORNING_TIMES, morning))}
          selected={[morning]}
          onToggle={one(setMorning)}
        />
        <Text variant="caption">Rappels du soir</Text>
        <ChipGroup
          options={withCurrent(EVENING_TIMES, evening)}
          labels={timeLabels(withCurrent(EVENING_TIMES, evening))}
          selected={[evening]}
          onToggle={one(setEvening)}
        />
      </Section>

      <SaveBar
        onSave={() => void submit()}
        pending={save.isPending}
        status={status}
        error={error}
      />

      <PrivacySection
        onHealth={() => router.push('/profil/sante')}
        onMyData={() => router.push('/profil/donnees')}
      />
    </>
  );
}

const consentCopy: Partial<Record<ConsentType, { label: string; description: string }>> = {
  ai_coach: {
    label: 'Coachs IA',
    description: `Autorise l’envoi d’un profil minimisé aux modèles d’IA (${COACH_CHAT_PROVIDERS}), uniquement depuis nos serveurs, pour les conversations avec les coachs.`,
  },
  photos: {
    label: 'Photos de repas',
    description: `Autorise l’envoi des photos de repas que tu prends au modèle d’IA ${COACH_AI_PROVIDER}, depuis nos serveurs, pour estimer leur contenu. Retirer cet accord supprime tes photos et leurs analyses (les repas notés restent).`,
  },
};

function PrivacySection({ onHealth, onMyData }: { onHealth: () => void; onMyData: () => void }) {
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
      <Button label="Exporter ou supprimer mes données" variant="secondary" onPress={onMyData} />
    </Section>
  );
}
