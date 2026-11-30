import type { ExerciseRow } from '@tandem/api-client';
import { strengthRecords, runningRecords, type StrengthRecord } from '@tandem/training-engine';
import { EmptyState, ProvenanceBadge, Text } from '@tandem/ui';
import { useRouter } from 'expo-router';
import { Pressable, View } from 'react-native';

import { QueryState, SectionCard, SportScreen } from '@/features/sport/components';
import {
  distanceText,
  elevationText,
  formatDuration,
  loadText,
  paceText,
} from '@/features/sport/format';
import { useActivities, useExercises, useSets, useSportContext } from '@/features/sport/hooks';
import { recordLabels, shortDate } from '@/features/sport/labels';

/** Records personnels (cahier § 5.1 et 5.2), calculés à partir de l'historique. */
export default function RecordsScreen() {
  const ctx = useSportContext();
  const activities = useActivities();
  const sets = useSets();
  const exercises = useExercises();

  return (
    <SportScreen
      title="Records"
      intro="Calculés à partir de tes séances saisies. Une distance de référence compte si ta sortie la dépasse de 3 % au plus."
    >
      <QueryState query={activities} label="tes activités">
        {(acts) => {
          const run = runningRecords(acts);
          const dates = new Map(acts.map((a) => [a.id, a.local_date]));
          return (
            <>
              <SectionCard title="Running">
                {run.distances.length === 0 && !run.longest ? (
                  <EmptyState
                    title="Pas encore de record"
                    body="Enregistre une sortie avec sa distance."
                  />
                ) : null}
                {run.distances.map((r) => (
                  <RecordRow
                    key={r.key}
                    id={r.activityId}
                    title={recordLabels[r.key]}
                    value={formatDuration(r.durationS)}
                    detail={`${distanceText(r.distanceM, ctx.units)} · ${paceText(r.distanceM, r.durationS, ctx.units) ?? ''} · ${shortDate(r.date)}`}
                  />
                ))}
                {run.longest ? (
                  <RecordRow
                    id={run.longest.activityId}
                    title="Plus longue sortie"
                    value={distanceText(run.longest.distanceM, ctx.units)}
                    detail={shortDate(run.longest.date)}
                  />
                ) : null}
                {run.mostElevation ? (
                  <RecordRow
                    id={run.mostElevation.activityId}
                    title="Plus gros dénivelé"
                    value={elevationText(run.mostElevation.elevationM, ctx.units)}
                    detail={shortDate(run.mostElevation.date)}
                  />
                ) : null}
                <ProvenanceBadge kind="computed" source="training.personal_records 1.0.0" />
              </SectionCard>
              <QueryState query={sets} label="tes séries">
                {(s) => (
                  <QueryState query={exercises} label="les exercices">
                    {(ex) => (
                      <StrengthSection
                        records={strengthRecords(s, dates)}
                        exercises={ex}
                        units={ctx.units}
                      />
                    )}
                  </QueryState>
                )}
              </QueryState>
            </>
          );
        }}
      </QueryState>
    </SportScreen>
  );
}

function RecordRow({
  id,
  title,
  value,
  detail,
}: {
  id: string;
  title: string;
  value: string;
  detail: string;
}) {
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title} : ${value}, ${detail}`}
      onPress={() => router.push({ pathname: '/sport/activite/[id]', params: { id } })}
      className="min-h-touch flex-row items-center gap-s12 rounded-control bg-surface-2 p-s12 active:opacity-80"
    >
      <View className="flex-1 gap-s4">
        <Text variant="heading">{title}</Text>
        <Text variant="caption">{detail}</Text>
      </View>
      <Text variant="heading">{value}</Text>
    </Pressable>
  );
}

function StrengthSection({
  records,
  exercises,
  units,
}: {
  records: StrengthRecord[];
  exercises: ExerciseRow[];
  units: 'metric' | 'imperial';
}) {
  const router = useRouter();
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const list = records
    .filter((r) => byId.has(r.exerciseId))
    .sort((a, b) =>
      (byId.get(a.exerciseId)?.name ?? '').localeCompare(byId.get(b.exerciseId)?.name ?? '', 'fr'),
    );
  return (
    <SectionCard
      title="Musculation et renforcement"
      hint="Séries d’échauffement exclues. Le 1RM est une estimation (Epley), pas une mesure."
    >
      {list.length === 0 ? (
        <EmptyState title="Pas encore de record" body="Enregistre une séance avec ses séries." />
      ) : null}
      {list.map((r) => {
        const e = byId.get(r.exerciseId) as ExerciseRow;
        const parts = [
          r.maxLoad ? `charge max ${loadText(r.maxLoad.loadKg, units)} × ${r.maxLoad.reps}` : null,
          r.bestEstimated1Rm ? `1RM estimé ${loadText(r.bestEstimated1Rm.valueKg, units)}` : null,
          !r.maxLoad && r.maxReps ? `${r.maxReps.reps} rép. max` : null,
          r.maxDuration ? `${r.maxDuration.durationS} s tenues` : null,
        ].filter(Boolean);
        return (
          <Pressable
            key={r.exerciseId}
            accessibilityRole="button"
            accessibilityLabel={`${e.name} : ${parts.join(', ')}`}
            onPress={() => router.push({ pathname: '/sport/exercices/[id]', params: { id: e.id } })}
            className="min-h-touch gap-s4 rounded-control bg-surface-2 p-s12 active:opacity-80"
          >
            <Text variant="heading">{e.name}</Text>
            <Text variant="caption">{parts.join(' · ')}</Text>
          </Pressable>
        );
      })}
      <ProvenanceBadge kind="computed" source="training.personal_records 1.0.0" />
    </SectionCard>
  );
}
