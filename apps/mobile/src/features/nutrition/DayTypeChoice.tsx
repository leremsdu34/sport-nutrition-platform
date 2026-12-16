import type { DayTypeRow } from '@tandem/api-client';
import { Button, Icon, Text, semantic } from '@tandem/ui';
import { Pressable, View } from 'react-native';

import { GradientBadge } from '@/components/Gradient';
import { useThemeScheme } from '@/features/profile/use-theme-scheme';

import { carbLevelShort } from './labels';

/** Niveau de glucides en trois crans (bas, modéré, élevé), couleur des glucides. */
export function CarbLevelSteps({ level }: { level: DayTypeRow['carb_level'] }) {
  const n = level === 'low' ? 1 : level === 'moderate' ? 2 : level === 'high' ? 3 : 0;
  return (
    <View className="flex-row items-center gap-[3px]" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {[1, 2, 3].map((i) => (
        <View
          key={i}
          className={`w-[5px] rounded-pill ${i <= n ? 'bg-macro-carbs' : 'bg-line'}`}
          style={{ height: 6 + i * 3 }}
        />
      ))}
    </View>
  );
}

export const carbLevelText = (level: DayTypeRow['carb_level']) =>
  level === 'low' ? 'Glucides bas' : level === 'moderate' ? 'Glucides modérés' : level === 'high' ? 'Glucides élevés' : 'Glucides libres';

/**
 * Résumé d'un type : son niveau écrit (LOW, MODERATE, HIGH ou AUTRE, comme Remi le veut le
 * 09/12/2026) puis les objectifs clés.
 */
export const dayTypeSummary = (t: DayTypeRow, full = false) =>
  [
    t.carb_level ? carbLevelShort[t.carb_level] : 'AUTRE',
    t.energy_kcal ? `${Math.round(t.energy_kcal).toLocaleString('fr-FR')} kcal` : null,
    full && t.protein_g ? `P ${Math.round(t.protein_g)}` : null,
    full && t.carbs_g ? `G ${Math.round(t.carbs_g)}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

/** Cadre du type de journée et choix du type (refonte du 09/12/2026). */
export function DayTypeHeader({
  type,
  fromPlan,
  dayTypes,
  open,
  onToggle,
  onPick,
  onManage,
}: {
  type: DayTypeRow | null;
  fromPlan: boolean;
  dayTypes: DayTypeRow[];
  open: boolean;
  onToggle: () => void;
  onPick: (id: string | null) => void;
  onManage: () => void;
}) {
  const scheme = useThemeScheme();
  return (
    <View className="gap-s8">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Type de journée : ${type ? `${type.name}, ${carbLevelText(type.carb_level)}` : 'aucun'}${
          type && !fromPlan ? ', type par défaut' : ''
        }`}
        accessibilityHint={dayTypes.length ? 'Changer le type de journée' : 'Créer un type de journée'}
        accessibilityState={{ expanded: open }}
        onPress={onToggle}
        className={`min-h-touch flex-row items-center gap-s12 rounded-[18px] p-s12 active:opacity-80 ${
          open ? 'bg-energy/10' : 'bg-surface-2'
        }`}
      >
        <GradientBadge name="nutrition" icon="nutrition" size={44} />
        <View className="flex-1 gap-[2px]">
          <View className="flex-row items-center gap-s8">
            <Text variant="label">Type de journée</Text>
            {type && !fromPlan ? (
              <View className="rounded-badge bg-surface px-s4 py-[1px]">
                <Text variant="label" className="text-[10.5px]">
                  par défaut
                </Text>
              </View>
            ) : null}
          </View>
          <Text className="font-extrabold text-[16px] leading-[21px]" numberOfLines={2}>
            {type ? type.name : 'Crée ton premier type de journée'}
          </Text>
          {type ? (
            <View className="flex-row items-center gap-s8">
              <CarbLevelSteps level={type.carb_level} />
              <Text variant="caption" numberOfLines={1}>
                {dayTypeSummary(type)}
              </Text>
            </View>
          ) : null}
        </View>
        <View
          className="h-[32px] w-[32px] items-center justify-center rounded-pill bg-surface"
          style={{ transform: [{ rotate: open ? '-90deg' : '90deg' }] }}
        >
          <Icon name={dayTypes.length ? 'chevron' : 'plus'} size={16} strokeWidth={2.4} color={semantic.energy[scheme]} />
        </View>
      </Pressable>
      {open ? (
        <DayTypeOptions type={type} fromPlan={fromPlan} dayTypes={dayTypes} onPick={onPick} onManage={onManage} />
      ) : null}
    </View>
  );
}

/** Liste des types de journée (le type actif coché), « Par défaut » et « Gérer ». */
export function DayTypeOptions({
  type,
  fromPlan,
  dayTypes,
  onPick,
  onManage,
}: {
  type: DayTypeRow | null;
  fromPlan: boolean;
  dayTypes: DayTypeRow[];
  onPick: (id: string | null) => void;
  onManage: () => void;
}) {
  const scheme = useThemeScheme();
  return (
    <View className="gap-s8" accessibilityRole="radiogroup">
      {dayTypes.map((t) => {
        const selected = type?.id === t.id;
        return (
          <Pressable
            key={t.id}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            accessibilityLabel={`${t.name}, ${carbLevelText(t.carb_level)}${t.energy_kcal ? `, ${Math.round(t.energy_kcal)} kilocalories` : ''}`}
            onPress={() => onPick(t.id)}
            className={`min-h-touch flex-row items-center gap-s12 rounded-[16px] border-2 px-s12 py-s8 active:opacity-80 ${
              selected ? 'border-energy bg-energy/5' : 'border-line bg-surface'
            }`}
          >
            <CarbLevelSteps level={t.carb_level} />
            <View className="flex-1">
              <Text className="font-bold text-[15px] leading-[20px]" numberOfLines={1}>
                {t.name}
              </Text>
              <Text variant="caption" numberOfLines={1}>
                {dayTypeSummary(t, true)}
              </Text>
            </View>
            <View
              className={`h-[24px] w-[24px] items-center justify-center rounded-pill ${
                selected ? 'bg-energy' : 'border-2 border-line'
              }`}
            >
              {selected ? <Icon name="check" size={14} strokeWidth={3} color={semantic['on-energy'][scheme]} /> : null}
            </View>
          </Pressable>
        );
      })}
      <View className="flex-row gap-s8">
        {fromPlan ? (
          <Button label="Par défaut" variant="outline" size={36} className="flex-1" onPress={() => onPick(null)} />
        ) : null}
        <Button label="Gérer" variant="secondary" size={36} className="flex-1" onPress={onManage} />
      </View>
    </View>
  );
}

