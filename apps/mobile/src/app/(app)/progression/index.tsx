import type { ActivityRow, ExerciseRow, ExerciseSetRow } from '@tandem/api-client';
import {
  TRAINING_UNIT_LABELS,
  addDays,
  formatPace,
  paceToDisplay,
  startOfWeek,
  type MuscleGroup,
} from '@tandem/domain';
import {
  exerciseProgress,
  exerciseTrend,
  muscleGroupVolume,
  previousPeriod,
  relativeChange,
  runningPeriodStats,
  summarizePeriod,
  weeklyTotals,
  type ExerciseTrend,
} from '@tandem/training-engine';
import { Button, ChoiceChip, EmptyState, ListRow, ProvenanceBadge, Text } from '@tandem/ui';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { WeightChart } from '@/features/body/components';
import { useBodyAnalysis } from '@/features/body/hooks';
import { signed, weightText } from '@/features/body/labels';
import { BarChart, QueryState, SectionCard, SportScreen, Stat } from '@/features/sport/components';
import { distanceText, durationText, fr, loadText } from '@/features/sport/format';
import { useActivities, useExercises, useSets, useSportContext } from '@/features/sport/hooks';
import { muscleLabels, shortDate } from '@/features/sport/labels';

const PERIODS = [4, 12, 26] as const;
type Period = (typeof PERIODS)[number];

/** Progression (spec Phase 1) : « Est-ce que j'avance ? ». */
export default function ProgressionScreen() {
  const [weeks, setWeeks] = useState<Period>(12);
  const activities = useActivities({});
  const sets = useSets();
  const exercises = useExercises();
  return (
    <SportScreen
      title="Progression"
      intro="Est-ce que j’avance ? Chaque période est comparée à la précédente, de même durée."
    >
      <View className="flex-row flex-wrap gap-s8">
        {PERIODS.map((p) => (
          <ChoiceChip
            key={p}
            label={`${p} semaines`}
            selected={weeks === p}
            onPress={() => setWeeks(p)}
          />
        ))}
      </View>
      <BodyCard days={weeks * 7} />
      <QueryState query={activities} label="tes activités">
        {(acts) => (
          <QueryState query={sets} label="tes séries">
            {(s) => (
              <QueryState query={exercises} label="les exercices">
                {(ex) => <Content weeks={weeks} acts={acts} sets={s} exercises={ex} />}
              </QueryState>
            )}
          </QueryState>
        )}
      </QueryState>
    </SportScreen>
  );
}

const pct = (r: number | null) => (r == null ? null : `${r >= 0 ? '+' : ''}${fr(r * 100, 0)} %`);

