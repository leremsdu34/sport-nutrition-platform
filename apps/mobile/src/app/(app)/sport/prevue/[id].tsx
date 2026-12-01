import type { ExerciseRow, PlannedSessionRow } from '@tandem/api-client';
import {
  addDays,
  formatPace,
  paceToDisplay,
  TRAINING_UNIT_LABELS,
  type StructureItem,
  type UnitSystem,
} from '@tandem/domain';
import { Button, Card, Chip, Text } from '@tandem/ui';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import {
  ErrorText,
  QueryState,
  SectionCard,
  SportScreen,
  sessionTypeLabel,
} from '@/features/sport/components';
import { distanceText, loadText } from '@/features/sport/format';
import { exportPlannedToGarmin } from '@/features/sport/garmin';
import {
  useExercises,
  usePlannedOne,
  useSportContext,
  useSportMutation,
} from '@/features/sport/hooks';
import {
  longDate,
  rpeLabels,
  runStepLabels,
  sportLabels,
  statusLabels,
} from '@/features/sport/labels';

/** Séance prévue : contenu structuré et actions du calendrier (réaliser, déplacer, annuler, remplacer). */
export default function PlannedDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const planned = usePlannedOne(id);
  const exercises = useExercises();
  return (
    <SportScreen title="Séance prévue">
      <QueryState query={planned} label="la séance">
        {(p) => (
          <QueryState query={exercises} label="les exercices">
            {(ex) => <Detail session={p} exercises={ex} />}
          </QueryState>
        )}
      </QueryState>
    </SportScreen>
  );
}

function stepText(s: Exclude<StructureItem, { kind: 'exercise' | 'repeat' }>, units: UnitSystem) {
  const parts = [
    s.duration_s
      ? s.duration_s % 60 === 0
        ? `${s.duration_s / 60} min`
        : `${Math.floor(s.duration_s / 60)} min ${s.duration_s % 60} s`
      : null,
    s.distance_m
      ? s.distance_m < 1000
        ? `${s.distance_m} m`
        : distanceText(s.distance_m, units)
      : null,
    s.pace_min_s_per_km
      ? `allure ${formatPace(paceToDisplay(s.pace_min_s_per_km, units))}${
          s.pace_max_s_per_km ? `–${formatPace(paceToDisplay(s.pace_max_s_per_km, units))}` : ''
        } ${TRAINING_UNIT_LABELS[units].pace}`
      : null,
  ].filter(Boolean);
  return `${runStepLabels[s.kind]} : ${parts.join(', ')}`;
}

