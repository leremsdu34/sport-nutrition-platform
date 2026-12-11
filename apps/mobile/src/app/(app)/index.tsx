import { dayTotals, progressAgainstTargets, type TargetProgress } from '@tandem/nutrition-engine';
import { Card, Chip, Text, macros } from '@tandem/ui';
import { Link } from 'expo-router';
import { Pressable, View } from 'react-native';

import { GradientBadge } from '@/components/Gradient';
import { HeroScreen, onHero } from '@/components/HeroScreen';
import { Ring } from '@/components/Ring';
import { DayBriefCard } from '@/features/coach/dailyBriefs';
import { CoordinationCard } from '@/features/coordination/AlertCard';
import { useDayTypes, useEntries, usePlan } from '@/features/nutrition/hooks';
import { dayTypeFor, targetsOf } from '@/features/nutrition/model';
import { useProfile } from '@/features/profile/hooks';
import { useThemeScheme } from '@/features/profile/use-theme-scheme';
import { FormMeasures } from '@/features/recovery/components';
import { sessionTypeLabel } from '@/features/sport/components';
import { useActivities, usePlanned, useSportContext } from '@/features/sport/hooks';
import { longDate, sportLabels } from '@/features/sport/labels';

/**
 * Accueil, direction « Immersif » (choix de Remi du 09/12/2026) : en-tête en dégradé avec la
 * part de la journée mangée et les kcal restantes, puis les synthèses (séance, macros, forme,
 * bilans des coachs, alertes de coordination).
 */
export default function HomeScreen() {
  const { today, ready } = useSportContext();
  const date = longDate(today);
  const name = useProfile().data?.profile.display_name?.trim().split(/\s+/)[0];
  const day = useTodayProgress(today);
  return (
    <HeroScreen
      kicker={date.charAt(0).toUpperCase() + date.slice(1)}
      title={name ? `Salut ${name}` : 'Accueil'}
      hero={<EnergyHero energy={day.progress.find((p) => p.key === 'energy_kcal')} />}
    >
      <View className="gap-s12 md:flex-row">
        <TodaySportCard />
        <MacrosCard progress={day.progress} typeName={day.typeName} ready={day.ready} />
      </View>
      {/* Bilan du jour unique (demande de Remi du 11/12/2026) : fait une fois par le coach,
          ses trois parties s'affichent ici sans nouvelle demande. Forme : sommeil et
          récupération mesurés (Health Connect) rapprochés des séances. */}
      <DayBriefCard section="form" variant="recovery" verdict>
        <FormMeasures />
      </DayBriefCard>
      <View className="gap-s12 md:flex-row">
        <DayBriefCard section="training" />
        <DayBriefCard section="nutrition" />
      </View>
      {/* Moteur de coordination (Phase 8) : contradictions sport ↔ nutrition ↔ récupération. */}
      {ready ? <CoordinationCard today={today} /> : null}
    </HeroScreen>
  );
}

/** Apports du jour face aux objectifs du type de journée (même calcul que l'écran Nutrition). */
function useTodayProgress(today: string) {
  const entries = useEntries(today, today);
  const plan = usePlan(today, today);
  const dayTypes = useDayTypes();
  const ready = Boolean(entries.data && plan.data && dayTypes.data);
  const { type } = dayTypeFor(plan.data?.[0]?.day.day_type_id, dayTypes.data ?? []);
  const progress = ready
    ? progressAgainstTargets(dayTotals(entries.data ?? []), targetsOf(type))
    : [];
  return { ready, progress, typeName: type?.name ?? null };
}

const fr = (n: number) => Math.round(n).toLocaleString('fr-FR');

/** Chiffres de l'en-tête : anneau « part de ta journée » et kcal restantes. */
function EnergyHero({ energy }: { energy: TargetProgress | undefined }) {
  const consumed = energy?.consumed ?? 0;
  const target = energy?.target ?? null;
  const ratio = target ? consumed / target : 0;
  const remaining = energy?.remaining ?? null;
  return (
    <Link href="/nutrition" asChild>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          target && remaining !== null
            ? `${fr(Math.max(0, remaining))} kilocalories restantes sur ${fr(target)}`
            : `${fr(consumed)} kilocalories consommées`
        }
        className="flex-row items-center gap-s20 active:opacity-90"
      >
        <Ring size={108} stroke={10} ratio={ratio} color={onHero} track={`${onHero}40`}>
          <Text className="font-display text-[22px] leading-[26px]" style={{ color: onHero }}>
            {target ? `${Math.round(ratio * 100)} %` : '–'}
          </Text>
          <Text
            className="font-semibold text-[11px] leading-[14px]"
            style={{ color: onHero, opacity: 0.85 }}
          >
            de ta journée
          </Text>
        </Ring>
        <View className="flex-1">
          <Text
            className="font-display text-[46px] leading-[50px]"
            style={{ color: onHero }}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {target && remaining !== null ? fr(Math.max(0, remaining)) : fr(consumed)}
          </Text>
          <Text
            className="font-semibold text-[12px] leading-[16px] tracking-[0.4px]"
            style={{ color: onHero, opacity: 0.9 }}
          >
            {target && remaining !== null
              ? `${remaining >= 0 ? 'KCAL RESTANTES' : 'KCAL AU-DELÀ'} · ${fr(consumed)} / ${fr(target)}`
              : 'KCAL CONSOMMÉES'}
          </Text>
        </View>
      </Pressable>
    </Link>
  );
}

