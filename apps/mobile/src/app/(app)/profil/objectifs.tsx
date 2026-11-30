import type { ProfileBundle } from '@tandem/api-client';
import { detectGoalConflicts } from '@tandem/coach-coordination';
import { GOAL_TYPES, MAX_GOALS, type GoalType } from '@tandem/domain';
import { Button, Card, ChoiceChip, Text } from '@tandem/ui';
import { goalsInputSchema } from '@tandem/validation';
import { useState } from 'react';
import { View } from 'react-native';

import { ProfileLoader, SaveBar, Section, firstIssue } from '@/features/profile/components';
import { useProfileMutation } from '@/features/profile/hooks';
import { goalLabels } from '@/features/profile/labels';

export default function GoalsScreen() {
  return (
    <ProfileLoader
      title="Objectifs"
      intro="Choisis un ou plusieurs objectifs, puis classe-les : le premier guide les arbitrages des coachs."
    >
      {(b) => <GoalsEditor bundle={b} />}
    </ProfileLoader>
  );
}

function move<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  const [item] = next.splice(from, 1);
  if (item !== undefined) next.splice(to, 0, item);
  return next;
}

function GoalsEditor({ bundle: b }: { bundle: ProfileBundle }) {
  const [goals, setGoals] = useState<GoalType[]>(b.goals.map((g) => g.goal_type));
  const [status, setStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);
  const save = useProfileMutation((s, g: GoalType[]) => s.setGoals(g));
  const conflicts = detectGoalConflicts(goals);

  const toggle = (g: GoalType) => {
    setStatus('idle');
    setGoals((l) => (l.includes(g) ? l.filter((x) => x !== g) : [...l, g]));
  };

  const submit = async () => {
    const parsed = goalsInputSchema.safeParse(goals);
    if (!parsed.success) return setError(firstIssue(parsed.error));
    setError(null);
    try {
      await save.mutateAsync(parsed.data);
      setStatus('success');
    } catch {
      setStatus('error');
    }
  };

  return (
    <>
      <Section title="Tes objectifs" hint={`Jusqu’à ${MAX_GOALS}. Le chiffre indique la priorité.`}>
        <View className="flex-row flex-wrap gap-s8">
          {GOAL_TYPES.map((g) => {
            const rank = goals.indexOf(g);
            return (
              <ChoiceChip
                key={g}
                label={goalLabels[g]}
                selected={rank >= 0}
                {...(rank >= 0 ? { badge: String(rank + 1) } : {})}
                onPress={() => toggle(g)}
              />
            );
          })}
        </View>
      </Section>

      {goals.length > 1 ? (
        <Section title="Ordre de priorité">
          {goals.map((g, i) => (
            <View key={g} className="flex-row items-center gap-s8">
              <Text variant="heading" className="w-[24px]">
                {i + 1}
              </Text>
              <Text variant="body" className="flex-1">
                {goalLabels[g]}
              </Text>
              <Button
                label="Monter"
                size={36}
                variant="secondary"
                disabled={i === 0}
                accessibilityLabel={`Monter ${goalLabels[g]}`}
                onPress={() => setGoals((l) => move(l, i, i - 1))}
              />
              <Button
                label="Descendre"
                size={36}
                variant="secondary"
                disabled={i === goals.length - 1}
                accessibilityLabel={`Descendre ${goalLabels[g]}`}
                onPress={() => setGoals((l) => move(l, i, i + 1))}
              />
            </View>
          ))}
        </Section>
      ) : null}

      {conflicts.map((c) => (
        <Card key={c.code} className="gap-s8 border border-warn">
          <Text variant="heading">À vérifier</Text>
          <Text variant="secondary">{c.message}</Text>
          {c.suggestion ? (
            <Button
              label={`Remplacer par « ${goalLabels[c.suggestion]} »`}
              variant="secondary"
              onPress={() => {
                const suggestion = c.suggestion as GoalType;
                setGoals((l) => {
                  const at = Math.min(...c.goals.map((g) => l.indexOf(g)).filter((i) => i >= 0));
                  const rest = l.filter((g) => !c.goals.includes(g) && g !== suggestion);
                  rest.splice(Math.min(at, rest.length), 0, suggestion);
                  return rest;
                });
              }}
            />
          ) : null}
          <Text variant="caption">Tu restes libre de garder ton choix.</Text>
        </Card>
      ))}

      <SaveBar
        onSave={() => void submit()}
        pending={save.isPending}
        status={status}
        error={error}
      />
    </>
  );
}
