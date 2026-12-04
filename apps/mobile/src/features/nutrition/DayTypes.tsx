import type { DayTypeRow } from '@tandem/api-client';
import type { CarbLevel } from '@tandem/domain';
import { Button, ChoiceChip, Text } from '@tandem/ui';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { ErrorText } from '@/features/sport/components';

import { useDayTypes, useNutritionMutation, usePlan } from './hooks';
import { carbLevelShort } from './labels';
import { dayTypeFor } from './model';

/** Libellé court du niveau de glucides, pour une case de semaine ou de calendrier. */
export const carbLevelTag: Record<CarbLevel, string> = {
  high: 'HIGH',
  moderate: 'MOD',
  low: 'LOW',
};

/** Nom du type de journée, avec son niveau de glucides s'il ne le dit pas déjà. */
export function dayTypeLabel(t: { name: string; carb_level: CarbLevel | null }): string {
  if (!t.carb_level) return t.name;
  const level = carbLevelShort[t.carb_level];
  return t.name.trim().toUpperCase() === level ? t.name : `${t.name} · ${level}`;
}

/**
 * Type de journée (carb cycling) de chaque date d'une période : celui inscrit au plan
 * alimentaire, sinon le type par défaut. Les jours affichent ainsi HIGH / MODERATE / LOW
 * dans la semaine sportive et le calendrier.
 */
export function useDayTypesByDate(from: string, to: string) {
  const plan = usePlan(from, to);
  const types = useDayTypes();
  const byDate = useMemo(() => {
    const out = new Map<string, { type: DayTypeRow | null; fromPlan: boolean }>();
    if (!types.data) return out;
    for (const p of plan.data ?? []) {
      out.set(p.day.local_date, dayTypeFor(p.day.day_type_id, types.data));
    }
    return out;
  }, [plan.data, types.data]);
  const levels = useMemo(() => {
    const out: Record<string, CarbLevel | null> = {};
    for (const [date, v] of byDate) out[date] = v.fromPlan ? (v.type?.carb_level ?? null) : null;
    return out;
  }, [byDate]);
  const list = types.data ?? [];
  /** Type effectif d'une date (inscrit, sinon par défaut). */
  const at = (date: string) => byDate.get(date) ?? dayTypeFor(null, list);
  return { at, levels, types: list, ready: !!types.data && !!plan.data };
}

/**
 * Type de journée d'une date, modifiable sur place (même enregistrement que l'écran
 * Alimentation). Le coach sportif peut aussi le programmer avec les séances.
 */
export function DayTypePicker({
  date,
  current,
  fromPlan,
  types,
}: {
  date: string;
  current: DayTypeRow | null;
  fromPlan: boolean;
  types: readonly DayTypeRow[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const setType = useNutritionMutation((s, id: string | null) => s.setPlanDayType(date, id));
  if (!types.length) {
    return (
      <Button
        label="Créer mes types de journée"
        variant="outline"
        size={36}
        onPress={() => router.push('/nutrition/journees')}
      />
    );
  }
  return (
    <View className="gap-s8">
      <View className="flex-row flex-wrap items-center justify-between gap-s8">
        <Text variant="body" className="shrink">
          Type de journée :{' '}
          <Text variant="body" className="font-semibold">
            {current ? dayTypeLabel(current) : 'aucun'}
          </Text>
          {current && !fromPlan ? ' (par défaut)' : ''}
        </Text>
        <Button
          label={open ? 'Fermer' : 'Changer'}
          variant="outline"
          size={36}
          accessibilityLabel={
            open ? 'Fermer le choix du type de journée' : 'Changer le type de journée'
          }
          onPress={() => setOpen(!open)}
        />
      </View>
      {open ? (
        <View className="flex-row flex-wrap gap-s8">
          {types.map((t) => (
            <ChoiceChip
              key={t.id}
              label={dayTypeLabel(t)}
              selected={fromPlan && current?.id === t.id}
              disabled={setType.isPending}
              onPress={() => {
                setType.mutate(t.id);
                setOpen(false);
              }}
            />
          ))}
          {fromPlan ? (
            <ChoiceChip
              label="Type par défaut"
              selected={false}
              disabled={setType.isPending}
              onPress={() => {
                setType.mutate(null);
                setOpen(false);
              }}
            />
          ) : null}
        </View>
      ) : null}
      <ErrorText message={setType.isError ? 'L’enregistrement a échoué. Réessaie.' : null} />
    </View>
  );
}
