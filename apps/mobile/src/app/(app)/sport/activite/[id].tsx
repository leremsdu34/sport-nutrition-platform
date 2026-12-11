import type { ActivityDetail, ExerciseRow } from '@tandem/api-client';
import { ageOn, IMPORT_SOURCE_LABELS, type MuscleGroup } from '@tandem/domain';
import {
  estimateMaxHr,
  estimatedOneRepMax,
  sessionRpeLoad,
  sessionVolume,
  workingSets,
  zoneOf,
} from '@tandem/training-engine';
import { Button, Card, Chip, ProvenanceBadge, Text } from '@tandem/ui';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { SessionAnalysisCard } from '@/features/coach/sessionAnalysis';
import { ImportProvenance } from '@/features/integrations/components';
import {
  ErrorText,
  QueryState,
  SectionCard,
  SportScreen,
  Stat,
  sessionTypeLabel,
} from '@/features/sport/components';
import {
  distanceText,
  durationText,
  elevationText,
  loadText,
  paceText,
  speedText,
} from '@/features/sport/format';
import {
  useActivity,
  useExercises,
  useSportContext,
  useSportMutation,
} from '@/features/sport/hooks';
import {
  bodyAreaLabels,
  fatigueLabels,
  longDate,
  muscleLabels,
  qualityLabels,
  rpeLabels,
  sportLabels,
} from '@/features/sport/labels';

const SOURCE = 'saisie manuelle';
const SOURCE_LABELS: Partial<Record<string, string>> = {
  manual: SOURCE,
  ...IMPORT_SOURCE_LABELS,
};

/** Détail d'une activité : indicateurs calculés, séries, provenance de chaque valeur. */
export default function ActivityDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const activity = useActivity(id);
  const exercises = useExercises();
  return (
    <SportScreen title="Activité">
      <QueryState query={activity} label="l’activité">
        {(d) => (
          <QueryState query={exercises} label="les exercices">
            {(ex) => <Detail detail={d} exercises={ex} />}
          </QueryState>
        )}
      </QueryState>
    </SportScreen>
  );
}

