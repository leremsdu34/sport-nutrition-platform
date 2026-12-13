import { addDays } from '@tandem/domain';
import { Card, Chip, Icon, Text, semantic } from '@tandem/ui';
import { useRouter } from 'expo-router';
import { Pressable, View } from 'react-native';

import { GradientBadge } from '@/components/Gradient';
import { useBodyGoal } from '@/features/body/hooks';
import { weightText } from '@/features/body/labels';
import { useProfile } from '@/features/profile/hooks';
import { useThemeScheme } from '@/features/profile/use-theme-scheme';
import { fr } from '@/features/sport/format';
import { useSportContext } from '@/features/sport/hooks';
import { longDate } from '@/features/sport/labels';

import { bmiCategory, bodySeries, type BodyStat } from './body';
import { PointsChart } from './charts';
import { useBodyOverview } from './hooks';

const CHART_DAYS = 91;

/**
 * Carte « Suivi poids » de l'accueil, harmonisée avec les cartes Sport et Nutrition (13/12/2026) :
 * en-tête « Aujourd'hui » avec la tendance (stable, en baisse, en hausse), poids et écart sur
 * 3 mois, cases IMC / muscle / gras, puis la courbe par points (masquable dans la roue crantée
 * de l'accueil). Un appui ouvre le suivi du corps dans
 * Progression.
 */
export function HomeBodyCard() {
  const ctx = useSportContext();
  const router = useRouter();
  const scheme = useThemeScheme();
  const prefs = useProfile().data?.preferences;
  const showChart = prefs?.home_body_chart ?? true;
  const body = useBodyOverview();
  const goal = useBodyGoal(ctx.healthConsent);
  const open = () => router.push({ pathname: '/progression', params: { vue: 'corps' } });

  if (!ctx.ready || !ctx.healthConsent || body.isPending) return null;
  const s = body.stats;
  if (!s || s.weight.value == null)
    return (
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push('/progression/mesure')}
        className="active:opacity-80"
      >
        <Card className="flex-row items-center gap-s12">
          <GradientBadge name="hero" icon="balance" size={52} />
          <View className="flex-1">
            <Text variant="card-title">Suivi poids</Text>
            <Text variant="caption">Ajoute une pesée pour suivre ton poids ici.</Text>
          </View>
          <Icon name="chevron" size={18} color={semantic['ink-2'][scheme]} />
        </Card>
      </Pressable>
    );

  const since = addDays(ctx.today, -CHART_DAYS);
  const weights = bodySeries(body.rows, 'weight', body.heightM, ctx.timezone).filter(
    (p) => p.date >= since,
  );
  const firstW = weights[0];
  const change = firstW && weights.length > 1 ? (s.weight.value as number) - firstW.value : null;
  // Sans le jour de la semaine, pour tenir sur une ligne.
  const date = s.weight.date ? longDate(s.weight.date).replace(/^\S+ /, '') : null;

  const trend =
    change == null ? null : Math.abs(change) < STABLE_KG ? 'stable' : change < 0 ? 'down' : 'up';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Suivi poids : ouvrir le suivi détaillé dans Progression"
      onPress={open}
      className="active:opacity-80"
    >
      <Card className="gap-s12">
        {/* En-tête sur le modèle des cartes Sport et Nutrition (demande de Remi du 13/12/2026). */}
        <View className="flex-row items-center gap-s12">
          <GradientBadge name="hero" icon="balance" size={52} />
          <View className="flex-1">
            <Text variant="caption" className="text-[13.5px]">
              Aujourd’hui
            </Text>
            <Text className="font-extrabold text-[18px] leading-[23px]" accessibilityRole="header">
              Suivi poids
            </Text>
            {date ? (
              <Text variant="caption" className="text-[13.5px]" numberOfLines={1}>
                Pesée du {date}
              </Text>
            ) : null}
          </View>
          {trend ? <Chip label={trendLabels[trend]} variant="accent" /> : null}
        </View>

        <View className="flex-row items-end justify-between gap-s8">
          <Text className="font-display text-[30px] leading-[36px]">
            {weightText(s.weight.value as number, ctx.units)}
          </Text>
          {change != null ? (
            <View className="mb-s4 items-end">
              <Text className="font-extrabold text-[16px] leading-[20px]">
                {change < 0 ? '−' : change > 0 ? '+' : ''}
                {weightText(Math.abs(change), ctx.units)}
              </Text>
              <Text variant="label">en 3 mois</Text>
            </View>
          ) : null}
        </View>

        <View className="flex-row gap-s8">
          <SmallTile
            label="IMC"
            value={s.bmi.value != null ? fr(s.bmi.value, 1) : '—'}
            badge={s.bmi.value != null ? bmiCategory(s.bmi.value) : null}
            badgeOk={s.bmi.value != null && bmiCategory(s.bmi.value) === 'normal'}
          />
          <SmallTile
            label="💪 Muscle"
            value={s.muscle.value != null ? weightText(s.muscle.value, ctx.units) : '—'}
            delta={deltaOf(s.muscle)}
          />
          <SmallTile
            label="💧 Gras"
            value={s.fat.value != null ? `${fr(s.fat.value, 1)} %` : '—'}
            delta={deltaOf(s.fat)}
          />
        </View>

        {showChart && weights.length > 0 ? (
          <PointsChart
            points={weights}
            format={(v) => fr(v, 1)}
            label="Poids des 3 derniers mois"
            target={goal.data?.target_weight_kg ?? null}
            targetLabel={
              goal.data?.target_weight_kg != null
                ? `cible ${weightText(goal.data.target_weight_kg, ctx.units)}`
                : undefined
            }
            height={160}
            showTrend={prefs?.weight_trend ?? false}
          />
        ) : null}
      </Card>
    </Pressable>
  );
}

/** Écart sur 3 mois sous lequel le poids est dit stable. */
const STABLE_KG = 0.5;
const trendLabels = { stable: 'Stable', down: 'En baisse', up: 'En hausse' } as const;

const deltaOf = (s: BodyStat) =>
  s.delta == null || s.delta === 0 ? null : `${s.delta > 0 ? '+' : '−'}${fr(Math.abs(s.delta), 1)}`;

function SmallTile({
  label,
  value,
  delta,
  badge,
  badgeOk = false,
}: {
  label: string;
  value: string;
  delta?: string | null;
  badge?: string | null;
  badgeOk?: boolean;
}) {
  return (
    <View className="min-w-0 flex-1 gap-[2px] rounded-[14px] bg-surface-2 px-s8 py-s8">
      <View className="flex-row items-center justify-between gap-s4">
        <Text variant="caption" className="shrink text-[12px]" numberOfLines={1}>
          {label}
        </Text>
        {badge ? (
          <Text
            className={`font-bold text-[10.5px] ${badgeOk ? 'text-ok' : 'text-warn'}`}
            numberOfLines={1}
          >
            {badge}
          </Text>
        ) : delta ? (
          <Text className="font-bold text-[11px] text-ink-2">{delta}</Text>
        ) : null}
      </View>
      <Text
        className="font-extrabold text-[16px] leading-[21px]"
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {value}
      </Text>
    </View>
  );
}
