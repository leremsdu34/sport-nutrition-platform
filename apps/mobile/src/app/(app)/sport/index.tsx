import { addDays, startOfWeek, weekDates } from '@tandem/domain';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { HeroScreen } from '@/components/HeroScreen';
import { SportCoachCard } from '@/features/coach/SportCoachCard';
import { LatestSessionAnalysis } from '@/features/coach/sessionAnalysis';
import { ActivityItem, QueryState } from '@/features/sport/components';
import { DayHeroCard, DayStat, HeroWeek, UpcomingCard } from '@/features/sport/SportDay';
import { durationText } from '@/features/sport/format';
import { useActivities, usePlanned, useSportContext } from '@/features/sport/hooks';
import { longDate } from '@/features/sport/labels';

/**
 * Sport : séance du jour en vedette (proposition A choisie par Remi le 11/12/2026). En-tête :
 * la semaine et la séance du jour choisi ; dessous, les chiffres du jour (pas de la semaine),
 * les prochaines séances et le coach entraînement en grande conversation. Pas d'alimentation
 * dans cet onglet ; calendrier, historique, records et exercices sont derrière la roue crantée.
 */
export default function SportScreen() {
  const ctx = useSportContext();
  const router = useRouter();
  const [weekOffset, setWeekOffset] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);

  const start = addDays(startOfWeek(ctx.today, ctx.weekStartsOn), weekOffset * 7);
  const dates = weekDates(start);
  const end = dates[6] as string;
  const day =
    selected && dates.includes(selected) ? selected : dates.includes(ctx.today) ? ctx.today : start;
  // La semaine affichée et les deux suivantes, pour « Prochaines séances ».
  const planned = usePlanned(start, addDays(end, 14));
  const activities = useActivities({ from: start, to: end });

  const plannedRows = planned.data ?? [];
  const activityRows = activities.data ?? [];
  const dayDone = activityRows.filter((a) => a.local_date === day);
  const doneSeconds = dayDone.reduce((t, a) => t + a.duration_s, 0);
  const unplanned = dayDone.filter((a) => a.planned_session_id == null).length;
  const isToday = day === ctx.today;
  const moveWeek = (n: number) => {
    setWeekOffset((w) => w + n);
    setSelected(null);
  };
  // Un toucher sur la date de l'en-tête ramène à aujourd'hui (demande de Remi, 15/12/2026).
  const backToToday = () => {
    setWeekOffset(0);
    setSelected(null);
  };

  return (
    <HeroScreen
      kicker={longDate(ctx.today).replace(/^./, (c) => c.toUpperCase())}
      onKickerPress={backToToday}
      kickerHint="Revenir au jour actuel"
      title="Sport"
      actions={[
        {
          icon: 'settings',
          label: 'Paramètres sport',
          onPress: () => router.push('/sport/parametres'),
        },
      ]}
      hero={
        <View className="gap-s16">
          <HeroWeek
            dates={dates}
            today={ctx.today}
            selected={day}
            onSelect={setSelected}
            planned={plannedRows}
            activities={activityRows}
            onPrev={() => moveWeek(-1)}
            onNext={() => moveWeek(1)}
          />
          {planned.data && activities.data ? (
            <DayHeroCard
              date={day}
              today={ctx.today}
              planned={plannedRows}
              activities={activityRows}
            />
          ) : null}
        </View>
      }
    >
      <QueryState query={planned} label="ton planning">
        {() => (
          <QueryState query={activities} label="tes activités">
            {() => (
              <View className="gap-s12 md:flex-row md:items-start">
                <View className="gap-s12 md:flex-[3]">
                  {/* Bilan du coach sur la dernière séance enregistrée (PR 52). */}
                  <LatestSessionAnalysis />
                  <View className="flex-row gap-s8">
                    <DayStat
                      label={isToday ? 'Temps aujourd’hui' : 'Temps ce jour-là'}
                      value={doneSeconds ? durationText(doneSeconds) : '—'}
                    />
                    <DayStat label="Hors programme" value={String(unplanned)} />
                  </View>
                  {dayDone.map((a) => (
                    <ActivityItem key={a.id} activity={a} units={ctx.units} />
                  ))}
                  <UpcomingCard after={day} planned={plannedRows} />
                </View>
                <View className="md:flex-[2]">
                  <SportCoachCard large />
                </View>
              </View>
            )}
          </QueryState>
        )}
      </QueryState>
    </HeroScreen>
  );
}
