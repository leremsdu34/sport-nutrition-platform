import { addDays, startOfWeek, weekDates } from '@tandem/domain';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { HeroPill, HeroStat } from '@/components/HeroParts';
import { HeroScreen } from '@/components/HeroScreen';

import { SportCoachCard } from '@/features/coach/SportCoachCard';
import { openPlanned, WeekAgenda } from '@/features/sport/WeekAgenda';
import { QueryState } from '@/features/sport/components';
import { durationText } from '@/features/sport/format';
import { useActivities, usePlanned, useSportContext } from '@/features/sport/hooks';
import { longDate, shortDate, sportLabels } from '@/features/sport/labels';

/**
 * Sport : agenda de la semaine (proposition B choisie par Remi le 11/12/2026), chiffres du jour
 * choisi dans l'en-tête, puis le coach entraînement en grande conversation.
 */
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
  const day =
    selected && dates.includes(selected) ? selected : dates.includes(ctx.today) ? ctx.today : start;

  const weekLabel = weekOffset === 0 ? 'Cette semaine' : `Semaine du ${shortDate(start)}`;
  const isToday = day === ctx.today;
  // Chiffres du jour choisi, pas de la semaine (demande de Remi du 11/12/2026).
  const dayDone = (activities.data ?? []).filter((a) => a.local_date === day);
  const dayOpen = openPlanned(
    (planned.data ?? []).filter((p) => p.scheduled_on === day),
    dayDone,
  );
  const first = dayOpen[0];
  const doneSeconds = dayDone.reduce((t, a) => t + a.duration_s, 0);
  const unplanned = dayDone.filter((a) => a.planned_session_id == null).length;
  const dayName = isToday ? 'Aujourd’hui' : longDate(day).replace(/^./, (c) => c.toUpperCase());

  return (
    <HeroScreen
      kicker={longDate(ctx.today).replace(/^./, (c) => c.toUpperCase())}
      title="Sport"
      actions={[
        {
          icon: 'settings',
          label: 'Paramètres sport',
          onPress: () => router.push('/sport/parametres'),
        },
      ]}
      hero={
        <View className="gap-s12">
          <View className="gap-s8 md:flex-row">
            <HeroStat
              label={dayName}
              value={
                first
                  ? (first.title ?? sportLabels[first.sport])
                  : dayDone.length
                    ? 'Fait'
                    : 'Repos'
              }
              note={
                first
                  ? [
                      first.planned_duration_min
                        ? durationText(first.planned_duration_min * 60)
                        : null,
                      first.start_time ? first.start_time.slice(0, 5) : null,
                      dayOpen.length > 1 ? `+${dayOpen.length - 1}` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'Séance prévue'
                  : 'Séance prévue'
              }
            />
            <View className="flex-row gap-s8 md:flex-[2]">
              <HeroStat
                label="Temps d’entraînement"
                value={doneSeconds ? durationText(doneSeconds) : '—'}
                note={isToday ? 'aujourd’hui' : 'ce jour-là'}
              />
              <HeroStat
                label="Hors programme"
                value={String(unplanned)}
                note={isToday ? 'aujourd’hui' : 'ce jour-là'}
              />
            </View>
          </View>
          <View className="flex-row items-center gap-s8">
            <HeroPill
              label="‹"
              a11y="Semaine précédente"
              onPress={() => setWeekOffset((w) => w - 1)}
            />
            <HeroPill
              label={weekLabel}
              a11y={weekOffset === 0 ? 'Cette semaine' : `${weekLabel}, revenir à cette semaine`}
              onPress={() => setWeekOffset(0)}
              disabled={weekOffset === 0}
              grow
            />
            <HeroPill
              label="›"
              a11y="Semaine suivante"
              onPress={() => setWeekOffset((w) => w + 1)}
            />
          </View>
        </View>
      }
    >
      <View className="gap-s12 md:flex-row md:items-start">
        <View className="md:flex-[3]">
          <QueryState query={planned} label="ton planning">
            {(plannedRows) => (
              <QueryState query={activities} label="tes activités">
                {(activityRows) => (
                  <WeekAgenda
                    dates={dates}
                    today={ctx.today}
                    selected={day}
                    onSelect={setSelected}
                    planned={plannedRows}
                    activities={activityRows}
                    units={ctx.units}
                  />
                )}
              </QueryState>
            )}
          </QueryState>
        </View>
        <View className="md:flex-[2]">
          <SportCoachCard large />
        </View>
      </View>
    </HeroScreen>
  );
}
