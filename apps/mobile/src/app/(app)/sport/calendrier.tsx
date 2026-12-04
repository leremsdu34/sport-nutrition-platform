import { monthGrid } from '@tandem/domain';
import { comparePeriod } from '@tandem/training-engine';
import { Button, EmptyState, Text } from '@tandem/ui';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import {
  ActivityItem,
  PlannedItem,
  QueryState,
  SectionCard,
  SportScreen,
  WeekLegend,
} from '@/features/sport/components';
import { carbLevelTag, DayTypePicker, useDayTypesByDate } from '@/features/nutrition/DayTypes';
import { useActivities, usePlanned, useSportContext } from '@/features/sport/hooks';
import { dayLabels, longDate, monthLabel } from '@/features/sport/labels';

const shiftMonth = (month: string, n: number) => {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
};

/** Calendrier mensuel (cahier § 5.4) : prévu, réalisé, non réalisé ; un jour → ses séances. */
export default function CalendarScreen() {
  const ctx = useSportContext();
  const router = useRouter();
  const [month, setMonth] = useState(ctx.today.slice(0, 7));
  const [selected, setSelected] = useState(ctx.today);
  const grid = monthGrid(month, ctx.weekStartsOn);
  const from = grid[0] as string;
  const to = grid.at(-1) as string;
  const planned = usePlanned(from, to);
  const activities = useActivities({ from, to });
  const dayTypes = useDayTypesByDate(from, to);
  const headers = grid.slice(0, 7).map((d) => {
    const wd = new Date(`${d}T00:00:00Z`).getUTCDay() || 7;
    return dayLabels[wd as keyof typeof dayLabels];
  });

  return (
    <SportScreen title="Calendrier">
      <View className="flex-row items-center justify-between">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Mois précédent"
          onPress={() => setMonth((m) => shiftMonth(m, -1))}
          className="min-h-touch min-w-touch items-center justify-center"
        >
          <Text variant="heading">‹</Text>
        </Pressable>
        <Text variant="heading" accessibilityRole="header">
          {monthLabel(month)}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Mois suivant"
          onPress={() => setMonth((m) => shiftMonth(m, 1))}
          className="min-h-touch min-w-touch items-center justify-center"
        >
          <Text variant="heading">›</Text>
        </Pressable>
      </View>

      <QueryState query={planned} label="ton planning">
        {(p) => (
          <QueryState query={activities} label="tes activités">
            {(a) => {
              const cmp = comparePeriod(grid, p, a, ctx.today);
              const day = cmp.days.find((d) => d.date === selected);
              return (
                <>
                  <View className="gap-s4">
                    <View className="flex-row gap-s4">
                      {headers.map((h) => (
                        <Text key={h} variant="label" className="flex-1 text-center">
                          {h}
                        </Text>
                      ))}
                    </View>
                    {Array.from({ length: grid.length / 7 }, (_, w) => (
                      <View key={w} className="flex-row gap-s4">
                        {cmp.days.slice(w * 7, w * 7 + 7).map((d) => {
                          const inMonth = d.date.startsWith(month);
                          const open = d.planned.filter(
                            (x) =>
                              x.status === 'planned' &&
                              !d.done.some((y) => y.planned_session_id === x.id),
                          );
                          const level = dayTypes.levels[d.date];
                          return (
                            <Pressable
                              key={d.date}
                              accessibilityRole="button"
                              accessibilityState={{ selected: d.date === selected }}
                              accessibilityLabel={`${longDate(d.date)}, ${d.done.length} réalisée(s), ${open.length} prévue(s)${level ? `, journée ${carbLevelTag[level]}` : ''}`}
                              onPress={() => setSelected(d.date)}
                              className={`min-h-[52px] flex-1 items-center gap-s4 rounded-badge py-s4 ${
                                d.date === selected ? 'bg-sport/15' : 'bg-surface'
                              } ${d.date === ctx.today ? 'border-2 border-sport' : ''} ${inMonth ? '' : 'opacity-40'}`}
                            >
                              <Text variant="caption">{Number(d.date.slice(8, 10))}</Text>
                              <View className="flex-row gap-[2px]">
                                {d.done.slice(0, 2).map((x) => (
                                  <View
                                    key={x.id}
                                    className="h-[6px] w-[6px] rounded-pill bg-sport"
                                  />
                                ))}
                                {open.slice(0, 2).map((x) => (
                                  <View
                                    key={x.id}
                                    className={`h-[6px] w-[6px] rounded-pill border ${d.missed.includes(x) ? 'border-warn' : 'border-sport'}`}
                                  />
                                ))}
                              </View>
                              <Text
                                className="text-[9px] font-bold leading-[11px] text-nutrition"
                                numberOfLines={1}
                              >
                                {level ? carbLevelTag[level] : ' '}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    ))}
                  </View>
                  <WeekLegend />

                  <SectionCard title={longDate(selected)}>
                    {dayTypes.ready ? (
                      <DayTypePicker
                        date={selected}
                        current={dayTypes.at(selected).type}
                        fromPlan={dayTypes.at(selected).fromPlan}
                        types={dayTypes.types}
                      />
                    ) : null}
                    {day && day.planned.length + day.done.length === 0 ? (
                      <EmptyState title="Rien ce jour-là" />
                    ) : null}
                    {p
                      .filter(
                        (x) =>
                          x.scheduled_on === selected &&
                          x.status !== 'replaced' &&
                          !a.some((y) => y.planned_session_id === x.id),
                      )
                      .map((x) => (
                        <PlannedItem
                          key={x.id}
                          session={x}
                          missed={day?.missed.some((m) => m.id === x.id) ?? false}
                        />
                      ))}
                    {a
                      .filter((x) => x.local_date === selected)
                      .map((x) => (
                        <ActivityItem key={x.id} activity={x} units={ctx.units} />
                      ))}
                    <View className="gap-s8 md:flex-row">
                      <Button
                        className="flex-1"
                        label="Programmer ce jour"
                        onPress={() =>
                          router.push({ pathname: '/sport/seance', params: { date: selected } })
                        }
                      />
                      {selected <= ctx.today ? (
                        <Button
                          className="flex-1"
                          variant="secondary"
                          label="Ajouter une activité"
                          onPress={() =>
                            router.push({ pathname: '/sport/saisie', params: { date: selected } })
                          }
                        />
                      ) : null}
                    </View>
                  </SectionCard>
                  <Text variant="caption">
                    Ce mois : {cmp.completedCount} séance(s) prévue(s) réalisée(s),{' '}
                    {cmp.missedCount} non réalisée(s), {cmp.cancelledCount} annulée(s),{' '}
                    {cmp.unplannedCount} activité(s) hors programme.
                  </Text>
                </>
              );
            }}
          </QueryState>
        )}
      </QueryState>
    </SportScreen>
  );
}
