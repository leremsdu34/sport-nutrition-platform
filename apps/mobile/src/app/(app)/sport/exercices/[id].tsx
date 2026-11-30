import type { ExerciseRow } from '@tandem/api-client';
import { TRAINING_UNIT_LABELS, weightToDisplay, type MuscleGroup } from '@tandem/domain';
import { exerciseProgress, strengthRecords } from '@tandem/training-engine';
import { Button, Card, Chip, EmptyState, ProvenanceBadge, Text } from '@tandem/ui';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import {
  BarChart,
  ErrorText,
  QueryState,
  SectionCard,
  SportScreen,
  Stat,
} from '@/features/sport/components';
import { fr, loadText } from '@/features/sport/format';
import {
  useActivities,
  useExercises,
  useSets,
  useSportContext,
  useSportMutation,
} from '@/features/sport/hooks';
import {
  exerciseEquipmentLabels,
  levelLabels,
  muscleLabels,
  shortDate,
} from '@/features/sport/labels';

/** Fiche d'exercice : consignes et historique de progression (cahier § 5.2). */
export default function ExerciseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const exercises = useExercises();
  return (
    <SportScreen title="Exercice">
      <QueryState query={exercises} label="l’exercice">
        {(list) => {
          const e = list.find((x) => x.id === id);
          return e ? <ExerciseDetail exercise={e} /> : <EmptyState title="Exercice introuvable" />;
        }}
      </QueryState>
    </SportScreen>
  );
}

function ExerciseDetail({ exercise: e }: { exercise: ExerciseRow }) {
  const ctx = useSportContext();
  const router = useRouter();
  const sets = useSets(e.id);
  const activities = useActivities({ sport: 'strength_training' });
  const [confirm, setConfirm] = useState(false);
  const remove = useSportMutation((s, i: string) => s.deleteExercise(i));
  const unit = TRAINING_UNIT_LABELS[ctx.units].load;

  return (
    <>
      <Card variant="featured" className="gap-s8">
        <Text variant="heading">{e.name}</Text>
        <View className="flex-row flex-wrap gap-s8">
          <Chip label={muscleLabels[e.muscle_group as MuscleGroup]} variant="sport" />
          {e.secondary_muscles.map((m) => (
            <Chip key={m} label={muscleLabels[m as MuscleGroup]} />
          ))}
          <Chip label={levelLabels[e.level]} />
          {e.user_id ? <Chip label="Exercice perso" variant="accent" /> : null}
        </View>
        {e.required_equipment.length ? (
          <Text variant="caption">
            Matériel :{' '}
            {e.required_equipment
              .map((x) => exerciseEquipmentLabels[x as keyof typeof exerciseEquipmentLabels])
              .join(', ')}
          </Text>
        ) : null}
        {e.description ? <Text variant="secondary">{e.description}</Text> : null}
      </Card>

      {e.instructions ? (
        <SectionCard title="Consignes d’exécution">
          <Text variant="body">{e.instructions}</Text>
          {e.default_sets ? (
            <Text variant="caption">
              Repère : {e.default_sets} séries
              {e.default_reps ? ` de ${e.default_reps} répétitions` : ''}
              {e.default_rest_s ? `, ${e.default_rest_s} s de repos` : ''}. À adapter à ton niveau.
            </Text>
          ) : null}
        </SectionCard>
      ) : null}

      <QueryState query={sets} label="ta progression">
        {(s) => (
          <QueryState query={activities} label="tes séances">
            {(acts) => {
              const dates = new Map(acts.map((a) => [a.id, a.local_date]));
              const points = exerciseProgress(e.id, s, dates);
              const rec = strengthRecords(s, dates).find((r) => r.exerciseId === e.id);
              const timed = e.measure === 'time';
              if (points.length === 0)
                return (
                  <SectionCard title="Progression">
                    <EmptyState
                      title="Pas encore de séance"
                      body="Ajoute cet exercice à une séance de musculation pour suivre ta progression."
                    />
                  </SectionCard>
                );
              const recent = points.slice(-10);
              return (
                <SectionCard
                  title="Progression"
                  hint={`${points.length} séance(s), séries d’échauffement exclues.`}
                >
                  <View className="flex-row flex-wrap gap-s8">
                    {rec?.maxLoad ? (
                      <Stat
                        label="Charge max"
                        value={`${loadText(rec.maxLoad.loadKg, ctx.units)} × ${rec.maxLoad.reps}`}
                        provenance="computed"
                      />
                    ) : null}
                    {rec?.bestEstimated1Rm ? (
                      <Stat
                        label="1RM estimé"
                        value={loadText(rec.bestEstimated1Rm.valueKg, ctx.units)}
                        provenance="estimated"
                        source="Epley"
                      />
                    ) : null}
                    {rec?.maxReps && !rec.maxLoad ? (
                      <Stat
                        label="Répétitions max"
                        value={String(rec.maxReps.reps)}
                        provenance="computed"
                      />
                    ) : null}
                    {rec?.maxDuration ? (
                      <Stat
                        label="Temps max"
                        value={`${rec.maxDuration.durationS} s`}
                        provenance="computed"
                      />
                    ) : null}
                  </View>
                  <Text variant="caption">
                    {timed
                      ? 'Meilleur temps par séance (s)'
                      : recent.some((p) => p.bestLoadKg)
                        ? `Charge maximale par séance (${unit})`
                        : 'Répétitions totales par séance'}
                  </Text>
                  <BarChart
                    label="Progression par séance"
                    data={recent.map((p) => ({
                      key: p.activity_id,
                      label: shortDate(p.date).split(' ')[0] as string,
                      value: timed
                        ? (p.bestDurationS ?? 0)
                        : recent.some((x) => x.bestLoadKg)
                          ? weightToDisplay(p.bestLoadKg ?? 0, ctx.units)
                          : p.totalReps,
                    }))}
                    format={(v) => fr(v, 1)}
                  />
                  {recent
                    .slice()
                    .reverse()
                    .map((p) => (
                      <Text key={p.activity_id} variant="caption">
                        {shortDate(p.date)} : {p.sets} série(s)
                        {p.bestLoadKg != null ? `, max ${loadText(p.bestLoadKg, ctx.units)}` : ''}
                        {p.volumeKg > 0 ? `, volume ${loadText(p.volumeKg, ctx.units)}` : ''}
                        {p.totalReps ? `, ${p.totalReps} rép.` : ''}
                      </Text>
                    ))}
                  <ProvenanceBadge kind="computed" source="tes séries" />
                </SectionCard>
              );
            }}
          </QueryState>
        )}
      </QueryState>

      {e.user_id ? (
        <View className="gap-s8 md:flex-row">
          <Button
            className="flex-1"
            label="Modifier"
            variant="secondary"
            onPress={() =>
              router.push({ pathname: '/sport/exercices/nouveau', params: { id: e.id } })
            }
          />
          {confirm ? (
            <Button
              className="flex-1"
              label="Confirmer la suppression"
              variant="destructive"
              loading={remove.isPending}
              onPress={() => remove.mutate(e.id, { onSuccess: () => router.back() })}
            />
          ) : (
            <Button
              className="flex-1"
              label="Supprimer"
              variant="outline"
              onPress={() => setConfirm(true)}
            />
          )}
        </View>
      ) : null}
      <ErrorText
        message={
          remove.isError
            ? 'Suppression impossible : cet exercice figure dans ton historique.'
            : null
        }
      />
    </>
  );
}
