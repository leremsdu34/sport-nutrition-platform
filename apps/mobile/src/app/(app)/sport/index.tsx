import { addDays, startOfWeek, weekDates } from '@tandem/domain';
import { comparePeriod } from '@tandem/training-engine';
import { Button, Card, EmptyState, ProvenanceBadge, Text } from '@tandem/ui';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { HeroPill } from '@/components/HeroParts';
import { HeroScreen } from '@/components/HeroScreen';

import { SportCoachCard } from '@/features/coach/SportCoachCard';
import {
  ActivityItem,
  PlannedItem,
  QueryState,
  SectionCard,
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

  const weekLabel = weekOffset === 0 ? 'Cette semaine' : `Semaine du ${shortDate(start)}`;
  const isToday = day === ctx.today;

  return (
    <HeroScreen
      kicker={longDate(ctx.today).replace(/^./, (c) => c.toUpperCase())}
      title="Sport"
      actions={[
        { icon: 'settings', label: 'Paramètres sport', onPress: () => router.push('/sport/parametres') },
      ]}
      hero={
        <View className="flex-row items-center gap-s8">
          <HeroPill label="‹" a11y="Semaine précédente" onPress={() => setWeekOffset((w) => w - 1)} />
          <HeroPill
            label={weekLabel}
            a11y={weekOffset === 0 ? 'Cette semaine' : `${weekLabel}, revenir à cette semaine`}
            onPress={() => setWeekOffset(0)}
            disabled={weekOffset === 0}
            grow
          />
          <HeroPill label="›" a11y="Semaine suivante" onPress={() => setWeekOffset((w) => w + 1)} />
        </View>
      }
    >
      <QueryState query={planned} label="ton planning">
        {(plannedRows) => (
          <QueryState query={activities} label="tes activités">
            {(activityRows) => {
              const cmp = comparePeriod(dates, plannedRows, activityRows, ctx.today);
              const dayCmp = cmp.days.find((d) => d.date === day);
              const dayPlanned = plannedRows.filter((p) => p.scheduled_on === day);
              const dayDone = activityRows.filter((a) => a.local_date === day);
              // Chiffres du jour choisi, pas de la semaine (demande de Remi du 11/12/2026).
              const today = comparePeriod([day], plannedRows, activityRows, ctx.today);
              const todo = dayPlanned.filter((p) => p.status !== 'cancelled' && p.status !== 'replaced');
              const linked = new Set(dayDone.map((a) => a.planned_session_id).filter(Boolean));
              const sessionValue =
                todo.length === 0
                  ? 'Repos'
                  : todo.length === 1
                    ? (todo[0]?.title ?? sportLabels[todo[0]?.sport ?? 'running'])
                    : `${today.completedCount} / ${todo.length}`;
              const sessionCaption =
                todo.length === 0
                  ? null
                  : todo.length === 1
                    ? todo[0]?.status === 'completed' || linked.has(todo[0]?.id ?? '')
                      ? 'Réalisée'
                      : today.missedCount > 0
                        ? 'Non réalisée'
                        : 'À faire'
                    : 'réalisées';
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
                    <Text variant="heading">
                      {isToday ? 'Aujourd’hui' : longDate(day).replace(/^./, (c) => c.toUpperCase())}
                    </Text>
                    <View className="flex-row flex-wrap gap-s8">
                      <Stat
                        label={todo.length > 1 ? 'Séances prévues' : 'Séance prévue'}
                        value={sessionValue}
                        {...(sessionCaption ? { note: sessionCaption } : {})}
                      />
                      <Stat
                        label="Temps d’entraînement"
                        value={today.doneMinutes > 0 ? durationText(today.doneMinutes * 60) : '—'}
                      />
                      <Stat label="Hors programme" value={String(today.unplannedCount)} />
                    </View>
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

    </HeroScreen>
  );
}
