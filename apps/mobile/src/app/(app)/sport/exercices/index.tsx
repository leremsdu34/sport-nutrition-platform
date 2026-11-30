import { MUSCLE_GROUPS, type MuscleGroup } from '@tandem/domain';
import { Button, ChoiceChip, EmptyState, Text } from '@tandem/ui';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { TextField } from '@/components/TextField';
import { QueryState, SportScreen } from '@/features/sport/components';
import { useExercises } from '@/features/sport/hooks';
import { exerciseEquipmentLabels, levelLabels, muscleLabels } from '@/features/sport/labels';

const norm = (s: string) => s.toLocaleLowerCase('fr-FR').normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Bibliothèque d'exercices (cahier § 5.2) : référentiel Tandem et exercices personnels. */
export default function ExerciseLibraryScreen() {
  const router = useRouter();
  const exercises = useExercises();
  const [q, setQ] = useState('');
  const [group, setGroup] = useState<MuscleGroup | null>(null);
  const [mine, setMine] = useState(false);

  return (
    <SportScreen
      title="Exercices"
      intro="Consignes d’exécution, matériel, niveau et ta progression sur chaque exercice."
    >
      <TextField label="Rechercher" value={q} onChangeText={setQ} />
      <View className="flex-row flex-wrap gap-s8">
        <ChoiceChip label="Mes exercices" selected={mine} onPress={() => setMine(!mine)} />
        {MUSCLE_GROUPS.map((g) => (
          <ChoiceChip
            key={g}
            label={muscleLabels[g]}
            selected={group === g}
            onPress={() => setGroup(group === g ? null : g)}
          />
        ))}
      </View>
      <Button
        label="Créer un exercice"
        variant="secondary"
        onPress={() => router.push('/sport/exercices/nouveau')}
      />
      <QueryState query={exercises} label="la bibliothèque">
        {(list) => {
          const shown = list
            .filter((e) => (mine ? e.user_id != null : true))
            .filter((e) =>
              group ? e.muscle_group === group || e.secondary_muscles.includes(group) : true,
            )
            .filter((e) => norm(e.name).includes(norm(q)));
          return shown.length === 0 ? (
            <EmptyState
              title="Aucun exercice"
              body="Modifie ta recherche ou crée ton propre exercice."
            />
          ) : (
            <View className="gap-s8 md:flex-row md:flex-wrap">
              {shown.map((e) => (
                <Pressable
                  key={e.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${e.name}, ${muscleLabels[e.muscle_group as MuscleGroup]}`}
                  onPress={() =>
                    router.push({ pathname: '/sport/exercices/[id]', params: { id: e.id } })
                  }
                  className="min-h-touch gap-s4 rounded-card bg-surface p-s16 active:opacity-80 md:w-[48%]"
                >
                  <Text variant="heading">{e.name}</Text>
                  <Text variant="caption">
                    {muscleLabels[e.muscle_group as MuscleGroup]} · {levelLabels[e.level]}
                    {e.required_equipment.length
                      ? ` · ${e.required_equipment.map((x) => exerciseEquipmentLabels[x as keyof typeof exerciseEquipmentLabels]).join(', ')}`
                      : ''}
                    {e.user_id ? ' · perso' : ''}
                  </Text>
                </Pressable>
              ))}
            </View>
          );
        }}
      </QueryState>
    </SportScreen>
  );
}
