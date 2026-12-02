import { zodResolver } from '@hookform/resolvers/zod';
import type { ProfileBundle } from '@tandem/api-client';
import {
  SPORT_LEVELS,
  UNIT_LABELS,
  heightFromDisplay,
  heightToDisplay,
  weightFromDisplay,
  weightToDisplay,
  type SportLevel,
} from '@tandem/domain';
import { roundTo } from '@tandem/shared';
import { Button, ChoiceChip, ProvenanceBadge, Text } from '@tandem/ui';
import { birthDateInputSchema, decimalInputSchema } from '@tandem/validation';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { View } from 'react-native';
import { z } from 'zod';

import { TextField } from '@/components/TextField';
import { ChipGroup, ProfileLoader, SaveBar, Section } from '@/features/profile/components';
import { useLatestWeight, useProfileMutation } from '@/features/profile/hooks';
import { levelLabels } from '@/features/profile/labels';

const today = () => new Date().toISOString().slice(0, 10);
const optional = <T extends z.ZodType>(s: T) => z.union([z.literal('').transform(() => null), s]);

const formSchema = z.object({
  display_name: z.string().trim().max(60, { message: '60 caractères maximum' }),
  birth_date: optional(birthDateInputSchema(today())),
  height: optional(decimalInputSchema),
  biological_sex: z.enum(['female', 'male']).nullable(),
  sport_level: z.enum(SPORT_LEVELS).nullable(),
});
type FormIn = z.input<typeof formSchema>;
type FormOut = z.output<typeof formSchema>;

const isoToFr = (iso: string | null) => (iso ? iso.split('-').reverse().join('/') : '');

export default function InformationsScreen() {
  return (
    <ProfileLoader
      title="Informations"
      intro="Ces informations servent aux calculs (besoins énergétiques, zones d’effort). Tu peux les modifier à tout moment."
    >
      {(b) => <InformationsForm bundle={b} />}
    </ProfileLoader>
  );
}

function InformationsForm({ bundle: b }: { bundle: ProfileBundle }) {
  const units = b.preferences.unit_system;
  const u = UNIT_LABELS[units];
  const [status, setStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const save = useProfileMutation((s, v: Parameters<typeof s.updateProfile>[0]) =>
    s.updateProfile(v),
  );

  const { control, handleSubmit, setError } = useForm<FormIn, unknown, FormOut>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      display_name: b.profile.display_name ?? '',
      birth_date: isoToFr(b.profile.birth_date),
      height:
        b.profile.height_m != null
          ? String(roundTo(heightToDisplay(b.profile.height_m, units), 0))
          : '',
      biological_sex: b.profile.biological_sex,
      sport_level: b.profile.sport_level,
    },
  });

  const onSubmit = handleSubmit(async (v) => {
    const heightM = v.height == null ? null : roundTo(heightFromDisplay(v.height, units), 3);
    if (heightM != null && (heightM < 0.5 || heightM > 2.6)) {
      setError('height', {
        message: `Taille entre ${units === 'metric' ? '50 et 260 cm' : '20 et 102 in'}`,
      });
      return;
    }
    setStatus('idle');
    try {
      await save.mutateAsync({
        display_name: v.display_name === '' ? null : v.display_name,
        birth_date: v.birth_date,
        height_m: heightM,
        biological_sex: v.biological_sex,
        sport_level: v.sport_level,
      });
      setStatus('success');
    } catch {
      setStatus('error');
    }
  });

  return (
    <>
      <Section title="Toi">
        <Controller
          control={control}
          name="display_name"
          render={({ field, fieldState }) => (
            <TextField
              label="Prénom ou pseudo (facultatif)"
              autoComplete="given-name"
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              error={fieldState.error?.message}
            />
          )}
        />
        <Controller
          control={control}
          name="birth_date"
          render={({ field, fieldState }) => (
            <TextField
              label="Date de naissance (JJ/MM/AAAA)"
              placeholder="15/06/1990"
              keyboardType="numbers-and-punctuation"
              autoComplete="birthdate-full"
              value={field.value as string}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              error={fieldState.error?.message}
            />
          )}
        />
        <Controller
          control={control}
          name="height"
          render={({ field, fieldState }) => (
            <TextField
              label={`Taille (${u.height})`}
              keyboardType="decimal-pad"
              value={field.value as string}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              error={fieldState.error?.message}
            />
          )}
        />
      </Section>

      <Section
        title="Sexe biologique (facultatif)"
        hint="Utilisé uniquement par les formules physiologiques qui en dépendent (métabolisme de base). Sans réponse, Tandem utilise des formules qui n’en ont pas besoin."
      >
        <Controller
          control={control}
          name="biological_sex"
          render={({ field }) => (
            <View className="flex-row flex-wrap gap-s8">
              {(
                [
                  ['female', 'Femme'],
                  ['male', 'Homme'],
                  [null, 'Je ne préfère pas répondre'],
                ] as const
              ).map(([value, label]) => (
                <ChoiceChip
                  key={label}
                  label={label}
                  selected={field.value === value}
                  onPress={() => field.onChange(value)}
                />
              ))}
            </View>
          )}
        />
      </Section>

      <Section title="Niveau sportif général">
        <Controller
          control={control}
          name="sport_level"
          render={({ field }) => (
            <ChipGroup<SportLevel>
              options={SPORT_LEVELS}
              labels={levelLabels}
              selected={field.value ? [field.value] : []}
              onToggle={(l) => field.onChange(field.value === l ? null : l)}
            />
          )}
        />
      </Section>

      <SaveBar onSave={() => void onSubmit()} pending={save.isPending} status={status} />

      <WeightSection bundle={b} />
    </>
  );
}

