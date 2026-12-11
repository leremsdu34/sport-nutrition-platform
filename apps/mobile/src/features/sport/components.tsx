import type { ActivityRow, PlannedSessionRow } from '@tandem/api-client';
import type { UnitSystem } from '@tandem/domain';
import type { DayComparison } from '@tandem/training-engine';
import {
  Card,
  Chip,
  ChoiceChip,
  ErrorState,
  ProvenanceBadge,
  Text,
  type Provenance,
} from '@tandem/ui';
import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { ConfigMissing } from '@/components/ConfigMissing';
import { Screen, useHasTopBar } from '@/components/Screen';
import { TextField } from '@/components/TextField';
import { supabase } from '@/lib/supabase';

import { distanceText, durationText, paceText } from './format';
import {
  dayLabels,
  isoToFr,
  runningTypeLabels,
  shortDate,
  sportLabels,
  statusLabels,
  strengthFormatLabels,
  tennisTypeLabels,
} from './labels';

/** Écran de la rubrique Sport : titre, introduction, configuration manquante. */
export function SportScreen({
  title,
  intro,
  titleRight,
  children,
}: {
  title: string;
  intro?: string;
  /** Élément collé à droite du titre (ex. émoticône du repas). */
  titleRight?: ReactNode;
  children: ReactNode;
}) {
  const hasTopBar = useHasTopBar();
  return (
    <Screen>
      {hasTopBar ? null : titleRight ? (
        <View className="flex-row items-center gap-s8">
          <Text variant="title" accessibilityRole="header" className="shrink">
            {title}
          </Text>
          {titleRight}
        </View>
      ) : (
        <Text variant="title" accessibilityRole="header">
          {title}
        </Text>
      )}
      {intro ? <Text variant="secondary">{intro}</Text> : null}
      {supabase ? children : <ConfigMissing />}
    </Screen>
  );
}

/** Chargement / erreur d'une requête, puis contenu. */
export function QueryState<T>({
  query,
  label,
  children,
}: {
  query: { isPending: boolean; isError: boolean; data: T | undefined; refetch: () => unknown };
  label: string;
  children: (data: T) => ReactNode;
}) {
  if (query.isPending) return <ActivityIndicator accessibilityLabel={`Chargement : ${label}`} />;
  if (query.isError || query.data === undefined)
    return (
      <Card>
        <ErrorState
          message={`Impossible de charger ${label}.`}
          onRetry={() => void query.refetch()}
        />
      </Card>
    );
  return <>{children(query.data)}</>;
}

export function SectionCard({
  title,
  hint,
  children,
  right,
}: {
  title: string;
  hint?: string;
  children?: ReactNode;
  right?: ReactNode;
}) {
  return (
    <Card className="gap-s12">
      <View className="flex-row items-start justify-between gap-s8">
        <View className="flex-1 gap-s4">
          <Text variant="card-title" accessibilityRole="header">
            {title}
          </Text>
          {hint ? <Text variant="caption">{hint}</Text> : null}
        </View>
        {right}
      </View>
      {children}
    </Card>
  );
}

