import type { ActivityGoalRow, ActivityRow, ExerciseRow, ExerciseSetRow } from '@tandem/api-client';
import {
  TRAINING_UNIT_LABELS,
  addDays,
  formatPace,
  paceToDisplay,
  type MuscleGroup,
  type ProgressSport,
  type SportLevel,
} from '@tandem/domain';
import {
  exerciseProgress,
  exerciseTrend,
  goalProgress,
  muscleGroupVolume,
  previousPeriod,
  relativeChange,
  runningPeriodStats,
  summarizePeriod,
  type ExerciseTrend,
} from '@tandem/training-engine';
import { Card, Icon, Text, semantic, type GradientName } from '@tandem/ui';
import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { GradientFill } from '@/components/Gradient';
import { onHero } from '@/components/HeroScreen';
import { useBodyGoal } from '@/features/body/hooks';
import { weightText } from '@/features/body/labels';
import { useProfile } from '@/features/profile/hooks';
import { useThemeScheme } from '@/features/profile/use-theme-scheme';
import { distanceText, fr, loadText } from '@/features/sport/format';
import { useSportContext } from '@/features/sport/hooks';
import { levelLabels, muscleLabels } from '@/features/sport/labels';

import { bmiCategory, bodyMetricLabels, bodySeries, type BodyMetric, type BodyStat } from './body';
import { ChartLegend, DailyBarsChart, PointsChart } from './charts';
import { useBodyOverview, useCaloriesByDay } from './hooks';
import { goalTitle, goalValueText } from './labels';

export const PERIODS = [
  { days: 30, label: '1 mois' },
  { days: 91, label: '3 mois' },
  { days: 182, label: '6 mois' },
  { days: 365, label: '1 an' },
] as const;

const pct = (r: number | null) => (r == null ? null : `${r >= 0 ? '+' : ''}${fr(r * 100, 0)} %`);
const signedText = (n: number, text: (abs: number) => string) =>
  `${n > 0 ? '+' : n < 0 ? '−' : '±'}${text(Math.abs(n))}`;

// ---------------------------------------------------------------------------------------------
// Commandes communes : segments, bouton roue crantée, en-tête de carte avec pastille
// ---------------------------------------------------------------------------------------------

