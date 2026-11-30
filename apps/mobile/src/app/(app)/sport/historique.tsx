import {
  SPORT_TYPES,
  TRAINING_UNIT_LABELS,
  addDays,
  distanceToDisplay,
  startOfWeek,
  type SportType,
} from '@tandem/domain';
import { weeklyTotals } from '@tandem/training-engine';
import { ChoiceChip, EmptyState, ProvenanceBadge, Text } from '@tandem/ui';
import { useState } from 'react';
import { View } from 'react-native';

import {
  ActivityItem,
  BarChart,
  QueryState,
  SectionCard,
  SportScreen,
} from '@/features/sport/components';
import { distanceText, durationText, fr } from '@/features/sport/format';
import { useActivities, useSportContext } from '@/features/sport/hooks';
import { shortDate, sportLabels } from '@/features/sport/labels';

const WEEKS = 12;

/** Historique et progression (cahier § 5.1 : historique, progression, graphiques). */
export default function HistoryScreen() {
  const ctx = useSportContext();
  const [sport, setSport] = useState<SportType | null>(null);
  const activities = useActivities(sport ? { sport } : {});
  const thisWeek = startOfWeek(ctx.today, ctx.weekStartsOn);
  const weekStarts = Array.from({ length: WEEKS }, (_, i) =>
    addDays(thisWeek, (i - WEEKS + 1) * 7),
  );
  const metricDistance =
    sport === 'running' || sport === 'cycling' || sport === 'hiking' || sport === 'swimming';

  return (
    <SportScreen
      title="Historique"
      intro="Toutes tes activités enregistrées, et ton volume semaine après semaine."
    >
      <View className="flex-row flex-wrap gap-s8">
        <ChoiceChip label="Tous" selected={sport === null} onPress={() => setSport(null)} />
        {SPORT_TYPES.map((s) => (
          <ChoiceChip
            key={s}
            label={sportLabels[s]}
            selected={sport === s}
            onPress={() => setSport(sport === s ? null : s)}
          />
        ))}
      </View>
      <QueryState query={activities} label="ton historique">
        {(rows) => {
          const weeks = weeklyTotals(weekStarts, rows);
          const total = weeks.reduce((s, w) => s + w.durationS, 0);
          const dist = weeks.reduce((s, w) => s + w.distanceM, 0);
          const u = TRAINING_UNIT_LABELS[ctx.units];
          return (
            <>
              <SectionCard
                title={
                  metricDistance
                    ? `Distance par semaine (${u.distance})`
                    : 'Temps d’entraînement par semaine'
                }
                hint={`${WEEKS} dernières semaines. La semaine en cours, partielle, est plus claire.`}
              >
                <BarChart
                  label={metricDistance ? 'Distance par semaine' : 'Durée par semaine'}
                  data={weeks.map((w) => ({
                    key: w.weekStart,
                    label: shortDate(w.weekStart).split(' ')[0] as string,
                    value: metricDistance
                      ? distanceToDisplay(w.distanceM, ctx.units)
                      : w.durationS / 60,
                    partial: w.weekStart === thisWeek,
                  }))}
                  format={(v) =>
                    metricDistance ? `${fr(v, 1)} ${u.distance}` : durationText(v * 60)
                  }
                />
                <Text variant="caption">
                  Sur {WEEKS} semaines : {weeks.reduce((s, w) => s + w.count, 0)} activités,{' '}
                  {durationText(total)}
                  {dist > 0 ? `, ${distanceText(dist, ctx.units)}` : ''}. Moyenne :{' '}
                  {durationText(total / WEEKS)} par semaine.
                </Text>
                <ProvenanceBadge kind="computed" source="tes saisies" />
              </SectionCard>
              <SectionCard title="Activités">
                {rows.length === 0 ? (
                  <EmptyState
                    title="Aucune activité"
                    body="Tes séances enregistrées apparaîtront ici."
                  />
                ) : (
                  rows
                    .slice(0, 100)
                    .map((a) => <ActivityItem key={a.id} activity={a} units={ctx.units} showDate />)
                )}
                {rows.length > 100 ? (
                  <Text variant="caption">Les 100 plus récentes sont affichées.</Text>
                ) : null}
              </SectionCard>
            </>
          );
        }}
      </QueryState>
    </SportScreen>
  );
}
