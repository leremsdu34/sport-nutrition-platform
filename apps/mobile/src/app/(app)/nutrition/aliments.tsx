import { Button, EmptyState } from '@tandem/ui';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { FoodRow, FoodSourceBadge, macroLine } from '@/features/nutrition/components';
import { nutritionErrorMessage, useNutritionMutation, useOwnFoods } from '@/features/nutrition/hooks';
import { ErrorText, QueryState, SportScreen } from '@/features/sport/components';

/** Mes aliments : créés à la main ou issus d'un code-barres. */
export default function OwnFoodsScreen() {
  const router = useRouter();
  const own = useOwnFoods();
  const [error, setError] = useState<string | null>(null);
  const remove = useNutritionMutation((s, id: string) => s.deleteFood(id));
  return (
    <SportScreen title="Mes aliments" intro="Tes aliments et produits scannés. Le référentiel CIQUAL n’est pas modifiable.">
      <Button label="Créer un aliment" variant="nutrition" onPress={() => router.push('/nutrition/aliment')} />
      <ErrorText message={error} />
      <QueryState query={own} label="tes aliments">
        {(foods) =>
          foods.length ? (
            <View className="gap-s8">
              {foods.map((f) => (
                <FoodRow
                  key={f.id}
                  title={f.name}
                  detail={[f.brand, f.barcode, `pour 100 ${f.basis}`, macroLine(f)].filter(Boolean).join(' · ')}
                  badge={<FoodSourceBadge source={f.source_code} />}
                  onPress={() => router.push({ pathname: '/nutrition/aliment', params: { id: f.id } })}
                  right={
                    <Button
                      label="Supprimer"
                      variant="outline"
                      size={36}
                      accessibilityLabel={`Supprimer ${f.name}`}
                      onPress={() => {
                        setError(null);
                        remove.mutate(f.id, { onError: (e) => setError(nutritionErrorMessage(e)) });
                      }}
                    />
                  }
                />
              ))}
            </View>
          ) : (
            <EmptyState title="Aucun aliment personnel" body="Crée un aliment ou scanne un produit depuis le journal." />
          )
        }
      </QueryState>
    </SportScreen>
  );
}