function Content({
  weeks,
  acts,
  sets,
  exercises,
}: {
  weeks: Period;
  acts: ActivityRow[];
  sets: ExerciseSetRow[];
  exercises: ExerciseRow[];
}) {
  const ctx = useSportContext();
  const router = useRouter();
  const thisWeek = startOfWeek(ctx.today, ctx.weekStartsOn);
  const from = addDays(thisWeek, -(weeks - 1) * 7);
  const to = ctx.today;
  const prev = previousPeriod(from, addDays(thisWeek, 6));
  const cur = summarizePeriod(acts, from, to);
  const before = summarizePeriod(acts, prev.from, prev.to);
  const weekStarts = Array.from({ length: weeks }, (_, i) => addDays(from, i * 7));
  const totals = weeklyTotals(weekStarts, acts);
  const run = runningPeriodStats(acts, from, to);
  const runBefore = runningPeriodStats(acts, prev.from, prev.to);
  const u = TRAINING_UNIT_LABELS[ctx.units];

  const dates = new Map(acts.map((a) => [a.id, a.local_date]));
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const trends = [...new Set(sets.map((s) => s.exercise_id))]
    .map((id) => exerciseTrend(id, exerciseProgress(id, sets, dates), from, to))
    .filter((t): t is ExerciseTrend => t != null)
    .sort((a, b) => b.sessions - a.sessions)
    .slice(0, 8);
  const groups = muscleGroupVolume(
    sets,
    new Map(exercises.map((e) => [e.id, e.muscle_group as MuscleGroup])),
    dates,
    from,
    to,
  );

  if (cur.sessions === 0 && before.sessions === 0) {
    return (
      <SectionCard title="Pas encore de données">
        <EmptyState
          title="Aucune activité sur la période"
          body="Enregistre tes séances : ta progression apparaîtra ici, semaine après semaine."
        />
      </SectionCard>
    );
  }

  return (
    <>
      <SectionCard
        title="Volume et charge"
        hint={`Du ${shortDate(from)} à aujourd’hui, comparé aux ${weeks} semaines précédentes.`}
      >
        <View className="flex-row flex-wrap gap-s8">
          <Stat
            label={`Séances · ${pct(relativeChange(cur.sessions, before.sessions)) ?? 'nouveau'}`}
            value={String(cur.sessions)}
            provenance="declared"
          />
          <Stat
            label={`Durée · ${pct(relativeChange(cur.durationS, before.durationS)) ?? '—'}`}
            value={durationText(cur.durationS)}
            provenance="declared"
          />
          <Stat
            label={`Charge sRPE · ${pct(relativeChange(cur.srpeLoad, before.srpeLoad)) ?? '—'}`}
            value={`${fr(cur.srpeLoad, 0)} UA`}
            provenance="computed"
          />
          <Stat label="Jours actifs" value={String(cur.activeDays)} provenance="computed" />
        </View>
        <BarChart
          label="Durée par semaine"
          data={totals.map((w) => ({
            key: w.weekStart,
            label: shortDate(w.weekStart).split(' ')[0] as string,
            value: w.durationS / 60,
            partial: w.weekStart === thisWeek,
          }))}
          format={(v) => durationText(v * 60)}
        />
        {cur.missingRpe > 0 ? (
          <Text variant="caption">
            {cur.missingRpe} séance{cur.missingRpe > 1 ? 's' : ''} sans effort perçu, non comptée
            {cur.missingRpe > 1 ? 's' : ''} dans la charge.
          </Text>
        ) : null}
        <ProvenanceBadge kind="computed" source="training.progression v1.0.0" />
      </SectionCard>

      {run.runs + runBefore.runs > 0 ? (
        <SectionCard title="Course à pied" hint="Allure moyenne pondérée par la distance.">
          <View className="flex-row flex-wrap gap-s8">
            <Stat
              label={`Distance · ${pct(relativeChange(run.distanceM, runBefore.distanceM)) ?? '—'}`}
              value={distanceText(run.distanceM, ctx.units)}
              provenance="declared"
            />
            <Stat
              label="Allure moyenne"
              value={
                run.avgPaceSPerKm != null
                  ? `${formatPace(paceToDisplay(run.avgPaceSPerKm, ctx.units))} ${u.pace}`
                  : '—'
              }
              provenance="computed"
            />
            <Stat
              label="Période précédente"
              value={
                runBefore.avgPaceSPerKm != null
                  ? `${formatPace(paceToDisplay(runBefore.avgPaceSPerKm, ctx.units))} ${u.pace}`
                  : '—'
              }
              provenance="computed"
            />
            {run.longestM ? (
              <Stat
                label="Plus longue sortie"
                value={distanceText(run.longestM, ctx.units)}
                provenance="declared"
              />
            ) : null}
          </View>
          <Text variant="caption">
            L’allure moyenne dépend aussi du type de séances : compare plutôt des sorties
            similaires.
          </Text>
        </SectionCard>
      ) : null}

      {trends.length ? (
        <SectionCard
          title="Musculation : exercices en progrès"
          hint="Premier et dernier point de la période (3 séances minimum)."
        >
          {trends.map((t) => {
            const e = byId.get(t.exerciseId);
            const value = (n: number) =>
              t.metric === 'duration'
                ? durationText(n)
                : t.metric === 'reps'
                  ? `${fr(n, 0)} rép.`
                  : loadText(n, ctx.units);
            const label =
              t.metric === 'e1rm'
                ? '1RM estimé'
                : t.metric === 'load'
                  ? 'Meilleure charge'
                  : t.metric === 'duration'
                    ? 'Meilleure durée'
                    : 'Répétitions';
            return (
              <ListRow
                key={t.exerciseId}
                title={e?.name ?? 'Exercice'}
                summary={`${label} : ${value(t.first)} → ${value(t.last)} · ${t.sessions} séances`}
                status={pct(t.change) ?? undefined}
                onPress={() =>
                  router.push({ pathname: '/sport/exercices/[id]', params: { id: t.exerciseId } })
                }
              />
            );
          })}
        </SectionCard>
      ) : null}

      {groups.length ? (
        <SectionCard
          title="Volume par groupe musculaire"
          hint="Séries de travail sur la période, par muscle principal."
        >
          <BarChart
            label="Séries par groupe musculaire"
            data={groups.slice(0, 8).map((g) => ({
              key: g.group,
              label: muscleLabels[g.group].slice(0, 6),
              value: g.sets,
            }))}
            format={(v) => `${v} séries`}
          />
          {groups.map((g) => (
            <Text key={g.group} variant="secondary">
              {muscleLabels[g.group]} : {g.sets} série{g.sets > 1 ? 's' : ''}
              {g.volumeKg > 0 ? `, ${loadText(g.volumeKg, ctx.units)}` : ''}
            </Text>
          ))}
        </SectionCard>
      ) : null}

      <ListRow
        title="Records personnels"
        summary="5 km, 10 km, semi, marathon, charges"
        onPress={() => router.push('/sport/records')}
      />
      <ListRow
        title="Charge et forme"
        summary="Sommeil, récupération mesurée, charge récente et habituelle"
        onPress={() => router.push('/progression/forme')}
      />
    </>
  );
}

