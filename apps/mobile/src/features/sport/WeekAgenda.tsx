import type { ActivityRow, PlannedSessionRow } from '@tandem/api-client';
import type { UnitSystem } from '@tandem/domain';
import { Button, Chip, Text } from '@tandem/ui';
import { useRouter } from 'expo-router';
import { Pressable, View } from 'react-native';

import { ActivityItem, PlannedItem } from '@/features/sport/components';
import { durationText } from '@/features/sport/format';
import { dayLabels, sportLabels } from '@/features/sport/labels';

/** Séances encore au programme d'un jour : ni annulées, ni remplacées, ni déjà réalisées. */
export function openPlanned(planned: readonly PlannedSessionRow[], done: readonly ActivityRow[]) {
  return planned.filter(
    (p) =>
      p.status !== 'replaced' &&
      p.status !== 'cancelled' &&
      p.status !== 'completed' &&
      !done.some((a) => a.planned_session_id === p.id),
  );
}

/**
 * Agenda de la semaine (proposition B choisie par Remi le 11/12/2026) : les 7 jours en liste,
 * le jour choisi déplié avec ses séances et ses actions, les autres en une ligne. Une séance
 * se valide par la synchronisation (Health Connect), pas par un bouton.
 */
export function WeekAgenda({
  dates,
  today,
  selected,
  onSelect,
  planned,
  activities,
  units,
}: {
  dates: readonly string[];
  today: string;
  selected: string;
  onSelect: (date: string) => void;
  planned: readonly PlannedSessionRow[];
  activities: readonly ActivityRow[];
  units: UnitSystem;
}) {
  const router = useRouter();
  return (
    <View className="rounded-card bg-surface px-s16 py-s4">
      {dates.map((date, i) => {
        const wd = (new Date(`${date}T00:00:00Z`).getUTCDay() || 7) as keyof typeof dayLabels;
        const done = activities.filter((a) => a.local_date === date);
        const open = openPlanned(
          planned.filter((p) => p.scheduled_on === date),
          done,
        );
        const isSel = date === selected;
        const isToday = date === today;
        const past = date < today;
        const day = (
          <View className="w-[40px] items-center">
            <Text variant="caption" className={isToday ? 'font-bold text-energy' : ''}>
              {dayLabels[wd]}
            </Text>
            <Text
              className={`font-display text-[20px] leading-[24px] ${isToday ? 'text-energy' : 'text-ink'}`}
            >
              {Number(date.slice(8))}
            </Text>
          </View>
        );
        if (isSel)
          return (
            <View
              key={date}
              className={`-mx-s16 flex-row gap-s12 rounded-card bg-surface-2 px-s16 py-s12 ${i > 0 ? 'mt-s4' : ''}`}
            >
              {day}
              <View className="flex-1 gap-s8">
                {open.length === 0 && done.length === 0 ? (
                  <Text variant="secondary">Repos</Text>
                ) : null}
                {open.map((p) => (
                  <PlannedItem key={p.id} session={p} missed={past && p.status === 'planned'} />
                ))}
                {done.map((a) => (
                  <ActivityItem key={a.id} activity={a} units={units} />
                ))}
                <View className="flex-row gap-s8">
                  <Button
                    className="flex-1"
                    size={36}
                    label="Ajouter"
                    accessibilityLabel="Ajouter une activité"
                    onPress={() => router.push({ pathname: '/sport/saisie', params: { date } })}
                  />
                  <Button
                    className="flex-1"
                    size={36}
                    variant="outline"
                    label="Programmer"
                    accessibilityLabel="Programmer une séance"
                    onPress={() => router.push({ pathname: '/sport/seance', params: { date } })}
                  />
                </View>
              </View>
            </View>
          );
        const lines = [
          ...done.map((a) => ({
            key: a.id,
            title: a.title ?? sportLabels[a.sport],
            detail: [durationText(a.duration_s), a.planned_session_id ? null : 'hors programme']
              .filter(Boolean)
              .join(' · '),
            chip: 'Fait',
          })),
          ...open.map((p) => ({
            key: p.id,
            title: p.title ?? sportLabels[p.sport],
            detail: [
              p.start_time ? p.start_time.slice(0, 5) : null,
              p.planned_duration_min ? durationText(p.planned_duration_min * 60) : null,
            ]
              .filter(Boolean)
              .join(' · '),
            chip: past && p.status === 'planned' ? 'Non réalisée' : null,
          })),
        ];
        return (
          <Pressable
            key={date}
            accessibilityRole="button"
            accessibilityLabel={`${dayLabels[wd]} ${Number(date.slice(8))}${isToday ? ', aujourd’hui' : ''} : ${
              lines.length
                ? lines.map((l) => `${l.title}${l.chip ? `, ${l.chip}` : ''}`).join(' ; ')
                : 'repos'
            }`}
            onPress={() => onSelect(date)}
            className={`flex-row gap-s12 py-s12 active:opacity-70 ${
              i < dates.length - 1 && dates[i + 1] !== selected ? 'border-b border-line' : ''
            } ${past ? 'opacity-70' : ''}`}
          >
            {day}
            <View className="flex-1 justify-center gap-s4">
              {lines.length === 0 ? <Text variant="caption">Repos</Text> : null}
              {lines.map((l) => (
                <View key={l.key} className="flex-row items-center gap-s8">
                  <View className="flex-1">
                    <Text variant="heading" numberOfLines={1}>
                      {l.title}
                    </Text>
                    {l.detail ? <Text variant="caption">{l.detail}</Text> : null}
                  </View>
                  {l.chip ? (
                    <Chip label={l.chip} variant={l.chip === 'Fait' ? 'nutrition' : 'neutral'} />
                  ) : null}
                </View>
              ))}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}
