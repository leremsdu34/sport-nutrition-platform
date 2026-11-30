import { zodResolver } from '@hookform/resolvers/zod';
import type { ConstraintRow, ProfileBundle } from '@tandem/api-client';
import {
  ALLERGENS,
  BODY_AREAS,
  CONSTRAINT_CATEGORIES,
  SEVERITIES,
  isHealthConstraint,
  type ConstraintCategory,
} from '@tandem/domain';
import { Button, Card, ChoiceChip, Chip, EmptyState, Text } from '@tandem/ui';
import { constraintInputSchema, type ConstraintInput } from '@tandem/validation';
import { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { ActivityIndicator, View } from 'react-native';

import { TextField } from '@/components/TextField';
import { ChipGroup, ProfileLoader, SaveBar, Section } from '@/features/profile/components';
import { useConstraints, useProfileMutation } from '@/features/profile/hooks';
import {
  allergenLabels,
  bodyAreaLabels,
  categoryLabels,
  severityLabels,
} from '@/features/profile/labels';

export default function HealthScreen() {
  return (
    <ProfileLoader
      title="Santé et contraintes"
      intro="Blessures, allergies et contraintes permettent aux coachs d’écarter ce qui ne te convient pas. Tout est facultatif."
    >
      {(b) => <HealthContent bundle={b} />}
    </ProfileLoader>
  );
}

function HealthContent({ bundle: b }: { bundle: ProfileBundle }) {
  const constraints = useConstraints();
  return (
    <>
      <HealthConsentCard granted={b.healthConsent} />
      <Section title="Tes contraintes">
        {constraints.isPending ? (
          <ActivityIndicator accessibilityLabel="Chargement des contraintes" />
        ) : constraints.data?.length ? (
          constraints.data.map((c) => <ConstraintItem key={c.id} item={c} />)
        ) : (
          <EmptyState title="Aucune contrainte" body="Ajoute-en une si besoin, ci-dessous." />
        )}
      </Section>
      <ConstraintForm healthAllowed={b.healthConsent} />
    </>
  );
}

function HealthConsentCard({ granted }: { granted: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const consent = useProfileMutation((s, g: boolean) => s.setHealthConsent(g));

  if (!granted) {
    return (
      <Card variant="recovery" className="gap-s8">
        <Text variant="heading">Ton accord pour les données de santé</Text>
        <Text variant="secondary">
          Poids, blessures, allergies, intolérances et situation médicale sont des données de santé.
          Tandem ne les enregistre qu’avec ton accord explicite. Elles servent uniquement à adapter
          tes entraînements et tes repas, ne sont jamais vendues, et tu peux retirer ton accord à
          tout moment : elles sont alors effacées.
        </Text>
        <Button
          label="J’accepte"
          variant="sport"
          loading={consent.isPending}
          onPress={() => consent.mutate(true)}
        />
        {consent.isError ? (
          <Text variant="caption" className="text-error" accessibilityRole="alert">
            L’enregistrement de ton accord a échoué. Réessaie.
          </Text>
        ) : null}
      </Card>
    );
  }

  return (
    <Card className="gap-s8">
      <Chip label="Accord santé donné" variant="recovery" />
      <Text variant="secondary">
        Tes données de santé sont protégées : visibles par toi seul, chaque modification est
        journalisée.
      </Text>
      {confirming ? (
        <View className="gap-s8" accessibilityLiveRegion="polite">
          <Text variant="body" className="text-error">
            Retirer ton accord efface définitivement ton poids, tes blessures, allergies,
            intolérances et ta situation médicale. Les contraintes d’emploi du temps sont
            conservées.
          </Text>
          <Button
            label="Retirer et effacer"
            variant="destructive"
            loading={consent.isPending}
            onPress={() => consent.mutate(false, { onSuccess: () => setConfirming(false) })}
          />
          <Button label="Annuler" variant="outline" onPress={() => setConfirming(false)} />
        </View>
      ) : (
        <Button label="Retirer mon accord" variant="outline" onPress={() => setConfirming(true)} />
      )}
    </Card>
  );
}

function ConstraintItem({ item }: { item: ConstraintRow }) {
  const remove = useProfileMutation((s, id: string) => s.deleteConstraint(id));
  const extra = [
    item.allergen ? allergenLabels[item.allergen as keyof typeof allergenLabels] : null,
    item.body_area ? bodyAreaLabels[item.body_area as keyof typeof bodyAreaLabels] : null,
    item.severity ? severityLabels[item.severity as keyof typeof severityLabels] : null,
  ].filter(Boolean);
  return (
    <View className="flex-row items-start gap-s12 border-t border-line pt-s12">
      <View className="flex-1 gap-s4">
        <Text variant="caption">{categoryLabels[item.category]}</Text>
        <Text variant="heading">{item.label}</Text>
        {extra.length ? <Text variant="secondary">{extra.join(' · ')}</Text> : null}
        {item.details ? <Text variant="secondary">{item.details}</Text> : null}
      </View>
      <Button
        label="Supprimer"
        size={36}
        variant="outline"
        accessibilityLabel={`Supprimer ${item.label}`}
        loading={remove.isPending}
        onPress={() => remove.mutate(item.id)}
      />
    </View>
  );
}

const empty: ConstraintInput = {
  category: 'schedule',
  label: '',
  details: null,
  allergen: null,
  body_area: null,
  severity: null,
  starts_on: null,
  ends_on: null,
  is_active: true,
};

function ConstraintForm({ healthAllowed }: { healthAllowed: boolean }) {
  const [status, setStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const add = useProfileMutation((s, v: ConstraintInput) => s.saveConstraint(v));
  const { control, handleSubmit, setValue, reset } = useForm<ConstraintInput>({
    resolver: zodResolver(constraintInputSchema),
    defaultValues: empty,
  });
  const category = useWatch({ control, name: 'category' });

  const pickCategory = (c: ConstraintCategory) => {
    setValue('category', c);
    if (c !== 'allergy' && c !== 'intolerance') setValue('allergen', null);
    if (c !== 'injury') setValue('body_area', null);
  };

  const onSubmit = handleSubmit(async (v) => {
    setStatus('idle');
    try {
      await add.mutateAsync(v);
      reset(empty);
      setStatus('success');
    } catch {
      setStatus('error');
    }
  });

  return (
    <Section
      title="Ajouter une contrainte"
      hint={
        healthAllowed
          ? undefined
          : 'Les catégories de santé sont disponibles après ton accord, ci-dessus.'
      }
    >
      <View className="flex-row flex-wrap gap-s8">
        {CONSTRAINT_CATEGORIES.map((c) => (
          <ChoiceChip
            key={c}
            label={categoryLabels[c]}
            selected={category === c}
            disabled={isHealthConstraint(c) && !healthAllowed}
            onPress={() => pickCategory(c)}
          />
        ))}
      </View>

      <Controller
        control={control}
        name="label"
        render={({ field, fieldState }) => (
          <TextField
            label="Intitulé (ex. Tendinite genou droit, Pas de sport le mardi)"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={fieldState.error?.message}
          />
        )}
      />

      {category === 'allergy' || category === 'intolerance' ? (
        <Controller
          control={control}
          name="allergen"
          render={({ field }) => (
            <View className="gap-s8">
              <Text variant="caption">Allergène ou aliment concerné</Text>
              <ChipGroup
                options={ALLERGENS}
                labels={allergenLabels}
                selected={field.value ? [field.value] : []}
                onToggle={(a) => field.onChange(field.value === a ? null : a)}
              />
            </View>
          )}
        />
      ) : null}

      {category === 'injury' ? (
        <Controller
          control={control}
          name="body_area"
          render={({ field }) => (
            <View className="gap-s8">
              <Text variant="caption">Zone concernée</Text>
              <ChipGroup
                options={BODY_AREAS}
                labels={bodyAreaLabels}
                selected={field.value ? [field.value] : []}
                onToggle={(a) => field.onChange(field.value === a ? null : a)}
              />
            </View>
          )}
        />
      ) : null}

      {isHealthConstraint(category) ? (
        <Controller
          control={control}
          name="severity"
          render={({ field }) => (
            <View className="gap-s8">
              <Text variant="caption">Intensité</Text>
              <ChipGroup
                options={SEVERITIES}
                labels={severityLabels}
                selected={field.value ? [field.value] : []}
                onToggle={(a) => field.onChange(field.value === a ? null : a)}
              />
            </View>
          )}
        />
      ) : null}

      <Controller
        control={control}
        name="details"
        render={({ field, fieldState }) => (
          <TextField
            label="Précisions (facultatif)"
            multiline
            value={field.value ?? ''}
            onChangeText={(t) => field.onChange(t === '' ? null : t)}
            error={fieldState.error?.message}
          />
        )}
      />

      {isHealthConstraint(category) ? (
        <Text variant="caption">
          Tandem n’établit aucun diagnostic. En cas de douleur ou de doute, demande l’avis d’un
          professionnel de santé.
        </Text>
      ) : null}

      <SaveBar
        onSave={() => void onSubmit()}
        pending={add.isPending}
        status={status}
        label="Ajouter"
      />
    </Section>
  );
}