/** Séance du jour (calendrier sportif, Phase 4) : pastille, horaire, titre, détails. */
function TodaySportCard() {
  const ctx = useSportContext();
  const planned = usePlanned(ctx.today, ctx.today);
  const done = useActivities({ from: ctx.today, to: ctx.today });
  const open = (planned.data ?? []).filter((p) => p.status === 'planned');
  const first = open[0];
  const details = first
    ? [
        first.planned_distance_m
          ? `${(first.planned_distance_m / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} km`
          : null,
        first.planned_duration_min ? `${first.planned_duration_min} min` : null,
        sportLabels[first.sport],
      ]
        .filter(Boolean)
        .join(' · ')
    : null;
  return (
    <Link href="/sport" asChild>
      <Pressable accessibilityRole="button" className="active:opacity-80 md:flex-1">
        <Card className="gap-s8 md:flex-1">
          <View className="flex-row items-center gap-s12">
            <GradientBadge name="sky" icon="sport" size={52} />
            <View className="flex-1">
              <Text variant="caption" className="text-[13.5px]">
                {first?.start_time
                  ? `Aujourd’hui · ${first.start_time.slice(0, 5)}`
                  : 'Aujourd’hui'}
              </Text>
              <Text
                className="font-extrabold text-[18px] leading-[23px]"
                accessibilityRole="header"
                numberOfLines={2}
              >
                {planned.isPending
                  ? '…'
                  : first
                    ? (first.title ?? sessionTypeLabel(first) ?? sportLabels[first.sport])
                    : 'Pas de séance prévue'}
              </Text>
              {details ? (
                <Text variant="caption" className="text-[13.5px]">
                  {details}
                </Text>
              ) : null}
            </View>
            {first ? (
              <Chip
                label={open.length > 1 ? `${open.length} prévues` : 'Prévue'}
                variant="accent"
              />
            ) : null}
          </View>
          {done.data?.length ? (
            <Text variant="caption">
              {done.data.length} activité{done.data.length > 1 ? 's' : ''} enregistrée
              {done.data.length > 1 ? 's' : ''} aujourd’hui.
            </Text>
          ) : null}
        </Card>
      </Pressable>
    </Link>
  );
}

const macroRings = [
  { key: 'protein_g', label: 'Protéines', color: macros.protein },
  { key: 'carbs_g', label: 'Glucides', color: macros.carbs },
  { key: 'fat_g', label: 'Lipides', color: macros.fat },
  { key: 'fiber_g', label: 'Fibres', color: macros.fiber },
] as const;

/** Macros du jour en quatre anneaux (couleurs de macros fixes). */
function MacrosCard({
  progress,
  typeName,
  ready,
}: {
  progress: TargetProgress[];
  typeName: string | null;
  ready: boolean;
}) {
  const scheme = useThemeScheme();
  return (
    <Link href="/nutrition" asChild>
      <Pressable accessibilityRole="button" className="active:opacity-80 md:flex-1">
        <Card className="gap-s12 md:flex-1">
          <View className="flex-row flex-wrap items-center justify-between gap-s8">
            <Text variant="card-title" accessibilityRole="header">
              Macros du jour
            </Text>
            {typeName ? <Text variant="caption">{typeName}</Text> : null}
          </View>
          {ready ? (
            <View className="flex-row justify-between">
              {macroRings.map((m) => {
                const p = progress.find((x) => x.key === m.key);
                const consumed = p?.consumed ?? 0;
                return (
                  <View
                    key={m.key}
                    accessible
                    accessibilityLabel={`${m.label} : ${fr(consumed)} grammes${p?.target ? ` sur ${fr(p.target)}` : ''}`}
                    className="flex-1 items-center gap-s4"
                  >
                    <Ring
                      size={56}
                      stroke={7}
                      ratio={p?.ratio ?? 0}
                      color={m.color[scheme]}
                      track={`${m.color[scheme]}26`}
                    />
                    <Text className="font-extrabold text-[15px] leading-[19px]">
                      {fr(consumed)} g
                    </Text>
                    <Text variant="label">{m.label}</Text>
                  </View>
                );
              })}
            </View>
          ) : (
            <Text variant="secondary">…</Text>
          )}
        </Card>
      </Pressable>
    </Link>
  );
}