/** Bande semaine (spec Phase 1) : 7 jours, repères prévu / réalisé, jour courant. */
export function WeekStrip({
  days,
  today,
  selected,
  onSelect,
  levels,
}: {
  days: DayComparison[];
  today: string;
  selected: string;
  onSelect: (date: string) => void;
  /** Type de journée inscrit (HIGH / MOD / LOW), affiché sous les séances. */
  levels?: Readonly<Record<string, string | null>>;
}) {
  return (
    <View className="flex-row gap-s4">
      {days.map((d) => {
        const wd = new Date(`${d.date}T00:00:00Z`).getUTCDay() || 7;
        const isSel = d.date === selected;
        const isToday = d.date === today;
        const doneCount = d.done.length;
        const open = d.planned.filter(
          (p) => p.status === 'planned' && !d.done.some((a) => a.planned_session_id === p.id),
        );
        const label = [
          dayLabels[wd as keyof typeof dayLabels],
          shortDate(d.date),
          isToday ? 'aujourd’hui' : null,
          doneCount ? `${doneCount} réalisée${doneCount > 1 ? 's' : ''}` : null,
          open.length ? `${open.length} prévue${open.length > 1 ? 's' : ''}` : null,
          d.missed.length ? `${d.missed.length} manquée${d.missed.length > 1 ? 's' : ''}` : null,
          levels?.[d.date] ? `journée ${levels[d.date]}` : null,
        ]
          .filter(Boolean)
          .join(', ');
        return (
          <Pressable
            key={d.date}
            accessibilityRole="button"
            accessibilityState={{ selected: isSel }}
            accessibilityLabel={label}
            onPress={() => onSelect(d.date)}
            className={`min-h-[64px] flex-1 items-center gap-[2px] rounded-control py-s8 ${
              isSel
                ? 'border border-ink bg-ink'
                : isToday
                  ? 'border-2 border-sport bg-surface'
                  : 'border border-line bg-surface'
            } active:opacity-80`}
          >
            {/* Maquettes : jour affiché en encre pleine, chiffres en gras. */}
            <Text variant="caption" className={`text-[12px] ${isSel ? 'text-bg' : 'text-ink'}`}>
              {dayLabels[wd as keyof typeof dayLabels]}
            </Text>
            <Text
              className={`font-bold text-[17px] leading-[22px] ${isSel ? 'text-bg' : 'text-ink'}`}
            >
              {d.date.slice(8, 10).replace(/^0/, '')}
            </Text>
            <View className="h-[8px] flex-row gap-[3px]">
              {d.done.slice(0, 3).map((a) => (
                <View
                  key={a.id}
                  className={`h-[8px] w-[8px] rounded-pill ${isSel ? 'bg-bg' : 'bg-sport'}`}
                />
              ))}
              {open.slice(0, 3).map((p) => (
                <View
                  key={p.id}
                  className={`h-[8px] w-[8px] rounded-pill border-2 ${
                    d.missed.includes(p) ? 'border-warn' : isSel ? 'border-bg' : 'border-sport'
                  }`}
                />
              ))}
            </View>
            {levels ? (
              <Text
                className={`text-[10px] font-bold leading-[12px] ${isSel ? 'text-bg' : 'text-nutrition'}`}
                numberOfLines={1}
              >
                {levels[d.date] ?? ' '}
              </Text>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

export function WeekLegend() {
  return (
    <View className="flex-row flex-wrap gap-s12" accessibilityElementsHidden>
      <Legend dot="bg-sport" label="Réalisée" />
      <Legend dot="border-2 border-sport" label="Prévue" />
      <Legend dot="border-2 border-warn" label="Non réalisée" />
    </View>
  );
}
function Legend({ dot, label }: { dot: string; label: string }) {
  return (
    <View className="flex-row items-center gap-s4">
      <View className={`h-[8px] w-[8px] rounded-pill ${dot}`} />
      <Text variant="caption">{label}</Text>
    </View>
  );
}

export function sessionTypeLabel(s: {
  running_type: string | null;
  strength_format: string | null;
  tennis_type: string | null;
}): string | null {
  if (s.running_type) return runningTypeLabels[s.running_type as keyof typeof runningTypeLabels];
  if (s.strength_format)
    return strengthFormatLabels[s.strength_format as keyof typeof strengthFormatLabels];
  if (s.tennis_type) return tennisTypeLabels[s.tennis_type as keyof typeof tennisTypeLabels];
  return null;
}

/** Ligne d'activité réalisée. */
export function ActivityItem({
  activity: a,
  units,
  showDate = false,
}: {
  activity: ActivityRow;
  units: UnitSystem;
  showDate?: boolean;
}) {
  const router = useRouter();
  const type = sessionTypeLabel(a);
  const parts = [
    showDate ? shortDate(a.local_date) : null,
    durationText(a.duration_s),
    a.distance_m ? distanceText(a.distance_m, units) : null,
    a.sport === 'running' ? paceText(a.distance_m, a.duration_s, units) : null,
    a.rpe ? `RPE ${a.rpe}` : null,
  ].filter(Boolean);
  const title = a.title ?? type ?? sportLabels[a.sport];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${sportLabels[a.sport]}, ${title}, ${parts.join(', ')}`}
      onPress={() => router.push({ pathname: '/sport/activite/[id]', params: { id: a.id } })}
      className="min-h-touch flex-row items-center gap-s12 rounded-card border border-line bg-surface p-s12 active:opacity-80"
    >
      <View className="h-[10px] w-[10px] rounded-pill bg-sport" />
      <View className="flex-1 gap-s4">
        <Text variant="heading">{title}</Text>
        <Text variant="caption">
          {sportLabels[a.sport]} · {parts.join(' · ')}
        </Text>
      </View>
      {a.planned_session_id ? <Chip label="Prévue, réalisée" variant="nutrition" /> : null}
      <Text variant="heading" className="text-ink-2" accessibilityElementsHidden>
        ›
      </Text>
    </Pressable>
  );
}

/** Ligne de séance prévue. */
export function PlannedItem({
  session: p,
  missed,
}: {
  session: PlannedSessionRow;
  missed?: boolean;
}) {
  const router = useRouter();
  const type = sessionTypeLabel(p);
  const status = missed ? 'Non réalisée' : statusLabels[p.status];
  const parts = [
    p.start_time ? p.start_time.slice(0, 5) : null,
    p.planned_duration_min ? `${p.planned_duration_min} min` : null,
    type,
  ].filter(Boolean);
  const inactive = p.status === 'cancelled' || p.status === 'replaced';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Séance prévue, ${sportLabels[p.sport]}, ${p.title ?? ''}, ${parts.join(', ')}, ${status}`}
      onPress={() => router.push({ pathname: '/sport/prevue/[id]', params: { id: p.id } })}
      className={`min-h-touch flex-row items-center gap-s12 rounded-card border border-dashed p-s12 active:opacity-80 ${
        missed ? 'border-warn' : 'border-sport'
      } ${inactive ? 'opacity-60' : ''}`}
    >
      <View
        className={`h-[10px] w-[10px] rounded-pill border-2 ${missed ? 'border-warn' : 'border-sport'}`}
      />
      <View className="flex-1 gap-s4">
        <Text variant="heading" className={inactive ? 'line-through' : ''}>
          {p.title ?? type ?? sportLabels[p.sport]}
        </Text>
        <Text variant="caption">
          {sportLabels[p.sport]}
          {parts.length ? ` · ${parts.join(' · ')}` : ''}
        </Text>
      </View>
      <Chip label={status} variant={p.status === 'completed' ? 'nutrition' : 'neutral'} />
    </Pressable>
  );
}

/** Indicateur chiffré avec sa provenance (cahier § 3.3). */
export function Stat({
  label,
  value,
  provenance,
  source,
  note,
}: {
  label: string;
  value: string;
  /** Précision sous la valeur (ex. « Réalisée »). */
  note?: string;
  provenance?: Provenance;
  source?: string;
}) {
  return (
    <View className="min-w-[140px] flex-1 gap-s4 rounded-control bg-surface-2 p-s12">
      <Text variant="caption">{label}</Text>
      <Text className="font-display text-[22px] leading-[26px]">{value}</Text>
      {note ? <Text variant="caption">{note}</Text> : null}
      {provenance ? <ProvenanceBadge kind={provenance} {...(source ? { source } : {})} /> : null}
    </View>
  );
}

/** Histogramme simple et accessible (valeurs relatives au maximum de la série). */
export function BarChart({
  data,
  format,
  label,
  tone = 'sport',
}: {
  data: { key: string; label: string; value: number; partial?: boolean }[];
  format: (v: number) => string;
  label: string;
  tone?: 'sport' | 'recovery' | 'nutrition';
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const bar = {
    sport: { full: 'bg-sport', partial: 'bg-sport/40' },
    recovery: { full: 'bg-recovery', partial: 'bg-recovery/40' },
    nutrition: { full: 'bg-nutrition', partial: 'bg-nutrition/40' },
  }[tone];
  return (
    <View
      accessible
      accessibilityLabel={`${label} : ${data.map((d) => `${d.label} ${format(d.value)}`).join(', ')}`}
      className="gap-s8"
    >
      <View className="h-[120px] flex-row items-end gap-s4">
        {data.map((d) => (
          <View key={d.key} className="h-full flex-1 justify-end">
            <View
              className={`w-full rounded-t-badge ${d.partial ? bar.partial : bar.full}`}
              style={{ height: `${Math.max(d.value > 0 ? 4 : 0, (d.value / max) * 100)}%` }}
            />
          </View>
        ))}
      </View>
      <View className="flex-row gap-s4">
        {data.map((d) => (
          <Text key={d.key} variant="label" className="flex-1 text-center" numberOfLines={1}>
            {d.label}
          </Text>
        ))}
      </View>
    </View>
  );
}

/** Choix d'une valeur sur une échelle (RPE, fatigue). */
export function ScaleField({
  label,
  min,
  max,
  value,
  onChange,
  labels,
}: {
  label: string;
  min: number;
  max: number;
  value: number | null;
  onChange: (v: number | null) => void;
  labels?: Record<number, string>;
}) {
  const values = Array.from({ length: max - min + 1 }, (_, i) => min + i);
  return (
    <View className="gap-s8">
      <Text variant="caption">
        {label}
        {value != null && labels?.[value] ? ` : ${labels[value]}` : ''}
      </Text>
      <View className="flex-row flex-wrap gap-s8">
        {values.map((v) => (
          <ChoiceChip
            key={v}
            label={String(v)}
            selected={value === v}
            onPress={() => onChange(value === v ? null : v)}
          />
        ))}
      </View>
    </View>
  );
}

/** Date JJ/MM/AAAA avec raccourcis. */
export function DateField({
  label,
  value,
  onChange,
  shortcuts,
  error,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  shortcuts: { label: string; iso: string }[];
  error?: string | undefined;
}) {
  return (
    <View className="gap-s8">
      <TextField
        label={label}
        value={value}
        onChangeText={onChange}
        placeholder="JJ/MM/AAAA"
        keyboardType="numbers-and-punctuation"
        error={error}
      />
      <View className="flex-row flex-wrap gap-s8">
        {shortcuts.map((s) => (
          <ChoiceChip
            key={s.iso}
            label={s.label}
            selected={value === isoToFr(s.iso)}
            onPress={() => onChange(isoToFr(s.iso))}
          />
        ))}
      </View>
    </View>
  );
}

/** Champs côte à côte au-delà de 560 px. */
export function Row({ children }: { children: ReactNode }) {
  return <View className="gap-s12 md:flex-row">{children}</View>;
}
export function Col({ children }: { children: ReactNode }) {
  return <View className="flex-1">{children}</View>;
}

export function ErrorText({ message }: { message: string | null | undefined }) {
  if (!message) return null;
  return (
    <Text variant="caption" className="text-error" accessibilityRole="alert">
      {message}
    </Text>
  );
}