function Detail({
  session: p,
  exercises,
}: {
  session: PlannedSessionRow;
  exercises: ExerciseRow[];
}) {
  const ctx = useSportContext();
  const router = useRouter();
  const [confirm, setConfirm] = useState<'delete' | 'series' | null>(null);
  const [fit, setFit] = useState<'idle' | 'busy' | 'done' | 'error'>('idle');
  const exportFit = async () => {
    setFit('busy');
    try {
      await exportPlannedToGarmin(p, exercises);
      setFit('done');
    } catch (e) {
      console.warn('fit', e instanceof Error ? e.message : e);
      setFit('error');
    }
  };
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const items = (Array.isArray(p.structure) ? p.structure : []) as unknown as StructureItem[];
  const type = sessionTypeLabel(p);

  const status = useSportMutation((s, v: 'planned' | 'cancelled') => s.setPlannedStatus(p.id, v));
  const move = useSportMutation((s, date: string) => s.movePlanned(p.id, date));
  const remove = useSportMutation((s, _: null) => s.deletePlanned(p.id));
  const removeSeries = useSportMutation((s, _: null) =>
    s.deleteSeriesFrom(p.series_id as string, p.scheduled_on),
  );
  const failed = status.isError || move.isError || remove.isError || removeSeries.isError;
  const open = p.status === 'planned';

  return (
    <>
      <Card variant="featured" className="gap-s8">
        <View className="flex-row flex-wrap gap-s8">
          <Chip label={sportLabels[p.sport]} variant="sport" />
          {type ? <Chip label={type} /> : null}
          <Chip
            label={statusLabels[p.status]}
            variant={p.status === 'completed' ? 'accent' : 'neutral'}
          />
          {p.series_id ? <Chip label="Programme récurrent" /> : null}
        </View>
        <Text variant="heading">{p.title ?? type ?? sportLabels[p.sport]}</Text>
        <Text variant="secondary">
          {longDate(p.scheduled_on)}
          {p.start_time ? ` à ${p.start_time.slice(0, 5)}` : ''}
        </Text>
        <Text variant="caption">
          {[
            p.planned_duration_min ? `${p.planned_duration_min} min` : null,
            p.planned_distance_m ? distanceText(p.planned_distance_m, ctx.units) : null,
            p.target_rpe ? `intensité visée ${p.target_rpe}/10 (${rpeLabels[p.target_rpe]})` : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      </Card>

      {items.length ? (
        <SectionCard title="Contenu">
          {items.map((it, i) =>
            it.kind === 'exercise' ? (
              <Text key={i} variant="body">
                {i + 1}. {byId.get(it.exercise_id)?.name ?? 'Exercice'} : {it.sets} ×{' '}
                {it.reps != null ? `${it.reps} rép.` : `${it.duration_s ?? 0} s`}
                {it.load_kg != null ? ` à ${loadText(it.load_kg, ctx.units)}` : ''}
                {it.rest_s != null ? `, repos ${it.rest_s} s` : ''}
                {it.tempo ? `, tempo ${it.tempo}` : ''}
              </Text>
            ) : it.kind === 'repeat' ? (
              <View key={i} className="gap-s4 rounded-control border border-sport p-s8">
                <Text variant="heading">{it.times} fois :</Text>
                {it.steps.map((s, j) => (
                  <Text key={j} variant="body">
                    · {stepText(s, ctx.units)}
                  </Text>
                ))}
              </View>
            ) : (
              <Text key={i} variant="body">
                {stepText(it, ctx.units)}
              </Text>
            ),
          )}
        </SectionCard>
      ) : null}

      {p.notes ? (
        <SectionCard title="Notes">
          <Text variant="body">{p.notes}</Text>
        </SectionCard>
      ) : null}

      {open ? (
        <SectionCard title="Montre Garmin">
          <Text variant="body">
            Récupère la séance en fichier FIT, puis branche ta montre en USB et copie le fichier
            dans le dossier GARMIN/NewFiles : elle apparaît dans tes entraînements.
          </Text>
          <Button
            label="Envoyer vers ma montre (fichier FIT)"
            variant="secondary"
            loading={fit === 'busy'}
            onPress={() => void exportFit()}
          />
          {fit === 'done' ? (
            <Text variant="caption" accessibilityLiveRegion="polite">
              Fichier prêt. Les allures et les répétitions de la séance sont reprises sur la montre.
            </Text>
          ) : null}
          <ErrorText message={fit === 'error' ? 'Le fichier n’a pas pu être créé.' : null} />
          <Button
            label="Demander au coach sportif"
            variant="outline"
            onPress={() => router.push({ pathname: '/coach', params: { coach: 'sport' } })}
          />
        </SectionCard>
      ) : null}

      {open ? (
        <SectionCard title="Actions">
          <Button
            label="J’ai fait cette séance"
            onPress={() => router.push({ pathname: '/sport/saisie', params: { planned: p.id } })}
          />
          <View className="flex-row flex-wrap gap-s8">
            <Button
              label="Veille"
              variant="secondary"
              size={36}
              loading={move.isPending}
              onPress={() => move.mutate(addDays(p.scheduled_on, -1))}
            />
            <Button
              label="Lendemain"
              variant="secondary"
              size={36}
              loading={move.isPending}
              onPress={() => move.mutate(addDays(p.scheduled_on, 1))}
            />
            <Button
              label="Semaine suivante"
              variant="secondary"
              size={36}
              loading={move.isPending}
              onPress={() => move.mutate(addDays(p.scheduled_on, 7))}
            />
          </View>
          <View className="gap-s8 md:flex-row">
            <Button
              className="flex-1"
              label="Modifier ou déplacer"
              variant="secondary"
              onPress={() => router.push({ pathname: '/sport/seance', params: { id: p.id } })}
            />
            <Button
              className="flex-1"
              label="Remplacer par une autre séance"
              variant="secondary"
              onPress={() => router.push({ pathname: '/sport/seance', params: { replace: p.id } })}
            />
            <Button
              className="flex-1"
              label="Annuler la séance"
              variant="outline"
              loading={status.isPending}
              onPress={() => status.mutate('cancelled')}
            />
          </View>
        </SectionCard>
      ) : p.status === 'cancelled' ? (
        <Button
          label="Remettre au programme"
          variant="secondary"
          loading={status.isPending}
          onPress={() => status.mutate('planned')}
        />
      ) : p.status === 'replaced' && p.replaced_by_id ? (
        <Button
          label="Voir la séance de remplacement"
          variant="secondary"
          onPress={() =>
            router.replace({
              pathname: '/sport/prevue/[id]',
              params: { id: p.replaced_by_id as string },
            })
          }
        />
      ) : null}

      {p.status !== 'completed' ? (
        <View className="gap-s8">
          {confirm === 'delete' ? (
            <Button
              label="Confirmer la suppression"
              variant="destructive"
              loading={remove.isPending}
              onPress={() => remove.mutate(null, { onSuccess: () => router.back() })}
            />
          ) : confirm === 'series' ? (
            <Button
              label="Supprimer cette séance et les suivantes"
              variant="destructive"
              loading={removeSeries.isPending}
              onPress={() => removeSeries.mutate(null, { onSuccess: () => router.back() })}
            />
          ) : (
            <View className="gap-s8 md:flex-row">
              <Button
                className="flex-1"
                label="Supprimer"
                variant="outline"
                onPress={() => setConfirm('delete')}
              />
              {p.series_id && open ? (
                <Button
                  className="flex-1"
                  label="Supprimer la suite du programme"
                  variant="outline"
                  onPress={() => setConfirm('series')}
                />
              ) : null}
            </View>
          )}
          {confirm ? (
            <Button label="Garder" variant="outline" size={36} onPress={() => setConfirm(null)} />
          ) : null}
        </View>
      ) : (
        <Text variant="caption">
          Séance réalisée : elle est liée à une activité de ton historique.
        </Text>
      )}
      <ErrorText message={failed ? 'L’action a échoué. Réessaie.' : null} />
    </>
  );
}