function WeightSection({ bundle: b }: { bundle: ProfileBundle }) {
  const router = useRouter();
  const units = b.preferences.unit_system;
  const latest = useLatestWeight(b.healthConsent);
  const add = useProfileMutation((s, kg: number) => s.addWeight({ weight_kg: kg }));
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<'idle' | 'success' | 'error'>('idle');

  if (!b.healthConsent) {
    return (
      <Section
        title="Poids"
        hint="Le poids est une donnée de santé : Tandem ne l’enregistre qu’avec ton accord explicite."
      >
        <Button
          label="Gérer mon accord santé"
          variant="secondary"
          onPress={() => router.push('/profil/sante')}
        />
      </Section>
    );
  }

  const submit = async () => {
    setStatus('idle');
    const parsed = decimalInputSchema.safeParse(value);
    if (!parsed.success) return setError('Nombre attendu, par exemple 72,5');
    const kg = roundTo(weightFromDisplay(parsed.data, units), 2);
    if (kg < 20 || kg > 400) return setError('Poids hors des bornes plausibles');
    setError(null);
    try {
      await add.mutateAsync(kg);
      setValue('');
      setStatus('success');
    } catch {
      setStatus('error');
    }
  };

  const w = latest.data;
  return (
    <Section
      title="Poids"
      hint="Chaque saisie ajoute une pesée à ton historique. Une seule pesée ne permet aucune conclusion : ce sont les tendances qui comptent."
    >
      {w ? (
        <View className="gap-s4">
          <Text variant="display">
            {roundTo(weightToDisplay(Number(w.weight_kg), units), 1).toLocaleString('fr-FR')}{' '}
            {UNIT_LABELS[units].weight}
          </Text>
          <Text variant="caption">Le {new Date(w.measured_at).toLocaleDateString('fr-FR')}</Text>
          <ProvenanceBadge kind={w.data_quality} source="saisie manuelle" />
        </View>
      ) : (
        <Text variant="secondary">Aucune pesée enregistrée.</Text>
      )}
      <TextField
        label={`Nouvelle pesée (${UNIT_LABELS[units].weight})`}
        keyboardType="decimal-pad"
        value={value}
        onChangeText={setValue}
        error={error ?? undefined}
      />
      <SaveBar
        onSave={() => void submit()}
        pending={add.isPending}
        status={status}
        label="Ajouter la pesée"
      />
      <Button
        label="Évolution, composition et mensurations"
        variant="outline"
        onPress={() => router.push('/progression/corps')}
      />
    </Section>
  );
}
