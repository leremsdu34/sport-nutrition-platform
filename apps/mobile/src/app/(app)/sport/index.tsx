import { addDays, startOfWeek, weekDates } from '@tandem/domain';
import { comparePeriod } from '@tandem/training-engine';
import { Button, Card, EmptyState, ListRow, ProvenanceBadge, Text } from '@tandem/ui';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { SportCoachCard } from '@/features/coach/SportCoachCard';
import { LatestSessionAnalysis } from '@/features/coach/sessionAnalysis';
import {
  ActivityItem,
  PlannedItem,
  QueryState,
  SectionCard,
  SportScreen,
  Stat,
  WeekLegend,
  WeekStrip,
} from '@/features/sport/components';
import { carbLevelTag, DayTypePicker, useDayTypesByDate } from '@/features/nutrition/DayTypes';
import { durationText } from '@/features/sport/format';
import { useActivities, usePlanned, useSportContext } from '@/features/sport/hooks';
import { longDate, shortDate, sportLabels } from '@/features/sport/labels';

/** Sport (spec Phase 1) : « Où en est ma semaine ? » — bande semaine, prévu / réalisé. */
export default function SportWeekScreen() {
  const ctx = useSportContext();
  const router = useRouter();
  const [weekOffset, setWeekOffset] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);

  const start = addDays(startOfWeek(ctx.today, ctx.weekStartsOn), weekOffset * 7);
  const dates = weekDates(start);
  const end = dates[6] as string;
  const planned = usePlanned(start, end);
  const activities = useActivities({ from: start, to: end });
  const dayTypes = useDayTypesByDate(start, end);
  const levels = Object.fromEntries(
    dates.map((d) => {
      const l = dayTypes.levels[d];
      return [d, l ? carbLevelTag[l] : null];
    }),
  );
  const day =
    selected && dates.includes(selected) ? selected : dates.includes(ctx.today) ? ctx.today : start;

  return (
    <SportScreen title="Sport">
      <Text variant="secondary">Où en est ma semaine ?</Text>
      <LatestSessionAnalysis />
      <View className="flex-row items-center justify-between gap-s8">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Semaine précédente"
          onPress={() => setWeekOffset((w) => w - 1)}
          className="min-h-touch min-w-touch items-center justify-center rounded-control active:opacity-70"
        >
          <Text variant="heading">‹</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Revenir à cette semaine"
          onPress={() => setWeekOffset(0)}
          disabled={weekOffset === 0}
        >
          <Text variant="heading">
            {weekOffset === 0 ? 'Cette semaine' : `Semaine du ${shortDate(start)}`}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Semaine suivante"
          onPress={() => setWeekOffset((w) => w + 1)}
          className="min-h-touch min-w-touch items-center justify-center rounded-control active:opacity-70"
        >
          <Text variant="heading">›</Text>
        </Pressable>
      </View>

      <QueryState query={planned} label="ton planning">
        {(plannedRows) => (
          <QueryState query={activities} label="tes activités">
            {(activityRows) => {
              const cmp = comparePeriod(dates, plannedRows, activityRows, ctx.today);
              const dayCmp = cmp.days.find((d) => d.date === day);
              const dayPlanned = plannedRows.filter((p) => p.scheduled_on === day);
              const dayDone = activityRows.filter((a) => a.local_date === day);
              const done = cmp.completedCount;
              const toDo = cmp.plannedCount - cmp.cancelledCount;
              return (
                <>
                  <WeekStrip
                    days={cmp.days}
                    today={ctx.today}
                    selected={day}
                    onSelect={setSelected}
                    levels={levels}
                  />
                  <WeekLegend />

                  <Card variant="featured" className="gap-s12">
                    <View className="flex-row flex-wrap gap-s8">
                      <Stat
                        label="Séances prévues réalisées"
                        value={toDo > 0 ? `${done} / ${toDo}` : '—'}
                      />
                      <Stat
                        label="Temps d’entraînement"
                        value={durationText(cmp.doneMinutes * 60)}
                      />
                      <Stat label="Hors programme" value={String(cmp.unplannedCount)} />
                    </View>
                    <Text variant="caption">
                      {cmp.missedCount > 0
                        ? `${cmp.missedCount} séance${cmp.missedCount > 1 ? 's' : ''} prévue${cmp.missedCount > 1 ? 's' : ''} non réalisée${cmp.missedCount > 1 ? 's' : ''}. Tu peux la déplacer ou l’annuler.`
                        : cmp.upcomingCount > 0
                          ? `${cmp.upcomingCount} séance${cmp.upcomingCount > 1 ? 's' : ''} encore au programme.`
                          : toDo === 0 && cmp.unplannedCount === 0
                            ? 'Rien de prévu cette semaine pour l’instant.'
                            : 'Tout ce qui était prévu est fait.'}
                    </Text>
                    {Object.entries(cmp.bySport).length ? (
                      <Text variant="caption">
                        {Object.entries(cmp.bySport)
                          .map(
                            ([s, v]) =>
                              `${sportLabels[s as keyof typeof sportLabels]} ${v.done}${v.planned ? `/${v.planned}` : ''}`,
                          )
                          .join(' · ')}
                      </Text>
                    ) : null}
                    <ProvenanceBadge kind="computed" source="prévu / réalisé" />
                  </Card>

                  <SectionCard title={longDate(day)}>
                    {dayTypes.ready ? (
                      <DayTypePicker
                        date={day}
                        current={dayTypes.at(day).type}
                        fromPlan={dayTypes.at(day).fromPlan}
                        types={dayTypes.types}
                      />
                    ) : null}
                    {dayPlanned.length === 0 && dayDone.length === 0 ? (
                      <EmptyState
                        title="Rien ce jour-là"
                        body="Programme une séance ou ajoute une activité."
                      />
                    ) : null}
                    {dayPlanned
                      .filter(
                        (p) =>
                          p.status !== 'replaced' &&
                          !dayDone.some((a) => a.planned_session_id === p.id),
                      )
                      .map((p) => (
                        <PlannedItem
                          key={p.id}
                          session={p}
                          missed={dayCmp?.missed.some((m) => m.id === p.id) ?? false}
                        />
                      ))}
                    {dayDone.map((a) => (
                      <ActivityItem key={a.id} activity={a} units={ctx.units} />
                    ))}
                    <View className="gap-s8 md:flex-row">
                      <Button
                        className="flex-1"
                        label="Ajouter une activité"
                        onPress={() =>
                          router.push({ pathname: '/sport/saisie', params: { date: day } })
                        }
                      />
                      <Button
                        className="flex-1"
                        variant="secondary"
                        label="Programmer une séance"
                        onPress={() =>
                          router.push({ pathname: '/sport/seance', params: { date: day } })
                        }
                      />
                    </View>
                  </SectionCard>
                </>
              );
            }}
          </QueryState>
        )}
      </QueryState>

      <SportCoachCard />

      <View className="gap-s8">
        <ListRow
          title="Calendrier"
          summary="Vue mensuelle, déplacer ou annuler une séance"
          onPress={() => router.push('/sport/calendrier')}
        />
        <ListRow
          title="Historique et progression"
          summary="Toutes tes activités, volumes par semaine"
          onPress={() => router.push('/sport/historique')}
        />
        <ListRow
          title="Records"
          summary="Running et musculation"
          onPress={() => router.push('/sport/records')}
        />
        <ListRow
          title="Exercices"
          summary="Bibliothèque, consignes et progression par exercice"
          onPress={() => router.push('/sport/exercices')}
        />
      </View>
    </SportScreen>
  );
}