function Detail({ detail, exercises }: { detail: ActivityDetail; exercises: ExerciseRow[] }) {
  const { activity: a, sets, health } = detail;
  const ctx = useSportContext();
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const remove = useSportMutation((s, i: string) => s.deleteActivity(i));
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const type = sessionTypeLabel(a);
  const pace = a.sport === 'running' ? paceText(a.distance_m, a.duration_s, ctx.units) : null;
  const speed = a.distance_m ? speedText(a.distance_m, a.duration_s, ctx.units) : null;

  // Zone de la FC moyenne : FC max mesurée de la séance si plus haute que l'estimation.
  const estimatedMax = ctx.birthDate ? estimateMaxHr(ageOn(ctx.birthDate, a.local_date)) : null;
  const maxHr = Math.max(estimatedMax ?? 0, health?.max_hr ?? 0) || null;
  const zone = health?.avg_hr && maxHr && maxHr >= 100 ? zoneOf(health.avg_hr, maxHr) : null;

  const positions = [...new Set(sets.map((s) => s.position))].sort((x, y) => x - y);
  const srpe = sessionRpeLoad(a.duration_s, a.rpe);
  // Mesures d'un appareil (import) ou saisie déclarative : chaque chiffre dit d'où il vient.
  const measures = a.data_quality === 'measured' ? 'measured' : 'declared';
  const hrQuality = health?.data_quality === 'measured' ? 'measured' : 'declared';

  return (
    <>
      <Card variant="featured" className="gap-s8">
        <View className="flex-row flex-wrap gap-s8">
          <Chip label={sportLabels[a.sport]} variant="sport" />
          {type ? <Chip label={type} /> : null}
          {a.planned_session_id ? <Chip label="Séance prévue réalisée" variant="accent" /> : null}
        </View>
        <Text variant="heading">{a.title ?? type ?? sportLabels[a.sport]}</Text>
        <Text variant="secondary">{longDate(a.local_date)}</Text>
        <ProvenanceBadge
          kind={a.data_quality}
          source={SOURCE_LABELS[a.source_type] ?? a.source_type}
        />
        <ImportProvenance activityId={a.id} />
      </Card>

      <SectionCard title="Indicateurs">
        <View className="flex-row flex-wrap gap-s8">
          <Stat label="Durée" value={durationText(a.duration_s)} provenance={measures} />
          {a.distance_m ? (
            <Stat
              label="Distance"
              value={distanceText(a.distance_m, ctx.units)}
              provenance={measures}
            />
          ) : null}
          {pace ? <Stat label="Allure moyenne" value={pace} provenance="computed" /> : null}
          {speed ? <Stat label="Vitesse moyenne" value={speed} provenance="computed" /> : null}
          {a.elevation_gain_m != null ? (
            <Stat
              label="Dénivelé positif"
              value={elevationText(a.elevation_gain_m, ctx.units)}
              provenance={measures}
            />
          ) : null}
          {a.avg_cadence_spm ? (
            <Stat label="Cadence" value={`${a.avg_cadence_spm} pas/min`} provenance={measures} />
          ) : null}
          {a.rpe ? (
            <Stat
              label="Effort perçu"
              value={`${a.rpe}/10 · ${rpeLabels[a.rpe]}`}
              provenance="declared"
            />
          ) : null}
          {a.fatigue_after ? (
            <Stat
              label="Fatigue après"
              value={`${a.fatigue_after}/5 · ${fatigueLabels[a.fatigue_after]}`}
              provenance="declared"
            />
          ) : null}
          {a.energy_kcal != null && a.energy_quality ? (
            <Stat
              label="Dépense énergétique"
              value={`${a.energy_kcal} kcal`}
              provenance={a.energy_quality}
              source={qualityLabels[a.energy_quality].toLowerCase()}
            />
          ) : null}
          {sets.length ? (
            <>
              <Stat
                label="Séries de travail"
                value={String(workingSets(sets))}
                provenance="computed"
              />
              <Stat
                label="Volume"
                value={loadText(sessionVolume(sets), ctx.units)}
                provenance="computed"
                source="rép. × charge"
              />
            </>
          ) : null}
          {srpe != null ? (
            <Stat
              label="Charge (sRPE)"
              value={`${srpe} UA`}
              provenance="computed"
              source="durée × effort perçu"
            />
          ) : null}
        </View>
        {srpe == null ? (
          <Text variant="caption">
            Sans effort perçu, la charge de cette séance n’est pas calculée : modifie l’activité
            pour l’ajouter.
          </Text>
        ) : null}
      </SectionCard>

      {health ? (
        <SectionCard title="Fréquence cardiaque et gêne" hint="Données de santé">
          <View className="flex-row flex-wrap gap-s8">
            {health.avg_hr ? (
              <Stat label="FC moyenne" value={`${health.avg_hr} bpm`} provenance={hrQuality} />
            ) : null}
            {health.max_hr ? (
              <Stat label="FC max" value={`${health.max_hr} bpm`} provenance={hrQuality} />
            ) : null}
            {zone ? (
              <Stat
                label="Zone de la FC moyenne"
                value={`Zone ${zone}`}
                provenance="estimated"
                source={`FC max ${maxHr} bpm${estimatedMax && maxHr === estimatedMax ? ' estimée' : ''}`}
              />
            ) : null}
          </View>
          {health.discomfort_area ? (
            <Text variant="secondary">
              Gêne signalée :{' '}
              {bodyAreaLabels[health.discomfort_area as keyof typeof bodyAreaLabels]}
              {health.discomfort_level ? `, ${health.discomfort_level}/10` : ''}
              {health.discomfort_note ? `. ${health.discomfort_note}` : ''}
            </Text>
          ) : null}
        </SectionCard>
      ) : null}

      {positions.length ? (
        <SectionCard title="Exercices">
          {positions.map((pos) => {
            const list = sets.filter((s) => s.position === pos);
            const e = byId.get(list[0]?.exercise_id ?? '');
            const best = Math.max(
              0,
              ...list.map((s) => estimatedOneRepMax(s.load_kg, s.reps) ?? 0),
            );
            return (
              <View key={pos} className="gap-s4 rounded-control bg-surface-2 p-s12">
                <Text variant="heading">
                  {pos}. {e?.name ?? 'Exercice'}
                </Text>
                {e ? (
                  <Text variant="caption">{muscleLabels[e.muscle_group as MuscleGroup]}</Text>
                ) : null}
                {list.map((s) => (
                  <Text key={s.id} variant="body">
                    {s.set_number}.{' '}
                    {[
                      s.reps != null ? `${s.reps} rép.` : null,
                      s.duration_s != null ? `${s.duration_s} s` : null,
                      s.load_kg != null ? loadText(s.load_kg, ctx.units) : null,
                      s.rest_s != null ? `repos ${s.rest_s} s` : null,
                      s.tempo ? `tempo ${s.tempo}` : null,
                      s.round != null ? `tour ${s.round}` : null,
                      s.is_warmup ? 'échauffement' : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                ))}
                {best > 0 ? (
                  <Text variant="caption">1RM estimé (Epley) : {loadText(best, ctx.units)}</Text>
                ) : null}
                {e ? (
                  <Button
                    label="Progression sur cet exercice"
                    variant="outline"
                    size={36}
                    onPress={() =>
                      router.push({ pathname: '/sport/exercices/[id]', params: { id: e.id } })
                    }
                  />
                ) : null}
              </View>
            );
          })}
        </SectionCard>
      ) : null}

      <SessionAnalysisCard activity={a} />

      {a.notes ? (
        <SectionCard title="Notes">
          <Text variant="body">{a.notes}</Text>
        </SectionCard>
      ) : null}

      <View className="gap-s8 md:flex-row">
        <Button
          className="flex-1"
          label="Modifier"
          variant="secondary"
          onPress={() => router.push({ pathname: '/sport/saisie', params: { id: a.id } })}
        />
        {confirm ? (
          <Button
            className="flex-1"
            label="Confirmer la suppression"
            variant="destructive"
            loading={remove.isPending}
            onPress={() => remove.mutate(a.id, { onSuccess: () => router.back() })}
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
      {confirm ? (
        <Text variant="caption">
          {a.planned_session_id ? 'La séance prévue associée reviendra au planning. ' : ''}La
          suppression est définitive.
        </Text>
      ) : null}
      <ErrorText message={remove.isError ? 'La suppression a échoué. Réessaie.' : null} />
    </>
  );
}