/** Choix exclusif compact (fond gris, segment actif blanc). */
export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  onHeroBg = false,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  onHeroBg?: boolean;
}) {
  return (
    <View
      className={`flex-row rounded-pill p-[3px] ${onHeroBg ? '' : 'self-start bg-surface-2'}`}
      style={onHeroBg ? { backgroundColor: `${onHero}33` } : undefined}
      accessibilityRole="tablist"
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            className={`min-h-[34px] items-center justify-center rounded-pill ${onHeroBg ? 'flex-1 px-s4' : 'px-s12'} ${on ? 'bg-surface' : ''}`}
          >
            <Text
              className={`text-[13px] leading-[17px] ${on ? 'font-bold' : 'font-semibold'} ${on && onHeroBg ? 'text-energy' : ''}`}
              style={!on && onHeroBg ? { color: onHero } : undefined}
              numberOfLines={1}
            >
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Bouton rond d'une carte : roue crantée (réglages) ou « + » (ajout). */
export function GearButton({
  label,
  onPress,
  icon = 'settings',
}: {
  label: string;
  onPress: () => void;
  icon?: 'settings' | 'plus';
}) {
  const scheme = useThemeScheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      className="h-[40px] w-[40px] items-center justify-center rounded-pill bg-surface-2 active:opacity-80"
    >
      <Icon
        name={icon}
        size={18}
        strokeWidth={icon === 'plus' ? 2.6 : 1.9}
        color={semantic.ink[scheme]}
      />
    </Pressable>
  );
}

function CardTitle({
  gradient,
  emoji,
  title,
  right,
}: {
  gradient: GradientName;
  emoji: string;
  title: string;
  right?: ReactNode;
}) {
  return (
    <View className="flex-row items-center gap-s12">
      <EmojiBadge gradient={gradient} emoji={emoji} />
      <Text variant="card-title" accessibilityRole="header" className="flex-1 text-[17px]">
        {title}
      </Text>
      {right}
    </View>
  );
}

/** Pastille en dégradé avec un emoji (même famille que les repas de Nutrition). */
export function EmojiBadge({
  gradient,
  emoji,
  size = 36,
}: {
  gradient: GradientName;
  emoji: string;
  size?: number;
}) {
  return (
    <View
      className="items-center justify-center overflow-hidden"
      style={{ width: size, height: size, borderRadius: Math.round(size * 0.32) }}
    >
      <GradientFill name={gradient} />
      <View>
        <Text style={{ fontSize: Math.round(size * 0.47), lineHeight: Math.round(size * 0.6) }}>
          {emoji}
        </Text>
      </View>
    </View>
  );
}

function Figure({
  label,
  value,
  change,
}: {
  label: string;
  value: string;
  change?: string | null;
}) {
  return (
    <View className="min-w-[90px] flex-1 gap-[2px]">
      <Text variant="caption">{label}</Text>
      <Text className="font-extrabold text-[18px] leading-[23px]" numberOfLines={1}>
        {value}
      </Text>
      {change ? (
        <Text className="font-semibold text-[12px] leading-[15px] text-ink-2">{change}</Text>
      ) : null}
    </View>
  );
}

// ---------------------------------------------------------------------------------------------
// Corps : quatre chiffres, courbe par points
// ---------------------------------------------------------------------------------------------

export function bodyValueText(metric: BodyMetric, v: number, units: 'metric' | 'imperial') {
  if (metric === 'weight' || metric === 'muscle') return weightText(v, units);
  if (metric === 'fat') return `${fr(v, 1)} %`;
  return fr(v, 1);
}

const deltaText = (s: BodyStat, units: 'metric' | 'imperial') => {
  if (s.delta == null) return null;
  if (s.metric === 'fat') return signedText(s.delta, (a) => `${fr(a, 1)} pt`);
  if (s.metric === 'bmi') return signedText(s.delta, (a) => fr(a, 1));
  return signedText(s.delta, (a) => weightText(a, units));
};

/** Quatre cases blanches posées sur l'en-tête : poids, IMC, muscle, gras. */
export function BodyTiles({ onOpen }: { onOpen?: () => void }) {
  const ctx = useSportContext();
  const body = useBodyOverview();
  if (!body.consent || !body.stats) return null;
  const s = body.stats;
  const tiles: { stat: BodyStat; label: string; sub: string | null }[] = [
    { stat: s.weight, label: 'Poids', sub: deltaText(s.weight, ctx.units) },
    { stat: s.bmi, label: 'IMC', sub: s.bmi.value != null ? bmiCategory(s.bmi.value) : null },
    { stat: s.muscle, label: '💪 Muscle', sub: deltaText(s.muscle, ctx.units) },
    { stat: s.fat, label: '💧 Gras', sub: deltaText(s.fat, ctx.units) },
  ];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Ouvrir le suivi du corps"
      disabled={!onOpen}
      onPress={onOpen}
      className="flex-row gap-s8"
    >
      {tiles.map((t) => (
        <View
          key={t.stat.metric}
          className="min-w-0 flex-1 rounded-[18px] bg-surface px-s8 py-s8"
          style={{ boxShadow: '0px 2px 10px rgba(20, 40, 80, 0.06)' }}
        >
          <Text className="text-[12px] leading-[16px] text-ink-2" numberOfLines={1}>
            {t.label}
          </Text>
          <Text className="font-extrabold text-[18px] leading-[23px]" numberOfLines={1}>
            {t.stat.value == null ? '—' : fr(t.stat.value, 1)}
            {t.stat.value != null && t.stat.metric === 'fat' ? (
              <Text className="font-bold text-[12px]"> %</Text>
            ) : null}
          </Text>
          <Text className="font-semibold text-[11.5px] leading-[15px] text-ink-2" numberOfLines={1}>
            {t.sub ?? ' '}
          </Text>
        </View>
      ))}
    </Pressable>
  );
}

