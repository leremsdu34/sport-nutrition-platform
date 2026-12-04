import {
  MICRONUTRIENTS,
  NUTRIENT_LABELS,
  NUTRIENT_UNITS,
  type FoodSourceCode,
  type NutrientValues,
} from '@tandem/domain';
import { displayValue, type TargetProgress } from '@tandem/nutrition-engine';
import { Chip, ProvenanceBadge, Text } from '@tandem/ui';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { sourceLabels } from './labels';

/** Couleur fixe de chaque macro (jetons macro-*), dans l'ordre des maquettes. */
const macroTone = {
  protein_g: 'bg-macro-protein',
  carbs_g: 'bg-macro-carbs',
  fat_g: 'bg-macro-fat',
  fiber_g: 'bg-macro-fiber',
} as const;

const shortLabel: Record<string, string> = {
  energy_kcal: 'Énergie',
  protein_g: 'Protéines',
  carbs_g: 'Glucides',
  fat_g: 'Lipides',
  fiber_g: 'Fibres',
};

const fmt = (v: number | null, unit: string) =>
  v === null ? '—' : `${Math.round(v).toLocaleString('fr-FR')} ${unit}`;

/**
 * Barre de macro (spec Phase 1) : consommé / objectif. Au-delà de l'objectif, la barre reste
 * pleine et un repère neutre l'indique ; jamais de rouge ni de message culpabilisant.
 */
export function MacroBar({ p }: { p: TargetProgress }) {
  const key = p.key as keyof typeof macroTone;
  const tone = macroTone[key] ?? 'bg-nutrition';
  const ratio = p.ratio ?? 0;
  const over = p.ratio !== null && p.ratio > 1;
  const label = shortLabel[p.key] ?? p.key;
  const consumed = fmt(p.consumed, 'g');
  const target = p.target === null ? 'sans objectif' : `objectif ${fmt(p.target, 'g')}`;
  const a11y = `${label} : ${consumed}${p.incomplete ? ' au moins' : ''}, ${target}${
    over ? ', objectif dépassé' : ''
  }`;
  return (
    <View accessible accessibilityLabel={a11y} className="gap-s4">
      <View className="flex-row items-baseline justify-between gap-s8">
        <Text variant="label">{label}</Text>
        <Text variant="caption">
          {p.incomplete ? '≥ ' : ''}
          {consumed}
          {p.target !== null ? ` / ${fmt(p.target, 'g')}` : ''}
        </Text>
      </View>
      <View className="h-[8px] overflow-hidden rounded-pill bg-surface-2">
        <View
          className={`h-full rounded-pill ${tone}`}
          style={{ width: `${Math.min(1, ratio) * 100}%` }}
        />
      </View>
      {over ? (
        <Text variant="caption">
          {fmt(Math.abs(p.remaining ?? 0), 'g')} au-delà de l’objectif
        </Text>
      ) : null}
    </View>
  );
}

/** « Que me reste-t-il à manger ? » : énergie restante (ou au-delà), sans jugement. */
export function EnergySummary({ p }: { p: TargetProgress | undefined }) {
  if (!p) return null;
  const consumed = p.consumed ?? 0;
  if (p.target === null) {
    return (
      <View className="gap-s4">
        <Text variant="figure">{Math.round(consumed).toLocaleString('fr-FR')}</Text>
        <Text variant="secondary">
          kcal {p.incomplete ? 'au moins ' : ''}consommées · aucun objectif d’énergie pour ce type de journée
        </Text>
      </View>
    );
  }
  const remaining = p.remaining ?? 0;
  const ratio = Math.min(1, p.ratio ?? 0);
  return (
    <View
      accessible
      accessibilityLabel={
        remaining >= 0
          ? `${Math.round(remaining)} kilocalories restantes sur ${Math.round(p.target)}`
          : `${Math.round(-remaining)} kilocalories au-delà de l’objectif de ${Math.round(p.target)}`
      }
      className="gap-s8"
    >
      <View className="flex-row items-baseline gap-s8">
        <Text variant="figure">{Math.round(Math.abs(remaining)).toLocaleString('fr-FR')}</Text>
        <Text variant="secondary">
          {remaining >= 0 ? 'kcal restantes' : 'kcal au-delà de l’objectif'}
        </Text>
      </View>
      <View className="h-[10px] overflow-hidden rounded-pill bg-surface-2">
        <View className="h-full rounded-pill bg-nutrition" style={{ width: `${ratio * 100}%` }} />
      </View>
      <Text variant="caption">
        {p.incomplete ? 'Au moins ' : ''}
        {Math.round(consumed).toLocaleString('fr-FR')} kcal consommées sur{' '}
        {Math.round(p.target).toLocaleString('fr-FR')} kcal
        {p.incomplete ? ' (certains aliments n’ont pas toutes leurs valeurs)' : ''}
      </Text>
    </View>
  );
}

/** Provenance d'un aliment : source et qualité de la donnée (cahier § 3.3 et § 7.2). */
export function FoodSourceBadge({
  source,
  isRecipe,
}: {
  source: FoodSourceCode | null;
  isRecipe?: boolean;
}) {
  if (isRecipe) return <ProvenanceBadge kind="computed" source="recette" />;
  if (source === 'ciqual') return <ProvenanceBadge kind="measured" source="CIQUAL" />;
  if (source === 'off') return <ProvenanceBadge kind="declared" source="étiquette, Open Food Facts" />;
  return <ProvenanceBadge kind="declared" source={source ? sourceLabels[source] : 'saisie'} />;
}

