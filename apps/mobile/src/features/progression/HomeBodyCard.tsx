import { addDays } from '@tandem/domain';
import { Card, Icon, Text, semantic } from '@tandem/ui';
import { useRouter } from 'expo-router';
import { Pressable, View } from 'react-native';

import { GradientFill } from '@/components/Gradient';
import { onHero } from '@/components/HeroScreen';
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
import { EmojiBadge } from './sections';

const CHART_DAYS = 91;

/**
 * Carte « Suivi poids » de l'accueil (maquette validée par Remi le 12/12/2026) : poids en grand
 * sur le dégradé avec sa courbe par points (masquable dans la roue crantée de l'accueil), puis
 * IMC, masse musculaire et masse grasse en ligne. Un appui ouvre le suivi du corps dans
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
          <EmojiBadge gradient="sky" emoji="⚖️" size={40} />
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
  const date = s.weight.date ? longDate(s.weight.date) : null;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Suivi poids : ouvrir le suivi détaillé dans Progression"
      onPress={open}
      className="active:opacity-90"
    >
      <Card className="gap-s12 p-s16">
        <View className="flex-row items-center gap-s12">
          <EmojiBadge gradient="sky" emoji="⚖️" size={36} />
          <View className="flex-1">
            <Text variant="card-title" accessibilityRole="header">
              Suivi poids
            </Text>
            {date ? <Text variant="caption">Pesée du {date}</Text> : null}
          </View>
          <Icon name="chevron" size={18} color={semantic['ink-2'][scheme]} />
        </View>

        <View className="relative gap-s8 overflow-hidden rounded-[18px] p-s12">
          <GradientFill name="hero" radius={18} />
          <View className="flex-row items-start justify-between gap-s8">
            <View>
              <Text
                className="font-semibold text-[12px] leading-[15px] tracking-[0.4px]"
                style={{ color: onHero, opacity: 0.9 }}
              >
                POIDS
              </Text>
              <Text className="font-display text-[30px] leading-[36px]" style={{ color: onHero }}>
                {weightText(s.weight.value as number, ctx.units)}
              </Text>
            </View>
            {change != null ? (
              <View
                className="mt-s8 rounded-pill px-s12 py-[3px]"
                style={{ backgroundColor: `${onHero}38` }}
              >
                <Text className="font-bold text-[12px] leading-[16px]" style={{ color: onHero }}>
                  {change < 0 ? '↘ −' : change > 0 ? '↗ +' : '→ '}
                  {weightText(Math.abs(change), ctx.units)} en 3 mois
                </Text>
              </View>
            ) : null}
          </View>
          {showChart && weights.length > 0 ? (
            <View className="rounded-[14px] bg-surface px-s4 pt-s8">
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
      </Card>
    </Pressable>
  );
}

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
