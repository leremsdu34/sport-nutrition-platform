import { targetZones, type TargetProgress, type TargetZone } from '@tandem/nutrition-engine';
import { Card, Icon, semantic, Text, type IconName } from '@tandem/ui';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, View } from 'react-native';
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
        tone === 'ink' ? 'bg-energy' : 'border border-line bg-surface'
      }`}
    >
      <Icon
        name={icon}
        size={20}
        strokeWidth={icon === 'plus' ? 2.6 : 1.9}
        color={tone === 'ink' ? semantic['on-energy'][scheme] : semantic.ink[scheme]}
      />
    </Pressable>
  );
}

/**
 * Étoile des favoris (demande de Remi du 08/12/2026) : partout dans l'appli, un favori se met
 * ou s'enlève d'une étoile, pleine quand c'est un favori, sans bouton ni case à cocher.
 */
export function StarButton({
  on,
  label,
  onPress,
  disabled,
}: {
  on: boolean;
  /** Nom de l'élément, pour le lecteur d'écran (« Ajouter X aux favoris »). */
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const scheme = useThemeScheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={on ? `Retirer ${label} des favoris` : `Ajouter ${label} aux favoris`}
      accessibilityState={{ selected: on, disabled: !!disabled }}
      onPress={onPress}
      disabled={disabled}
      hitSlop={8}
      className="h-[40px] w-[40px] items-center justify-center rounded-pill active:opacity-70"
    >
      <Icon
        name="star"
        size={26}
        color={on ? semantic.nutrition[scheme] : semantic['ink-2'][scheme]}
        fill={on ? semantic.nutrition[scheme] : 'none'}
      />
    </Pressable>
  );
}

const SWIPE_DELETE_AT = 96;

/**
 * Ligne qu'on fait glisser vers la gauche pour la supprimer (demande de Remi du 08/12/2026) :
 * le fond « Supprimer » apparaît ; relâchée au-delà du seuil, la ligne part et l'action s'exécute,
 * sinon elle revient. Le lecteur d'écran propose l'action « Supprimer ».
 */
export function SwipeToDelete({
  label,
  onDelete,
  children,
}: {
  /** Nom de l'élément supprimé, pour le lecteur d'écran. */
  label: string;
  onDelete: () => void;
  children: ReactNode;
}) {
  const scheme = useThemeScheme();
  const [x] = useState(() => new Animated.Value(0));
  // Valeurs lues par le geste (hors rendu) : action à jour et largeur de la ligne.
  const live = useRef({ del: onDelete, w: 360 });
  useEffect(() => {
    live.current.del = onDelete;
  }, [onDelete]);
  // Les refs ne sont lues que dans les rappels du geste, jamais pendant le rendu.
  // eslint-disable-next-line react-hooks/refs
  const [pan] = useState(() =>
    PanResponder.create({
      // Geste nettement horizontal vers la gauche : le défilement vertical reste libre.
      onMoveShouldSetPanResponder: (_, g) => g.dx < -8 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
      onPanResponderMove: (_, g) => x.setValue(Math.min(0, g.dx)),
      onPanResponderRelease: (_, g) => {
        if (g.dx < -SWIPE_DELETE_AT || g.vx < -0.8) {
          Animated.timing(x, {
            toValue: -live.current.w,
            duration: 160,
            useNativeDriver: false,
          }).start(() => {
            live.current.del();
            x.setValue(0);
          });
        } else {
          Animated.spring(x, { toValue: 0, useNativeDriver: false }).start();
        }
      },
      onPanResponderTerminate: () =>
        Animated.spring(x, { toValue: 0, useNativeDriver: false }).start(),
    }),
  );
  return (
    <View
      onLayout={(e) => {
        live.current.w = e.nativeEvent.layout.width;
      }}
      accessibilityActions={[{ name: 'delete', label: `Supprimer ${label}` }]}
      onAccessibilityAction={(e) =>
        e.nativeEvent.actionName === 'delete' ? onDelete() : undefined
      }
      className="overflow-hidden rounded-control"
    >
      {/* Fond visible seulement pendant le geste : pas de liseré rouge autour des coins arrondis au repos. */}
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          { opacity: x.interpolate({ inputRange: [-2, 0], outputRange: [1, 0], extrapolate: 'clamp' }) },
        ]}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
      >
        <View className="flex-1 flex-row items-center justify-end gap-s8 bg-error px-s16">
          <Icon name="trash" size={20} color={semantic.surface[scheme]} />
          <Text variant="label" className="text-surface">
            Supprimer
          </Text>
        </View>
      </Animated.View>
      <Animated.View style={{ transform: [{ translateX: x }] }} {...pan.panHandlers}>
        {children}
      </Animated.View>
    </View>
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
  return (
    <Card className="gap-s12">
      {header}
      <DayFigures progress={progress} consumedKcal={consumedKcal} />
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

/**
 * Chiffres du journal : kcal consommées, anneau des kcal restantes, objectif, puis une
 * mini-jauge par macro. Partagé par le journal et le bilan des macros (même visuel, Remi 12/12/2026).
 */
export function DayFigures({
  progress,
  consumedKcal,
  consumedLabel = 'Consommées',
}: {
  progress: readonly TargetProgress[];
  consumedKcal: number;
  consumedLabel?: string;
}) {
  const energy = progress.find((p) => p.key === 'energy_kcal');
  const target = energy?.target ?? null;
  const remaining = target === null ? null : target - consumedKcal;
  const get = (k: string) => progress.find((p) => p.key === k);
  return (
    <>
      <View className="flex-row items-center justify-between gap-s8">
        <Side value={n(consumedKcal)} label={consumedLabel} />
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
    </>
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

const zoneName: Record<TargetZone['key'], string> = {
  energy_kcal: 'Énergie',
  protein_g: 'Protéines',
  carbs_g: 'Glucides',
  fat_g: 'Lipides',
  fiber_g: 'Fibres',
};
const zoneTone: Record<TargetZone['key'], string> = { energy_kcal: 'bg-nutrition', ...macroTone };
const dec = (v: number) => v.toLocaleString('fr-FR', { maximumFractionDigits: 1 });

/**
 * Objectifs du jour en détail (zone dépliable, demande de Remi du 08/12/2026) : pour chaque
 * macro, l'objectif, la zone visée, ce qui est noté et où on en est ; puis la note du type de
 * journée. Les objectifs de chaque repas se déplient sous le repas.
 */
export function DayTargetsDetail({
  progress,
  rationale,
}: {
  progress: readonly TargetProgress[];
  rationale?: string | null;
}) {
  const zones = targetZones(progress);
  if (!zones.length)
    return <Text variant="caption">Aucun objectif pour ce type de journée : ajoute-les dans Types de journée.</Text>;
  return (
    <View className="gap-s12">
      <Text variant="label">Objectifs du jour et zones visées</Text>
      <TargetZoneList progress={progress} />
      {rationale ? <Text variant="caption">{rationale}</Text> : null}
    </View>
  );
}

/** Une ligne par objectif : noté / objectif, barre avec la zone visée en fond, où on en est. */
export function TargetZoneList({ progress }: { progress: readonly TargetProgress[] }) {
  return (
    <View className="gap-s12">
      {targetZones(progress).map((z) => (
        <ZoneRow key={z.key} z={z} />
      ))}
    </View>
  );
}

/** Flèche pour déplier ou replier un détail. */
export function Chevron({ expanded, label, onPress }: { expanded: boolean; label: string; onPress: () => void }) {
  const scheme = useThemeScheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ expanded }}
      onPress={onPress}
      hitSlop={8}
      className="min-h-[28px] items-center justify-center active:opacity-80"
    >
      <View style={{ transform: [{ rotate: expanded ? '-90deg' : '90deg' }] }}>
        <Icon name="chevron" size={18} color={semantic['ink-2'][scheme]} />
      </View>
    </Pressable>
  );
}

function ZoneRow({ z }: { z: TargetZone }) {
  const unit = z.key === 'energy_kcal' ? 'kcal' : 'g';
  const fmt = (v: number) => (z.key === 'energy_kcal' ? n(v) : dec(v));
  // Échelle de la barre : jusqu'à la borne haute (ou 130 % de l'objectif), dépassement compris.
  const scale = Math.max(z.high ?? z.target * 1.3, z.consumed ?? 0) * 1.05;
  const pct = (v: number) => `${Math.max(0, Math.min(1, v / scale)) * 100}%` as const;
  const consumed = z.consumed ?? 0;
  const zoneText = z.high === null ? `au moins ${fmt(z.low)}` : `${fmt(z.low)} – ${fmt(z.high)}`;
  const status =
    z.status === 'in'
      ? 'dans la zone'
      : z.status === 'below'
        ? `il manque ${n(Math.max(0, z.low - consumed))} ${unit}`
        : z.status === 'above'
          ? `${n(consumed - (z.high ?? z.target))} ${unit} au-delà`
          : 'valeurs incomplètes';
  return (
    <View
      accessible
      accessibilityLabel={`${zoneName[z.key]} : objectif ${fmt(z.target)} ${unit}, zone ${zoneText} ${unit}, noté ${fmt(consumed)} ${unit}, ${status}`}
      className="gap-s4"
    >
      <View className="flex-row items-baseline justify-between gap-s8">
        <Text variant="label" className="text-ink">
          {zoneName[z.key]}
        </Text>
        <Text variant="caption">
          {n(consumed)} / {n(z.target)} {unit}
        </Text>
      </View>
      <View className="h-[8px] w-full overflow-hidden rounded-pill bg-surface-2">
        {/* Zone visée en fond, puis la quantité notée. */}
        <View
          className="absolute h-full bg-nutrition/15"
          style={{
            left: pct(z.low),
            width: `${(Math.min(1, (z.high ?? scale) / scale) - Math.min(1, z.low / scale)) * 100}%`,
          }}
        />
        <View className={`h-full rounded-pill ${zoneTone[z.key]}`} style={{ width: pct(consumed) }} />
      </View>
      <Text variant="caption">
        Zone visée {zoneText} {unit} · {status}
      </Text>
    </View>
  );
}