/** Courbe du corps : un point par relevé avec sa date, tendance et cible en option. */
export function BodyCurveCard({ days }: { days: number }) {
  const ctx = useSportContext();
  const router = useRouter();
  const body = useBodyOverview();
  const goal = useBodyGoal(ctx.healthConsent);
  const [metric, setMetric] = useState<BodyMetric>('weight');
  const trend = useProfile().data?.preferences.weight_trend ?? false;
  if (!ctx.healthConsent)
    return (
      <Card className="gap-s12">
        <CardTitle gradient="sky" emoji="⚖️" title="Suivi poids" />
        <Text variant="caption">
          Poids, masse grasse et masse musculaire sont des données de santé : elles ne s’affichent
          qu’avec ton accord.
        </Text>
        <LinkRow label="Gérer mon accord santé" onPress={() => router.push('/profil/sante')} />
      </Card>
    );
  const from = addDays(ctx.today, -days);
  const series = bodySeries(body.rows, metric, body.heightM, ctx.timezone).filter(
    (p) => p.date >= from,
  );
  const target =
    metric === 'weight'
      ? (goal.data?.target_weight_kg ?? null)
      : metric === 'fat'
        ? (goal.data?.target_body_fat_pct ?? null)
        : null;
  const format = (v: number) => bodyValueText(metric, v, ctx.units);
  return (
    <Card className="gap-s12">
      <CardTitle
        gradient="sky"
        emoji="⚖️"
        title="Suivi poids"
        right={
          <View className="flex-row gap-s8">
            <GearButton
              label="Réglages du suivi poids"
              onPress={() => router.push('/progression/parametres')}
            />
            <GearButton
              icon="plus"
              label="Ajouter une pesée"
              onPress={() => router.push('/progression/mesure')}
            />
          </View>
        }
      />
      <Segmented
        value={metric}
        onChange={setMetric}
        options={(['weight', 'bmi', 'muscle', 'fat'] as const).map((m) => ({
          value: m,
          label: bodyMetricLabels[m],
        }))}
      />
      {metric === 'bmi' && !body.heightM ? (
        <Text variant="caption">Renseigne ta taille dans ton profil pour calculer ton IMC.</Text>
      ) : series.length === 0 ? (
        <Text variant="caption">
          {body.isPending ? 'Chargement…' : 'Aucun relevé sur la période pour cette mesure.'}
        </Text>
      ) : (
        <PointsChart
          points={series}
          format={format}
          label={`${bodyMetricLabels[metric]} sur ${days} jours`}
          target={target}
          showTrend={trend}
        />
      )}
      <ChartLegend
        items={[
          { dot: 'bg-energy', label: 'Relevé (date sous le point)' },
          ...(trend ? [{ dot: 'bg-ink-2', label: 'Tendance lissée' }] : []),
          ...(target != null ? [{ dot: 'bg-nutrition', label: 'Cible' }] : []),
        ]}
      />
    </Card>
  );
}

function LinkRow({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      className="min-h-[40px] justify-center rounded-pill bg-surface-2 px-s16 active:opacity-80"
    >
      <Text className="font-semibold text-[14px]">{label}</Text>
    </Pressable>
  );
}

// ---------------------------------------------------------------------------------------------
// Calories
// ---------------------------------------------------------------------------------------------

const DAY_INITIALS = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];