/** Poids et composition (module dédié) : tendance et variation sur la période choisie. */
function BodyCard({ days }: { days: number }) {
  const ctx = useSportContext();
  const router = useRouter();
  const analysis = useBodyAnalysis(days);
  const open = () => router.push('/progression/corps');
  const s = analysis.data?.summary.value;
  if (!ctx.healthConsent || !s?.latest)
    return (
      <ListRow
        title="Poids et composition"
        summary={
          !ctx.healthConsent
            ? 'Tendance du poids, masse grasse, tour de taille : avec ton accord santé'
            : analysis.isPending
              ? 'Chargement…'
              : 'Ajoute une pesée pour suivre ta tendance'
        }
        onPress={open}
      />
    );
  return (
    <SectionCard
      title="Poids et composition"
      hint="Tendance lissée de tes pesées."
      right={<Button label="Détails" variant="outline" size={36} onPress={open} />}
    >
      <View className="flex-row flex-wrap gap-s8">
        <Stat
          label="Tendance"
          value={weightText(s.latest.trendKg, ctx.units)}
          provenance="computed"
        />
        <Stat
          label="Sur la période"
          value={
            s.periodChange ? signed(s.periodChange.deltaKg, (v) => weightText(v, ctx.units)) : '—'
          }
          provenance="computed"
        />
        {s.composition.latest ? (
          <Stat
            label="Masse grasse"
            value={`${fr(s.composition.latest.bodyFatPct, 1)} %`}
            provenance="declared"
          />
        ) : null}
      </View>
      <WeightChart
        points={s.trend}
        from={addDays(ctx.today, -days)}
        to={ctx.today}
        units={ctx.units}
        targetKg={analysis.data?.goal?.target_weight_kg ?? null}
      />
    </SectionCard>
  );
}