/** Ligne d'aliment (journal, recherche, recette) : nom, détail, valeurs, action. */
export function FoodRow({
  title,
  detail,
  value,
  badge,
  dashed,
  onPress,
  a11yHint,
  right,
}: {
  title: string;
  detail?: string | null;
  value?: string;
  badge?: ReactNode;
  dashed?: boolean;
  onPress?: () => void;
  a11yHint?: string;
  right?: ReactNode;
}) {
  const body = (
    <>
      <View className="flex-1 gap-s4">
        <Text variant="body" numberOfLines={2}>
          {title}
        </Text>
        {detail ? (
          <Text variant="caption" numberOfLines={2}>
            {detail}
          </Text>
        ) : null}
        {badge}
      </View>
      {value ? <Text variant="heading">{value}</Text> : null}
      {right}
    </>
  );
  const cls = `min-h-touch flex-row items-center gap-s12 rounded-control px-s12 py-s8 ${
    dashed ? 'border border-dashed border-nutrition' : 'bg-surface-2'
  }`;
  if (!onPress) return <View className={cls}>{body}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[title, detail, value].filter(Boolean).join(', ')}
      {...(a11yHint ? { accessibilityHint: a11yHint } : {})}
      onPress={onPress}
      className={`${cls} active:opacity-80`}
    >
      {body}
    </Pressable>
  );
}

/** Tableau des valeurs nutritionnelles (principaux nutriments, puis micronutriments connus). */
export function NutrientTable({
  values,
  title,
  showMicros = true,
}: {
  values: NutrientValues;
  title: string;
  showMicros?: boolean;
}) {
  const rows: { key: string; label: string; value: string; indent: boolean }[] = (
    [
      'energy_kcal',
      'protein_g',
      'carbs_g',
      'sugars_g',
      'fat_g',
      'sat_fat_g',
      'fiber_g',
      'salt_g',
      'alcohol_g',
    ] as const
  )
    .filter((k) => k !== 'alcohol_g' || values.alcohol_g)
    .map((k) => ({
      key: k,
      label: NUTRIENT_LABELS[k],
      value: values[k] === null ? 'inconnu' : `${displayValue(values[k], k)} ${NUTRIENT_UNITS[k]}`,
      indent: k === 'sugars_g' || k === 'sat_fat_g',
    }));
  const micros = showMicros
    ? MICRONUTRIENTS.filter((k) => values.micros[k] !== undefined).map((k) => ({
        key: k,
        label: NUTRIENT_LABELS[k],
        value: `${displayValue(values.micros[k] ?? null, k)} ${NUTRIENT_UNITS[k]}`,
        indent: false,
      }))
    : [];
  return (
    <View className="gap-s4">
      <Text variant="label">{title}</Text>
      {[...rows, ...micros].map((r) => (
        <View
          key={r.key}
          accessible
          accessibilityLabel={`${r.label} : ${r.value}`}
          className="flex-row justify-between border-b border-line py-s4"
        >
          <Text variant={r.indent ? 'caption' : 'body'} className={r.indent ? 'pl-s12' : ''}>
            {r.label}
          </Text>
          <Text variant={r.indent ? 'caption' : 'body'}>{r.value}</Text>
        </View>
      ))}
    </View>
  );
}

/** Résumé compact : kcal et macros d'une ligne ou d'un repas. */
/**
 * Totaux en grammes des trois macros (glucides, protéines, lipides), côte à côte.
 * `≥` : une saisie n'a pas cette valeur, le total réel est au moins celui-ci.
 */
export function MacroTotals({
  totals,
  compact = false,
}: {
  totals: { protein_g: number | null; carbs_g: number | null; fat_g: number | null; incomplete?: readonly string[] };
  compact?: boolean;
}) {
  const items = [
    { key: 'carbs_g', label: 'Glucides', v: totals.carbs_g },
    { key: 'protein_g', label: 'Protéines', v: totals.protein_g },
    { key: 'fat_g', label: 'Lipides', v: totals.fat_g },
  ] as const;
  const text = (k: string, v: number | null) =>
    `${totals.incomplete?.includes(k) ? '≥ ' : ''}${fmt(v ?? 0, 'g')}`;
  return (
    <View
      accessible
      accessibilityLabel={`Total : ${items.map((i) => `${i.label} ${text(i.key, i.v)}`).join(', ')}`}
      className="flex-row gap-s8"
    >
      {items.map((i) => (
        <View key={i.key} className={`flex-1 gap-s4 rounded-control bg-surface-2 ${compact ? 'p-s4' : 'p-s8'}`}>
          <View className="flex-row items-center gap-s4">
            <View className={`h-[8px] w-[8px] rounded-pill ${macroTone[i.key]}`} />
            <Text variant="caption">{i.label}</Text>
          </View>
          <Text variant={compact ? 'label' : 'heading'}>{text(i.key, i.v)}</Text>
        </View>
      ))}
    </View>
  );
}

export function macroLine(v: { energy_kcal: number | null; protein_g: number | null; carbs_g: number | null; fat_g: number | null }) {
  const g = (x: number | null) => (x === null ? '—' : Math.round(x).toLocaleString('fr-FR'));
  return `${v.energy_kcal === null ? '—' : Math.round(v.energy_kcal)} kcal · P ${g(v.protein_g)} · G ${g(
    v.carbs_g,
  )} · L ${g(v.fat_g)}`;
}

export function LevelChip({ level }: { level: string | null }) {
  if (!level) return null;
  return <Chip label={level.toUpperCase()} variant="nutrition" />;
}
