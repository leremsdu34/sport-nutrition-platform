import { MEAL_SLOT_ORDER, MEAL_SLOTS, type MealSlot } from '@tandem/domain';
import { Button, Card, CardHeader, ChoiceChip, Text } from '@tandem/ui';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { TextField } from '@/components/TextField';
import { capturePhoto, type CapturedPhoto, type PhotoSource } from '@/features/meal-photo/capture';
import { photoErrorMessage, useAnalyzePhoto, usePhotoConsent } from '@/features/meal-photo/hooks';
import { PHOTO_AI_NOTICE, PHOTO_RETENTION_NOTICE } from '@/features/meal-photo/labels';
import { mealSlotLabels } from '@/features/nutrition/labels';
import type { AddParams } from '@/features/nutrition/params';
import { ErrorText, SportScreen } from '@/features/sport/components';
import { useSportContext } from '@/features/sport/hooks';

/** Prise la plus probable selon l'heure (modifiable en un geste). */
function slotForNow(d = new Date()): MealSlot {
  const h = d.getHours();
  if (h < 10) return 'breakfast';
  if (h < 15) return 'lunch';
  if (h < 18) return 'snack';
  return 'dinner';
}

/**
 * Photo de repas (Phase 9) : prise ou choix de la photo, analyse, puis écran de correction.
 * Rien n'entre au journal avant ta validation.
 */
export default function MealPhotoScreen() {
  const params = useLocalSearchParams<AddParams & { screenshot?: string }>();
  const screenshotFirst = params.screenshot === '1';
  const router = useRouter();
  const ctx = useSportContext();
  const consent = usePhotoConsent();
  const analyze = useAnalyzePhoto();
  const date = params.date ?? ctx.today;
  const [slot, setSlot] = useState<MealSlot>(
    (MEAL_SLOTS as readonly string[]).includes(params.slot ?? '') ? (params.slot as MealSlot) : slotForNow(),
  );
  const [label, setLabel] = useState(params.label ?? '');
  const [photo, setPhoto] = useState<CapturedPhoto | null>(null);
  const [error, setError] = useState<string | null>(null);

  const take = async (source: PhotoSource, screenshot = false) => {
    setError(null);
    if (slot === 'custom' && !label.trim()) {
      setError('Donne un nom à cette prise (ex. « Collation 16 h »).');
      return;
    }
    const res = await capturePhoto(source, screenshot);
    if (res.status === 'cancelled') return;
    if (res.status === 'denied') {
      setError('L’accès à l’appareil photo est refusé. Autorise-le dans les réglages, ou choisis une photo.');
      return;
    }
    if (res.status === 'error') {
      setError('La photo n’a pas pu être lue. Réessaie avec une autre photo.');
      return;
    }
    setPhoto(res.photo);
    analyze.mutate(
      {
        image_base64: res.photo.base64,
        mime: res.photo.mime,
        local_date: date,
        meal_slot: slot,
        meal_label: slot === 'custom' ? label.trim() : null,
        ...(screenshot ? { mode: 'screenshot' as const } : {}),
      },
      {
        onSuccess: (row) => router.replace({ pathname: '/nutrition/photo/[id]', params: { id: row.id } }),
        onError: (e) => setError(photoErrorMessage(e)),
      },
    );
  };

  return (
    <SportScreen
      title={screenshotFirst ? 'Capture d’écran' : 'Photo du repas'}
      intro={
        screenshotFirst
          ? 'Choisis une capture d’écran d’une autre appli (journal, livraison, recette) : je lis les aliments, les quantités et les valeurs affichées, tu vérifies, puis tu valides.'
          : 'Prends ton assiette en photo : j’estime les aliments et les quantités, tu corriges en deux gestes, puis tu valides.'
      }
    >
      {consent.isPending ? (
        <ActivityIndicator accessibilityLabel="Chargement" />
      ) : !consent.granted ? (
        <Card className="gap-s12">
          <CardHeader title="Activer l’analyse des photos" />
          <Text variant="body">{PHOTO_AI_NOTICE}</Text>
          <Text variant="caption">{PHOTO_RETENTION_NOTICE}</Text>
          <Button
            label="Activer l’analyse des photos"
            variant="nutrition"
            loading={consent.granting}
            onPress={consent.grant}
          />
        </Card>
      ) : analyze.isPending ? (
        <Card className="items-center gap-s12">
          {photo ? (
            <Image
              source={{ uri: photo.uri }}
              style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: 12 }}
              contentFit="cover"
              accessibilityLabel="Ta photo"
            />
          ) : null}
          <ActivityIndicator accessibilityLabel="Analyse en cours" />
          <Text variant="secondary">J’analyse ton repas… (10 à 20 secondes)</Text>
        </Card>
      ) : (
        <>
          <Card className="gap-s12">
            <Text variant="caption">Repas</Text>
            <View className="flex-row flex-wrap gap-s8">
              {MEAL_SLOT_ORDER.map((m) => (
                <ChoiceChip key={m} label={mealSlotLabels[m]} selected={slot === m} onPress={() => setSlot(m)} />
              ))}
            </View>
            {slot === 'custom' ? (
              <TextField label="Nom de la prise" value={label} onChangeText={setLabel} maxLength={40} placeholder="Collation 16 h" />
            ) : null}
            {screenshotFirst ? (
              <Button label="Choisir la capture d’écran" variant="nutrition" onPress={() => void take('library', true)} />
            ) : (
              <>
                <Button label="Prendre une photo" variant="nutrition" onPress={() => void take('camera')} />
                <Button label="Choisir une photo" variant="outline" onPress={() => void take('library')} />
                <Button
                  label="Capture d’écran d’une autre appli"
                  variant="outline"
                  onPress={() => void take('library', true)}
                />
              </>
            )}
            <ErrorText message={error} />
          </Card>
          <Text variant="caption">
            Astuce : photographie l’assiette entière, de haut, avec les couverts à côté pour aider à estimer les
            quantités. {PHOTO_RETENTION_NOTICE}
          </Text>
        </>
      )}
      <Button label="Mes photos de repas" variant="secondary" size={36} onPress={() => router.push('/nutrition/photos')} />
    </SportScreen>
  );
}
