import {
  GOAL_METRICS_BY_SPORT,
  PROGRESS_SPORTS,
  SPORT_LEVELS,
  type ActivityGoalMetric,
  type ProgressSport,
} from '@tandem/domain';
import { Button, ChoiceChip, Icon, Text, semantic } from '@tandem/ui';
import { goalProgress } from '@tandem/training-engine';
import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { TextField } from '@/components/TextField';
import { useThemeScheme } from '@/features/profile/use-theme-scheme';
import {
  useActivityGoals,
  useActivityLevels,
  useProgressionMutation,
} from '@/features/progression/hooks';
import {
  goalInputText,
  goalInputUnit,
  goalMetricLabels,
  goalTitle,
  goalValueText,
  parseGoalInput,
} from '@/features/progression/labels';
import { ErrorText, SectionCard, SportScreen } from '@/features/sport/components';
import { useActivities, useExercises, useSets, useSportContext } from '@/features/sport/hooks';
import { levelLabels } from '@/features/sport/labels';

const TITLES: Record<ProgressSport, string> = {
  running: '🏃 Course à pied',
  strength_training: '🏋️ Musculation',
};

/**
 * Réglages d'une activité (roue crantée de sa carte dans Progression, 12/12/2026) : niveau
 * déclaré et objectifs de progression modifiables.
 */
export default function ActivitySettingsScreen() {
  const params = useLocalSearchParams<{ sport?: string }>();
  const sport: ProgressSport = PROGRESS_SPORTS.includes(params.sport as ProgressSport)
    ? (params.sport as ProgressSport)
    : 'running';
  const ctx = useSportContext();
  const scheme = useThemeScheme();
  const levels = useActivityLevels();
  const goals = useActivityGoals();
  const acts = useActivities({});
  const sets = useSets();
  const exercises = useExercises();
  const level = levels.data?.find((l) => l.sport === sport)?.level ?? null;
  const setLevel = useProgressionMutation((s, l: (typeof SPORT_LEVELS)[number]) =>
    s.setLevel({ sport, level: l }),
  );
  const remove = useProgressionMutation((s, id: string) => s.deleteGoal(id));
  const save = useProgressionMutation(
    (s, g: { metric: ActivityGoalMetric; exercise_id: string | null; target_value: number }) =>
      s.saveGoal({ sport, ...g }),
  );

  const metrics = GOAL_METRICS_BY_SPORT[sport];
  const [metric, setMetric] = useState<ActivityGoalMetric>(metrics[0] as ActivityGoalMetric);
  const [exerciseId, setExerciseId] = useState<string | null>(null);
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);

  const mine = (goals.data ?? []).filter((g) => g.sport === sport);
  const names = useMemo(
    () => new Map((exercises.data ?? []).map((e) => [e.id, e.name])),
    [exercises.data],
  );
  // Exercices déjà pratiqués, les plus fréquents d'abord : choix de l'objectif de charge.
  const practiced = useMemo(() => {
    const count = new Map<string, number>();
    for (const s of sets.data ?? []) count.set(s.exercise_id, (count.get(s.exercise_id) ?? 0) + 1);
    return [...count.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map(([id]) => ({ id, name: names.get(id) ?? 'Exercice' }));
  }, [sets.data, names]);

  const submit = () => {
    setError(null);
    const v = parseGoalInput(metric, value, ctx.units);
    if (v == null) return setError(`Valeur attendue : ${goalInputUnit(metric, ctx.units)}.`);
    if (metric === 'exercise_1rm' && !exerciseId) return setError('Choisis un exercice.');
    save.mutate(
      { metric, exercise_id: metric === 'exercise_1rm' ? exerciseId : null, target_value: v },
      {
        onSuccess: () => setValue(''),
        onError: () => setError('Enregistrement impossible. Réessaie.'),
      },
    );
  };

  return (
    <SportScreen title={TITLES[sport]}>
      <SectionCard title="Mon niveau" hint="Sert de repère pour juger ta progression.">
        <View className="flex-row flex-wrap gap-s8">
          {SPORT_LEVELS.map((l) => (
            <ChoiceChip
              key={l}
              label={levelLabels[l]}
              selected={level === l}
              disabled={setLevel.isPending}
              onPress={() => setLevel.mutate(l)}
            />
          ))}
        </View>
      </SectionCard>

      <SectionCard title="Mes objectifs">
        {mine.length === 0 ? (
          <Text variant="caption">Aucun objectif pour l’instant.</Text>
        ) : (
          mine.map((g) => {
            const p = goalProgress(g, acts.data ?? [], sets.data ?? [], ctx.today);
            return (
              <View key={g.id} className="flex-row items-center gap-s8">
                <Pressable
                  className="flex-1 gap-[2px] active:opacity-70"
                  accessibilityRole="button"
                  accessibilityHint="Reprendre cet objectif pour le modifier"
                  onPress={() => {
                    setMetric(g.metric);
                    setExerciseId(g.exercise_id);
                    setValue(goalInputText(g.metric, g.target_value, ctx.units));
                  }}
                >
                  <Text className="font-semibold text-[15px]">
                    🎯{' '}
                    {goalTitle(g, ctx.units, g.exercise_id ? names.get(g.exercise_id) : undefined)}
                  </Text>
                  <Text variant="caption">
                    {p.current == null
                      ? 'Pas encore de donnée'
                      : `Actuel : ${goalValueText(g.metric, p.current, ctx.units)}${p.reached ? ' · atteint ✅' : ''}`}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Supprimer cet objectif"
                  onPress={() => remove.mutate(g.id)}
                  className="h-touch w-touch items-center justify-center active:opacity-60"
                >
                  <Icon name="trash" size={20} color={semantic['ink-2'][scheme]} />
                </Pressable>
              </View>
            );
          })
        )}
      </SectionCard>

      <SectionCard
        title="Ajouter ou modifier un objectif"
        hint="Un objectif par mesure : en saisir un nouveau remplace l’ancien."
      >
        <View className="flex-row flex-wrap gap-s8">
          {metrics.map((m) => (
            <ChoiceChip
              key={m}
              label={goalMetricLabels[m]}
              selected={metric === m}
              onPress={() => setMetric(m)}
            />
          ))}
        </View>
        {metric === 'exercise_1rm' ? (
          practiced.length ? (
            <View className="flex-row flex-wrap gap-s8">
              {practiced.map((e) => (
                <ChoiceChip
                  key={e.id}
                  label={e.name}
                  selected={exerciseId === e.id}
                  onPress={() => setExerciseId(e.id)}
                />
              ))}
            </View>
          ) : (
            <Text variant="caption">
              Enregistre d’abord une séance avec cet exercice pour lui fixer un objectif.
            </Text>
          )
        ) : null}
        <TextField
          label={`Valeur visée (${goalInputUnit(metric, ctx.units)})`}
          value={value}
          onChangeText={setValue}
          keyboardType={metric.startsWith('race_') ? 'numbers-and-punctuation' : 'decimal-pad'}
          placeholder={metric.startsWith('race_') ? '48:00' : ''}
        />
        <ErrorText message={error} />
        <Button label="Enregistrer l’objectif" onPress={submit} disabled={save.isPending} />
      </SectionCard>
    </SportScreen>
  );
}
