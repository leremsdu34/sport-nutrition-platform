import type { TargetProgress } from '@tandem/nutrition-engine';
import { Card, Icon, semantic, Text, type IconName } from '@tandem/ui';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { useThemeScheme } from '@/features/profile/use-theme-scheme';

const n = (v: number) => Math.round(v).toLocaleString('fr-FR');

/** Bouton rond à pictogramme (roue crantée, « + » d'un repas). */
export function IconButton({
  icon,
  label,
  onPress,
  tone = 'ink',
  size = 44,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  /** ink : fond encre (action principale) ; soft : fond discret. */
  tone?: 'ink' | 'soft';
  size?: 44 | 40;
}) {
  const scheme = useThemeScheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={size === 40 ? 4 : 0}
      style={{ width: size, height: size }}
      className={`items-center justify-center rounded-pill active:opacity-80 ${
        tone === 'ink' ? 'bg-ink' : 'border border-line bg-surface'
      }`}
    >
      <Icon
        name={icon}
        size={20}
        strokeWidth={icon === 'plus' ? 2.6 : 1.9}
        color={tone === 'ink' ? semantic.bg[scheme] : semantic.ink[scheme]}
      />
    </Pressable>
  );
}

/** Anneau de progression (jauge circulaire) : plein à l'objectif, jamais rouge au-delà. */
export function Ring({
  ratio,
  size = 136,
  stroke = 11,
  children,
}: {
  ratio: number;
  size?: number;
  stroke?: number;
  children?: ReactNode;
}) {
  const scheme = useThemeScheme();
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const filled = Math.max(0, Math.min(1, ratio));
  return (
    <View style={{ width: size, height: size }} className="items-center justify-center">
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={semantic['surface-2'][scheme]}
          strokeWidth={stroke}
          fill="none"
        />
        {filled > 0 ? (
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={semantic.nutrition[scheme]}
            strokeWidth={stroke}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={`${c * filled} ${c}`}
            // Départ en haut (12 h), sens horaire.
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        ) : null}
      </Svg>
      {children}
    </View>
  );
}

const macroTone = {
  protein_g: 'bg-macro-protein',
  fat_g: 'bg-macro-fat',
  carbs_g: 'bg-macro-carbs',
  fiber_g: 'bg-macro-fiber',
} as const;
const macroName = {
  protein_g: 'Protéines',
  fat_g: 'Lipides',
  carbs_g: 'Glucides',
  fiber_g: 'Fibres',
} as const;

/** Mini-jauge d'une macro sous l'anneau : barre, nom, consommé / objectif. */
function MacroMini({ p, k }: { p: TargetProgress | undefined; k: keyof typeof macroTone }) {
  const consumed = p?.consumed ?? 0;
  const target = p?.target ?? null;
  const ratio = Math.min(1, p?.ratio ?? 0);
  return (
    <View
      accessible
      accessibilityLabel={`${macroName[k]} : ${n(consumed)} grammes${target !== null ? ` sur ${n(target)}` : ''}`}
      className="flex-1 items-center gap-s4"
    >
      <View className="h-[6px] w-full overflow-hidden rounded-pill bg-surface-2">
        <View
          className={`h-full rounded-pill ${macroTone[k]}`}
          style={{ width: `${ratio * 100}%` }}
        />
      </View>
      <Text variant="label" numberOfLines={1}>
        {macroName[k]}
      </Text>
      <Text variant="caption" numberOfLines={1}>
        {n(consumed)}
        {target !== null ? ` / ${n(target)}` : ''} g
      </Text>
    </View>
  );
}

/**
 * Résumé du jour (maquette « journal ») : kcal consommées, anneau des kcal restantes, objectif,
 * puis une mini-jauge par macro. Le détail (type de journée, provenance…) se déplie au chevron.
 */
export function DaySummary({
  progress,
  consumedKcal,
  expanded,
  onToggle,
  header,
  children,
}: {
  /** Bandeau du haut (type de journée), toujours visible. */
  header?: ReactNode;
  progress: readonly TargetProgress[];
  consumedKcal: number;
  expanded: boolean;
  onToggle: () => void;
  /** Détail affiché une fois déplié. */
  children?: ReactNode;
}) {
  const scheme = useThemeScheme();
  const energy = progress.find((p) => p.key === 'energy_kcal');
  const target = energy?.target ?? null;
  const remaining = target === null ? null : target - consumedKcal;
  const get = (k: string) => progress.find((p) => p.key === k);
  return (
    <Card className="gap-s12">
      {header}
      <View className="flex-row items-center justify-between gap-s8">
        <Side value={n(consumedKcal)} label="Consommées" />
        <Ring ratio={target ? consumedKcal / target : 0}>
          <View
            accessible
            accessibilityLabel={
              remaining === null
                ? `${n(consumedKcal)} kilocalories consommées, aucun objectif`
                : remaining >= 0
                  ? `${n(remaining)} kilocalories restantes sur ${n(target ?? 0)}`
                  : `${n(-remaining)} kilocalories au-delà de l’objectif de ${n(target ?? 0)}`
            }
            accessibilityLiveRegion="polite"
            className="items-center"
          >
            <Text variant="figure" className="text-[30px] leading-[34px]">
              {n(Math.abs(remaining ?? consumedKcal))}
            </Text>
            <Text variant="label">kcal</Text>
            <Text variant="caption">
              {remaining === null ? 'consommées' : remaining >= 0 ? 'restantes' : 'au-delà'}
            </Text>
          </View>
        </Ring>
        <Side value={target === null ? '—' : n(target)} label="Objectif" />
      </View>
      <View className="flex-row gap-s12">
        {(['protein_g', 'fat_g', 'carbs_g', 'fiber_g'] as const).map((k) => (
          <MacroMini key={k} k={k} p={get(k)} />
        ))}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={expanded ? 'Masquer le détail du jour' : 'Afficher le détail du jour'}
        accessibilityState={{ expanded }}
        onPress={onToggle}
        hitSlop={8}
        className="min-h-[32px] items-center justify-center active:opacity-80"
      >
        <View style={{ transform: [{ rotate: expanded ? '-90deg' : '90deg' }] }}>
          <Icon name="chevron" size={20} color={semantic['ink-2'][scheme]} />
        </View>
      </Pressable>
      {expanded ? <View className="gap-s12">{children}</View> : null}
    </Card>
  );
}

function Side({ value, label }: { value: string; label: string }) {
  return (
    <View className="flex-1 items-center gap-s4">
      <Text variant="heading">{value}</Text>
      <Text variant="caption">{label}</Text>
    </View>
  );
}

/** Barre fine (énergie d'un repas), couleur nutrition. */
export function ThinBar({ ratio }: { ratio: number }) {
  return (
    <View className="h-[5px] w-full overflow-hidden rounded-pill bg-surface-2">
      <View
        className="h-full rounded-pill bg-nutrition"
        style={{ width: `${Math.max(0, Math.min(1, ratio)) * 100}%` }}
      />
    </View>
  );
}
