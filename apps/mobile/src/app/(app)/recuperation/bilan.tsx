import { addDays, startOfWeek, weekDates, type SportType } from '@tandem/domain';
import { weeklyLoads, weeklyReview, type Highlight } from '@tandem/recovery-engine';
import { comparePeriod, summarizePeriod } from '@tandem/training-engine';
import { Card, ProvenanceBadge, Text } from '@tandem/ui';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { LevelDot } from '@/features/recovery/components';
import { useRecoveryAnalysis, type RecoveryAnalysis } from '@/features/recovery/hooks';
import { sleepText } from '@/features/recovery/labels';
import { QueryState, SectionCard, SportScreen, Stat } from '@/features/sport/components';
import { distanceText, durationText, fr } from '@/features/sport/format';
import { usePlanned, useSportContext } from '@/features/sport/hooks';
import { shortDate, sportLabels } from '@/features/sport/labels';

/** Les check-ins sont lus sur 90 jours : on remonte au plus 8 semaines. */
const MAX_WEEKS_BACK = 8;

const toneLevel: Record<Highlight['tone'], 'ok' | 'info' | 'watch'> = {
  positive: 'ok',
  neutral: 'info',
  attention: 'watch',
};

/** Bilan hebdomadaire chiffré (cahier § 12, Phase 5 : bilans). */
export default function WeeklyReviewScreen() {
  const ctx = useSportContext();
  const [offset, setOffset] = useState(0);
  const analysis = useRecoveryAnalysis();
  const start = addDays(startOfWeek(ctx.today, ctx.weekStartsOn), offset * 7);
  const end = addDays(start, 6);
  const planned = usePlanned(start, end);
  return (
    <SportScreen
      title="Bilan de la semaine"
      intro="Des faits calculés à partir de tes saisies. L’analyse personnalisée viendra du coach."
    >
      <View className="flex-row items-center justify-between gap-s8">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Semaine précédente"
          disabled={offset <= -MAX_WEEKS_BACK}
          onPress={() => setOffset((w) => w - 1)}
          className="min-h-touch min-w-touch items-center justify-center rounded-control active:opacity-70"
        >
          <Text variant="heading">{offset > -MAX_WEEKS_BACK ? '‹' : ' '}</Text>
        </Pressable>
        <Text variant="heading">
          {offset === 0 ? 'Cette semaine' : `Semaine du ${shortDate(start)}`}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Semaine suivante"
          disabled={offset >= 0}
          onPress={() => setOffset((w) => Math.min(0, w + 1))}
          className="min-h-touch min-w-touch items-center justify-center rounded-control active:opacity-70"
        >
          <Text variant="heading">{offset < 0 ? '›' : ' '}</Text>
        </Pressable>
      </View>
      <QueryState query={analysis} label="ton bilan">
        {(a) => (
          <QueryState query={planned} label="ton programme">
            {(p) => <Review a={a} start={start} end={end} planned={p} partial={offset === 0} />}
          </QueryState>
        )}
      </QueryState>
    </SportScreen>
  );
}

function Review({
  a,
  start,
  end,
  planned,
  partial,
}: {
  a: RecoveryAnalysis;
  start: string;
  end: string;
  planned: Parameters<typeof comparePeriod>[1];
  partial: boolean;
}) {
  const ctx = useSportContext();
  const training = summarizePeriod(a.activities, start, end);
  const previousStarts = [4, 3, 2, 1].map((k) => addDays(start, -7 * k));
  const previousSrpe = weeklyLoads(a.loads, 'srpe', previousStarts).map((w) => w.load);
  const plan = comparePeriod(weekDates(start), planned, a.activities, ctx.today);
  const prevStart = addDays(start, -7);
  const inWeek = <T extends { local_date: string }>(rows: readonly T[], from: string, to: string) =>
    rows.filter((r) => r.local_date >= from && r.local_date <= to);
  const review = weeklyReview({
    weekStart: start,
    weekEnd: end,
    training,
    previousSrpe,
    plan,
    partial,
    checkins: inWeek(a.checkins, start, end),
    previousCheckins: inWeek(a.checkins, prevStart, addDays(start, -1)),
    metrics: inWeek(a.metrics, start, end),
  });
  const v = review.value;
  const sports = Object.entries(training.bySport) as [
    SportType,
    { sessions: number; durationS: number; distanceM: number },
  ][];

  return (
    <>
      <Card variant="recovery" className="gap-s12">
        <Text variant="label">En bref{partial ? ' (semaine en cours)' : ''}</Text>
        {v.highlights.map((h) => (
          <View key={h.code} className="flex-row gap-s8">
            <LevelDot level={toneLevel[h.tone]} />
            <Text variant="body" className="flex-1">
              {h.text}
            </Text>
          </View>
        ))}
        <ProvenanceBadge
          kind="computed"
          source={`${review.algorithm.id} v${review.algorithm.version}`}
        />
      </Card>

      <SectionCard title="Entraînement">
        <View className="flex-row flex-wrap gap-s8">
          <Stat label="Séances" value={String(training.sessions)} provenance="declared" />
          <Stat label="Durée" value={durationText(training.durationS)} provenance="declared" />
          <Stat
            label="Charge sRPE"
            value={`${fr(training.srpeLoad, 0)} UA`}
            provenance="computed"
          />
          {training.avgRpe != null ? (
            <Stat
              label="Effort moyen"
              value={`${fr(training.avgRpe, 1)}/10`}
              provenance="computed"
            />
          ) : null}
          {plan.completionRate != null ? (
            <Stat
              label="Plan réalisé"
              value={`${Math.round(plan.completionRate * 100)} %`}
              provenance="computed"
            />
          ) : null}
        </View>
        {sports.map(([sport, s]) => (
          <Text key={sport} variant="secondary">
            {sportLabels[sport]} : {s.sessions} séance{s.sessions > 1 ? 's' : ''},{' '}
            {durationText(s.durationS)}
            {s.distanceM > 0 ? `, ${distanceText(s.distanceM, ctx.units)}` : ''}
          </Text>
        ))}
      </SectionCard>

      <SectionCard title="Récupération" hint="Moyennes de tes check-ins de la semaine.">
        <View className="flex-row flex-wrap gap-s8">
          <Stat label="Check-ins" value={`${v.recovery.checkins}/7`} provenance="declared" />
          {v.recovery.avgFatigue != null ? (
            <Stat
              label="Fatigue"
              value={`${fr(v.recovery.avgFatigue, 1)}/5`}
              provenance="declared"
            />
          ) : null}
          {v.recovery.avgSleepMin != null ? (
            <Stat label="Sommeil" value={sleepText(v.recovery.avgSleepMin)} provenance="declared" />
          ) : null}
          {v.recovery.avgStress != null ? (
            <Stat label="Stress" value={`${fr(v.recovery.avgStress, 1)}/5`} provenance="declared" />
          ) : null}
          {v.recovery.avgSoreness != null ? (
            <Stat
              label="Courbatures"
              value={`${fr(v.recovery.avgSoreness, 1)}/5`}
              provenance="declared"
            />
          ) : null}
          {v.recovery.avgRestingHr != null ? (
            <Stat
              label="FC de repos"
              value={`${fr(v.recovery.avgRestingHr, 0)} bpm`}
              provenance="computed"
            />
          ) : null}
        </View>
      </SectionCard>
    </>
  );
}
