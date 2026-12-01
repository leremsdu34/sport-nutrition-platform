import type { MealPhotoAnalysisRow } from '@tandem/api-client';
import { photoRetained } from '@tandem/domain';
import { parseMealPhotoItems } from '@tandem/validation';
import { Button, Chip, EmptyState, Text } from '@tandem/ui';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { Pressable, View } from 'react-native';

import { useAnalyses, usePhotoUrl } from '@/features/meal-photo/hooks';
import { photoStatusLabels } from '@/features/meal-photo/labels';
import { mealSlotLabels } from '@/features/nutrition/labels';
import { QueryState, SportScreen } from '@/features/sport/components';
import { isoToFr } from '@/features/sport/labels';

/** Historique des photos de repas : à valider, ajoutées au journal, écartées. */
export default function MealPhotosScreen() {
  const router = useRouter();
  const analyses = useAnalyses();
  return (
    <SportScreen title="Mes photos de repas" intro="Les photos analysées, de la plus récente à la plus ancienne.">
      <Button label="Nouvelle photo" variant="nutrition" onPress={() => router.push('/nutrition/photo')} />
      <QueryState query={analyses} label="tes photos">
        {(rows) =>
          rows.length ? (
            <View className="gap-s8">
              {rows.map((r) => (
                <PhotoRow key={r.id} row={r} onPress={() => router.push({ pathname: '/nutrition/photo/[id]', params: { id: r.id } })} />
              ))}
            </View>
          ) : (
            <EmptyState title="Aucune photo" body="Prends ton repas en photo : il apparaîtra ici." />
          )
        }
      </QueryState>
    </SportScreen>
  );
}

function PhotoRow({ row: r, onPress }: { row: MealPhotoAnalysisRow; onPress: () => void }) {
  const retained = !!r.photo_path && photoRetained(r.created_at, r.keep_photo);
  const url = usePhotoUrl(retained ? r.photo_path : null);
  const items = parseMealPhotoItems(r.items);
  const names = items.map((i) => i.label).slice(0, 4).join(', ');
  const title = `${mealSlotLabels[r.meal_slot]}${r.meal_label ? ` · ${r.meal_label}` : ''} · ${isoToFr(r.local_date)}`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${photoStatusLabels[r.status]}`}
      onPress={onPress}
      className="min-h-touch flex-row items-center gap-s12 rounded-control bg-surface-2 px-s12 py-s8 active:opacity-80"
    >
      {url.data ? (
        <Image source={{ uri: url.data }} style={{ width: 56, height: 56, borderRadius: 8 }} contentFit="cover" accessibilityIgnoresInvertColors />
      ) : (
        <View className="h-[56px] w-[56px] items-center justify-center rounded-badge bg-surface">
          <Text variant="caption">—</Text>
        </View>
      )}
      <View className="flex-1 gap-s4">
        <Text variant="body" numberOfLines={2}>
          {title}
        </Text>
        <Text variant="caption" numberOfLines={2}>
          {r.status === 'validated'
            ? `${r.entry_count} aliment${r.entry_count > 1 ? 's' : ''} noté${r.entry_count > 1 ? 's' : ''}`
            : names || r.description || 'Aucun aliment reconnu'}
        </Text>
      </View>
      <Chip label={photoStatusLabels[r.status]} variant={r.status === 'pending' ? 'accent' : r.status === 'validated' ? 'nutrition' : 'neutral'} />
    </Pressable>
  );
}