export function CaloriesCard() {
  const ctx = useSportContext();
  const router = useRouter();
  const [span, setSpan] = useState<7 | 30>(7);
  const from = addDays(ctx.today, -(span - 1));
  const cal = useCaloriesByDay(from, ctx.today);
  const noted = cal.days.filter((d) => d.kcal != null);
  const avg = noted.length
    ? noted.reduce((s, d) => s + (d.kcal as number), 0) / noted.length
    : null;
  const targets = cal.days.map((d) => d.target).filter((t): t is number => t != null);
  const avgTarget = targets.length ? targets.reduce((a, b) => a + b, 0) / targets.length : null;
  const kcal = (v: number) => `${Math.round(v).toLocaleString('fr-FR')} kcal`;
  return (
    <Card className="gap-s12">
      <CardTitle
        gradient="nutrition"
        emoji="🔥"
        title="Calories"
        right={
          <GearButton
            label="Objectifs nutrition"
            onPress={() => router.push('/nutrition/parametres')}
          />
        }
      />
      <Segmented
        value={span}
        onChange={setSpan}
        options={[
          { value: 7, label: '7 jours' },
          { value: 30, label: '30 jours' },
        ]}
      />
      <View className="flex-row gap-s8">
        <Figure label="Moyenne / jour noté" value={avg != null ? kcal(avg) : '—'} />
        <Figure label="Objectif moyen" value={avgTarget != null ? kcal(avgTarget) : '—'} />
        <Figure label="Jours notés" value={`${noted.length} / ${span}`} />
      </View>
      {!cal.ready ? (
        <Text variant="caption">Chargement…</Text>
      ) : (
        <DailyBarsChart
          target={avgTarget}
          days={cal.days.map((d) => ({
            date: d.date,
            label:
              span === 7
                ? (DAY_INITIALS[new Date(`${d.date}T12:00:00Z`).getUTCDay()] as string)
                : d.date.slice(8, 10),
            value: d.kcal,
            target: d.target,
          }))}
        />
      )}
      <ChartLegend
        items={[
          { dot: 'bg-nutrition', label: 'Calories du jour et évolution' },
          { dot: 'bg-warn', label: 'Au-dessus de l’objectif' },
          { dot: 'bg-ink-2', label: 'Objectif' },
        ]}
      />
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
// Course à pied et musculation : bilan, objectifs, roue crantée
// ---------------------------------------------------------------------------------------------

export interface SportData {
  acts: ActivityRow[];
  sets: ExerciseSetRow[];
  exercises: ExerciseRow[];
  goals: ActivityGoalRow[];
  levels: Partial<Record<ProgressSport, SportLevel>>;
}

function GoalsBlock({
  sport,
  data,
  gradient,
}: {
  sport: ProgressSport;
  data: SportData;
  gradient: GradientName;
}) {
  const ctx = useSportContext();
  const scheme = useThemeScheme();
  const goals = data.goals.filter((g) => g.sport === sport);
  const level = data.levels[sport];
  const names = new Map(data.exercises.map((e) => [e.id, e.name]));
  if (!goals.length)
    return (
      <Text variant="caption">
        {level ? `Niveau ${levelLabels[level].toLowerCase()}. ` : ''}Aucun objectif : touche la roue
        crantée pour en fixer un.
      </Text>
    );
  return (
    <View className="gap-s12">
      <View className="flex-row items-center justify-between">
        <Text variant="caption" className="font-semibold">
          Mes objectifs
        </Text>
        {level ? (
          <View className="rounded-pill bg-surface-2 px-s8 py-[3px]">
            <Text className="font-bold text-[11px]">{levelLabels[level]}</Text>
          </View>
        ) : null}
      </View>
      {goals.map((g) => {
        const p = goalProgress(g, data.acts, data.sets, ctx.today);
        const name = g.exercise_id ? names.get(g.exercise_id) : undefined;
        const stops = gradient === 'recovery' ? 'bg-recovery' : 'bg-energy';
        return (
          <View key={g.id} className="gap-s4">
            <View className="flex-row items-center justify-between gap-s8">
              <Text className="flex-1 font-semibold text-[14.5px]" numberOfLines={2}>
                🎯 {goalTitle(g, ctx.units, name)}
              </Text>
            </View>
            <View className="h-[8px] overflow-hidden rounded-pill bg-surface-2">
              <View
                className={`h-full rounded-pill ${p.reached ? 'bg-ok' : stops}`}
                style={{ width: `${Math.round((p.ratio ?? 0) * 100)}%` }}
              />
            </View>
            <Text variant="caption">
              {p.current == null
                ? 'Pas encore de donnée pour mesurer cet objectif.'
                : p.reached
                  ? `Atteint ✅ · actuel : ${goalValueText(g.metric, p.current, ctx.units)}`
                  : `Actuel : ${goalValueText(g.metric, p.current, ctx.units)}${
                      p.lowerIsBetter
                        ? ` · encore ${goalValueText(g.metric, p.current - p.target, ctx.units)} à gagner`
                        : ` · ${Math.round((p.ratio ?? 0) * 100)} %`
                    }`}
            </Text>
          </View>
        );
      })}
      <Text variant="caption" style={{ color: semantic['ink-2'][scheme] }}>
        {sport === 'running'
          ? 'Temps : meilleur des 12 derniers mois · par semaine : moyenne des 4 dernières.'
          : 'Charge : meilleur 1RM estimé des 90 derniers jours · séances : moyenne des 4 dernières semaines.'}
      </Text>
    </View>
  );
}

export function RunningCard({ days, data }: { days: number; data: SportData }) {
  const ctx = useSportContext();
  const router = useRouter();
  const from = addDays(ctx.today, -(days - 1));
  const prev = previousPeriod(from, ctx.today);
  const run = runningPeriodStats(data.acts, from, ctx.today);
  const before = runningPeriodStats(data.acts, prev.from, prev.to);
  const u = TRAINING_UNIT_LABELS[ctx.units];
  const pace = (s: number | null) =>
    s != null ? `${formatPace(paceToDisplay(s, ctx.units))} ${u.pace}` : '—';
  const paceDelta =
    run.avgPaceSPerKm != null && before.avgPaceSPerKm != null
      ? run.avgPaceSPerKm - before.avgPaceSPerKm
      : null;
  return (
    <Card className="gap-s12">
      <CardTitle
        gradient="sky"
        emoji="🏃"
        title="Course à pied"
        right={
          <GearButton
            label="Réglages course à pied"
            onPress={() =>
              router.push({ pathname: '/progression/activite', params: { sport: 'running' } })
            }
          />
        }
      />
      {run.runs + before.runs === 0 ? (
        <Text variant="caption">Aucune sortie sur la période.</Text>
      ) : (
        <View className="flex-row flex-wrap gap-s8">
          <Figure
            label="Distance"
            value={distanceText(run.distanceM, ctx.units)}
            change={pct(relativeChange(run.distanceM, before.distanceM))}
          />
          <Figure
            label="Allure moy."
            value={pace(run.avgPaceSPerKm)}
            change={
              paceDelta != null && paceDelta !== 0
                ? `${paceDelta < 0 ? '−' : '+'}${formatPace(Math.abs(paceToDisplay(paceDelta, ctx.units)))}`
                : null
            }
          />
          <Figure
            label="Sorties"
            value={String(run.runs)}
            change={pct(relativeChange(run.runs, before.runs))}
          />
          {run.longestM ? (
            <Figure label="Plus longue" value={distanceText(run.longestM, ctx.units)} />
          ) : null}
        </View>
      )}
      <GoalsBlock sport="running" data={data} gradient="sky" />
    </Card>
  );
}

export function StrengthCard({ days, data }: { days: number; data: SportData }) {
  const ctx = useSportContext();
  const router = useRouter();
  const from = addDays(ctx.today, -(days - 1));
  const prev = previousPeriod(from, ctx.today);
  const lifts = data.acts.filter((a) => a.sport === 'strength_training');
  const cur = summarizePeriod(lifts, from, ctx.today);
  const before = summarizePeriod(lifts, prev.from, prev.to);
  const dates = new Map(data.acts.map((a) => [a.id, a.local_date]));
  const byId = new Map(data.exercises.map((e) => [e.id, e]));
  const groups = muscleGroupVolume(
    data.sets,
    new Map(data.exercises.map((e) => [e.id, e.muscle_group as MuscleGroup])),
    dates,
    from,
    ctx.today,
  );
  const groupsBefore = muscleGroupVolume(
    data.sets,
    new Map(data.exercises.map((e) => [e.id, e.muscle_group as MuscleGroup])),
    dates,
    prev.from,
    prev.to,
  );
  const volume = groups.reduce((s, g) => s + g.volumeKg, 0);
  const volumeBefore = groupsBefore.reduce((s, g) => s + g.volumeKg, 0);
  const sets = groups.reduce((s, g) => s + g.sets, 0);
  const trends = [...new Set(data.sets.map((s) => s.exercise_id))]
    .map((id) => exerciseTrend(id, exerciseProgress(id, data.sets, dates), from, ctx.today))
    .filter((t): t is ExerciseTrend => t != null)
    .sort((a, b) => b.sessions - a.sessions)
    .slice(0, 4);
  const volumeText = (kg: number) =>
    kg >= 1000 && ctx.units === 'metric' ? `${fr(kg / 1000, 1)} t` : loadText(kg, ctx.units);
  return (
    <Card className="gap-s12">
      <CardTitle
        gradient="recovery"
        emoji="🏋️"
        title="Musculation"
        right={
          <GearButton
            label="Réglages musculation"
            onPress={() =>
              router.push({
                pathname: '/progression/activite',
                params: { sport: 'strength_training' },
              })
            }
          />
        }
      />
      {cur.sessions + before.sessions === 0 ? (
        <Text variant="caption">Aucune séance de musculation sur la période.</Text>
      ) : (
        <View className="flex-row flex-wrap gap-s8">
          <Figure
            label="Séances"
            value={String(cur.sessions)}
            change={pct(relativeChange(cur.sessions, before.sessions))}
          />
          <Figure
            label="Volume"
            value={volumeText(volume)}
            change={pct(relativeChange(volume, volumeBefore))}
          />
          <Figure label="Séries" value={String(sets)} />
        </View>
      )}
      {trends.length ? (
        <View className="gap-s8">
          <Text variant="caption" className="font-semibold">
            Exercices en progrès
          </Text>
          {trends.map((t) => {
            const value = (n: number) =>
              t.metric === 'reps'
                ? `${fr(n, 0)} rép.`
                : t.metric === 'duration'
                  ? `${fr(n, 0)} s`
                  : loadText(n, ctx.units);
            return (
              <Pressable
                key={t.exerciseId}
                accessibilityRole="button"
                onPress={() =>
                  router.push({ pathname: '/sport/exercices/[id]', params: { id: t.exerciseId } })
                }
                className="flex-row items-center justify-between gap-s8 active:opacity-70"
              >
                <Text className="flex-1 text-[14px]" numberOfLines={1}>
                  {byId.get(t.exerciseId)?.name ?? 'Exercice'}
                </Text>
                <Text className="font-bold text-[14px]">
                  {value(t.first)} → {value(t.last)}{' '}
                  <Text className="font-bold text-[14px] text-ok">{pct(t.change)}</Text>
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      {groups.length ? (
        <Text variant="caption">
          Muscles les plus travaillés :{' '}
          {groups
            .slice(0, 4)
            .map((g) => `${muscleLabels[g.group]} (${g.sets})`)
            .join(', ')}
        </Text>
      ) : null}
      <GoalsBlock sport="strength_training" data={data} gradient="recovery" />
    </Card>
  );
}

/** Records et charge : écrans détaillés existants. */
export function MoreLinks() {
  const router = useRouter();
  return (
    <Card className="gap-s4 py-s12">
      <LinkLine
        emoji="🏆"
        title="Records personnels"
        onPress={() => router.push('/sport/records')}
      />
      <LinkLine
        emoji="❤️"
        title="Charge et forme"
        onPress={() => router.push('/progression/forme')}
      />
    </Card>
  );
}

function LinkLine({
  emoji,
  title,
  onPress,
}: {
  emoji: string;
  title: string;
  onPress: () => void;
}) {
  const scheme = useThemeScheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      className="min-h-touch flex-row items-center gap-s12 active:opacity-70"
    >
      <Text className="text-[18px]">{emoji}</Text>
      <Text className="flex-1 font-semibold text-[15px]">{title}</Text>
      <Icon name="chevron" size={18} color={semantic['ink-2'][scheme]} />
    </Pressable>
  );
}
