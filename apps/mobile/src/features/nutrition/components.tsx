import {
  MICRONUTRIENTS,
  NUTRIENT_LABELS,
  NUTRIENT_UNITS,
  type FoodSourceCode,
  type MealSlot,
  type NutrientValues,
} from '@tandem/domain';
import {
  displayValue,
  MEAL_SCORE_THRESHOLDS,
  type MealScore,
  type MealScoreDetail,
  type TargetProgress,
} from '@tandem/nutrition-engine';
import { Chip, mealScore as scoreColors, ProvenanceBadge, semantic, Text } from '@tandem/ui';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Pressable, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { useThemeScheme } from '@/features/profile/use-theme-scheme';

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
  const a11y = `${label} : ${consumed}, ${target}${
    over ? ', objectif dépassé' : ''
  }`;
  return (
    <View accessible accessibilityLabel={a11y} className="gap-s4">
      <View className="flex-row items-baseline justify-between gap-s8">
        <Text variant="label">{label}</Text>
        <Text variant="caption">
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
          kcal consommées · aucun objectif d’énergie pour ce type de journée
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
      <View className="flex-row items-baseline justify-between gap-s8">
        <Text variant="caption">{Math.round(consumed).toLocaleString('fr-FR')} kcal consommées</Text>
        <Text variant="label">Objectif du jour : {Math.round(p.target).toLocaleString('fr-FR')} kcal</Text>
      </View>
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
        <Text variant="body">{title}</Text>
        {detail ? <Text variant="caption">{detail}</Text> : null}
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

/**
 * Totaux en grammes des trois macros (glucides, protéines, lipides), côte à côte. Une saisie
 * sans valeur compte pour 0 : elle est signalée à part (`MissingValuesNote`).
 */
export function MacroTotals({
  totals,
  compact = false,
}: {
  totals: { protein_g: number | null; carbs_g: number | null; fat_g: number | null };
  compact?: boolean;
}) {
  const items = [
    { key: 'carbs_g', label: 'Glucides', v: totals.carbs_g },
    { key: 'protein_g', label: 'Protéines', v: totals.protein_g },
    { key: 'fat_g', label: 'Lipides', v: totals.fat_g },
  ] as const;
  const text = (_k: string, v: number | null) => fmt(v ?? 0, 'g');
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

/** Résumé compact : kcal et macros d'une ligne ou d'un repas (une décimale sous 10 g). */
export function macroLine(v: { energy_kcal: number | null; protein_g: number | null; carbs_g: number | null; fat_g: number | null }) {
  const g = (x: number | null) => (x === null ? '—' : `${displayValue(x, 'protein_g')} g`);
  return `${v.energy_kcal === null ? '—' : Math.round(v.energy_kcal)} kcal · Protéines ${g(v.protein_g)} · Glucides ${g(
    v.carbs_g,
  )} · Lipides ${g(v.fat_g)}`;
}

const missingLabel: Record<string, string> = {
  energy_kcal: 'énergie',
  protein_g: 'protéines',
  carbs_g: 'glucides',
  fat_g: 'lipides',
  fiber_g: 'fibres',
};

/** Saisie dont une valeur principale est inconnue (énergie, macros, fibres). */
type MainNutrient = 'energy_kcal' | 'protein_g' | 'carbs_g' | 'fat_g' | 'fiber_g';
export function missingValues(v: Partial<Record<MainNutrient, number | null>>): MainNutrient[] {
  return (Object.keys(missingLabel) as MainNutrient[]).filter((k) => v[k] === null || v[k] === undefined);
}

/**
 * Les totaux affichent la somme des valeurs connues, sans « ≥ ». Les aliments dont une valeur
 * manque sont nommés ici, par nutriment ; « Compléter » ouvre la saisie des valeurs manquantes,
 * gardées pour les prochaines fois.
 */
export function MissingValuesNote({
  items,
  onOpen,
}: {
  items: readonly { key: string; name: string; missing: readonly string[] }[];
  /** Ouvre la saisie des valeurs manquantes de l'aliment. */
  onOpen?: (key: string) => void;
}) {
  const byKey = Object.keys(missingLabel)
    .map((k) => ({ k, names: [...new Set(items.filter((i) => i.missing.includes(k)).map((i) => i.name))] }))
    .filter((x) => x.names.length > 0);
  if (!byKey.length) return null;
  const list = (names: string[]) =>
    names.length > 3 ? `${names.slice(0, 2).join(', ')} et ${names.length - 2} autres` : names.join(', ');
  return (
    <View className="gap-s4" accessibilityLiveRegion="polite">
      {byKey.map(({ k, names }) => (
        <Text key={k} variant="caption">
          {missingLabel[k]?.replace(/^./, (c) => c.toUpperCase())} inconnu{k === 'energy_kcal' ? 'e' : 's'}, non
          compté{k === 'energy_kcal' ? 'e' : 's'} : {list(names)}.
        </Text>
      ))}
      {onOpen ? (
        <View className="flex-row flex-wrap gap-s8">
          {items
            .filter((i) => i.missing.length > 0)
            .slice(0, 4)
            .map((i) => (
              <Pressable
                key={i.key}
                accessibilityRole="button"
                accessibilityLabel={`Compléter ${i.name}`}
                onPress={() => onOpen(i.key)}
                className="min-h-touch justify-center rounded-pill border border-line px-s12 active:opacity-80"
              >
                <Text variant="caption">Compléter : {i.name}</Text>
              </Pressable>
            ))}
        </View>
      ) : null}
    </View>
  );
}

const scoreText: Record<MealScore, string> = {
  green: 'objectif du repas atteint',
  yellow: 'proche de l’objectif du repas',
  orange: 'assez loin de l’objectif du repas',
  red: 'loin de l’objectif du repas',
};
/**
 * Visage de l'émoticône (grille 24) : yeux et bouche par niveau. Vert : yeux rieurs et grand
 * sourire ouvert ; jaune : sourire ; orange : bouche hésitante ; rouge : sourcils tristes et moue (jamais en colère).
 */
const faces: Record<MealScore, { eyes: 'happy' | 'round'; mouth: string; filled: boolean; brows?: string[] }> = {
  green: { eyes: 'happy', mouth: 'M7.2 13.2h9.6a4.8 4.8 0 0 1-9.6 0z', filled: true },
  yellow: { eyes: 'round', mouth: 'M7.6 14.1c1.2 1.7 2.7 2.5 4.4 2.5s3.2-.8 4.4-2.5', filled: false },
  orange: { eyes: 'round', mouth: 'M8 15.4c1.3-.7 2.7-.7 4 0s2.7.7 4 0', filled: false },
  red: {
    eyes: 'round',
    mouth: 'M7.8 17.2c1.1-1.7 2.6-2.5 4.2-2.5s3.1.8 4.2 2.5',
    filled: false,
    brows: ['M6.6 8.3l3.2-1.3', 'M17.4 8.3l-3.2-1.3'],
  },
};

/**
 * Émoticône d'un repas (vert, jaune, orange, rouge) selon l'écart à son objectif ; touchée, elle
 * s'explique. Un petit rebond quand le niveau change (sauf « réduire les animations »).
 */
export function MealScoreFace({
  score,
  size = 24,
  onPress,
}: {
  score: MealScore | null;
  size?: number;
  onPress?: () => void;
}) {
  const scheme = useThemeScheme();
  const [scale] = useState(() => new Animated.Value(1));
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    let cancelled = false;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (reduce || cancelled) return;
      scale.setValue(0.7);
      Animated.spring(scale, { toValue: 1, friction: 4, tension: 160, useNativeDriver: true }).start();
    });
    return () => {
      cancelled = true;
    };
  }, [score, scale]);
  if (!score) return null;
  const ink = semantic['on-accent'][scheme];
  const f = faces[score];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Repas ${scoreText[score]}`}
      accessibilityHint="Affiche l’explication"
      onPress={onPress}
      hitSlop={10}
      disabled={!onPress}
    >
      <Animated.View style={{ transform: [{ scale }] }}>
        <Svg width={size} height={size} viewBox="0 0 24 24">
          <Circle cx={12} cy={12} r={11.5} fill={scoreColors[score][scheme]} />
          {/* Reflet : donne du volume à la pastille. */}
          <Circle cx={6.2} cy={5.6} r={1.9} fill={semantic.surface.light} opacity={0.35} />
          {f.eyes === 'happy' ? (
            <>
              <Path d="M6.6 10.4q1.8-2.2 3.6 0" stroke={ink} strokeWidth={1.9} strokeLinecap="round" fill="none" />
              <Path d="M13.8 10.4q1.8-2.2 3.6 0" stroke={ink} strokeWidth={1.9} strokeLinecap="round" fill="none" />
            </>
          ) : (
            <>
              <Circle cx={8.6} cy={10} r={1.55} fill={ink} />
              <Circle cx={15.4} cy={10} r={1.55} fill={ink} />
            </>
          )}
          {f.brows?.map((d) => (
            <Path key={d} d={d} stroke={ink} strokeWidth={1.7} strokeLinecap="round" fill="none" />
          ))}
          {f.filled ? (
            <Path d={f.mouth} fill={ink} />
          ) : (
            <Path d={f.mouth} stroke={ink} strokeWidth={1.9} strokeLinecap="round" fill="none" />
          )}
        </Svg>
      </Animated.View>
    </Pressable>
  );
}

const scoreName: Record<MealScore, string> = { green: 'Vert', yellow: 'Jaune', orange: 'Orange', red: 'Rouge' };
const pct = (x: number) => `${Math.round(Math.abs(x) * 100)} %`;

/** Explication de l'émoticône : écarts mesurés et règle appliquée. */
export function MealScoreExplanation({
  detail,
  progress,
}: {
  detail: MealScoreDetail;
  progress: readonly TargetProgress[];
}) {
  const e = progress.find((p) => p.key === 'energy_kcal');
  const p = progress.find((x) => x.key === 'protein_g');
  const n = (v: number | null | undefined) => Math.round(v ?? 0).toLocaleString('fr-FR');
  const energy =
    Math.abs(detail.energyGap) < 0.005
      ? 'pile sur l’objectif'
      : detail.energyGap < 0
        ? `${pct(detail.energyGap)} en dessous, non compté`
        : `${pct(detail.energyGap)} au-dessus`;
  const protein =
    detail.proteinShortfall === null
      ? null
      : detail.proteinShortfall === 0
        ? 'objectif atteint'
        : `${pct(detail.proteinShortfall)} en dessous, compté pour moitié (${pct(detail.proteinShortfall / 2)})`;
  const t = MEAL_SCORE_THRESHOLDS;
  return (
    <View className="gap-s4 rounded-control bg-surface-2 p-s8" accessibilityLiveRegion="polite">
      <Text variant="caption">
        {scoreName[detail.score]} : écart de {pct(detail.gap)} avec l’objectif du repas.
      </Text>
      <Text variant="caption">
        Énergie {n(e?.consumed)} / {n(e?.target)} kcal : {energy}.
      </Text>
      {protein ? (
        <Text variant="caption">
          Protéines {n(p?.consumed)} / {n(p?.target)} g : {protein}.
        </Text>
      ) : null}
      <Text variant="caption">
        Vert jusqu’à {pct(t.green)}, jaune jusqu’à {pct(t.yellow)}, orange jusqu’à {pct(t.orange)}, rouge au-delà. Seul
        un dépassement des calories compte : être en dessous ne pénalise pas.
      </Text>
    </View>
  );
}

/** Jauges d'un repas : énergie (valeur / objectif), puis protéines, glucides, lipides. */
export function MealGauges({ progress }: { progress: readonly TargetProgress[] }) {
  const energy = progress.find((p) => p.key === 'energy_kcal');
  const ratio = Math.min(1, energy?.ratio ?? 0);
  const consumed = Math.round(energy?.consumed ?? 0).toLocaleString('fr-FR');
  const target = energy?.target === null || !energy ? null : Math.round(energy.target).toLocaleString('fr-FR');
  return (
    <View className="gap-s8">
      <View
        accessible
        accessibilityLabel={`Énergie du repas : ${consumed} kilocalories${target ? ` sur un objectif de ${target}` : ''}`}
        className="gap-s4"
      >
        <View className="flex-row items-baseline justify-between gap-s8">
          <Text variant="label">Énergie</Text>
          <Text variant="caption">
            {consumed}
            {target ? ` / ${target}` : ''} kcal
          </Text>
        </View>
        <View className="h-[8px] overflow-hidden rounded-pill bg-surface-2">
          <View className="h-full rounded-pill bg-nutrition" style={{ width: `${ratio * 100}%` }} />
        </View>
      </View>
      {progress
        .filter((p) => p.key === 'protein_g' || p.key === 'carbs_g' || p.key === 'fat_g')
        .map((p) => (
          <MacroBar key={p.key} p={p} />
        ))}
    </View>
  );
}

export function LevelChip({ level }: { level: string | null }) {
  if (!level) return null;
  return <Chip label={level.toUpperCase()} variant="nutrition" />;
}

/** Pictogramme d'un repas (direction « Immersif », choix de Remi du 09/12/2026). */
export const mealEmoji: Record<MealSlot, string> = {
  breakfast: '🥣',
  lunch: '🍽️',
  snack: '🍎',
  pre_workout: '⚡',
  post_workout: '💪',
  dinner: '🌙',
  custom: '🍴',
};

export function MealIcon({ slot, size = 44 }: { slot: MealSlot; size?: number }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="items-center justify-center rounded-[14px] bg-surface-2"
      style={{ width: size, height: size }}
    >
      <Text style={{ fontSize: size / 2, lineHeight: size * 0.64 }}>{mealEmoji[slot]}</Text>
    </View>
  );
}
