import { dayTotals, progressAgainstTargets } from '@tandem/nutrition-engine';
import { addDays } from '@tandem/domain';
import { Button, Card, Chip, Icon, Text, macros, semantic } from '@tandem/ui';
import { Link, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { GradientBadge } from '@/components/Gradient';
import { HeroScreen } from '@/components/HeroScreen';
import { Ring } from '@/components/Ring';
import { DayBriefCard } from '@/features/coach/dailyBriefs';
import { CoordinationCard } from '@/features/coordination/AlertCard';
import { CarbLevelSteps, DayTypeOptions } from '@/features/nutrition/DayTypeChoice';
import { useDayTypes, useEntries, useNutritionMutation, usePlan } from '@/features/nutrition/hooks';
import { carbLevelLabels, carbLevelShort } from '@/features/nutrition/labels';
import { dayTypeFor, targetsOf } from '@/features/nutrition/model';
import { useProfile } from '@/features/profile/hooks';
import { HomeBodyCard } from '@/features/progression/HomeBodyCard';
import { useThemeScheme } from '@/features/profile/use-theme-scheme';
import { FormMeasures } from '@/features/recovery/components';
import { sessionTypeLabel } from '@/features/sport/components';
import { useActivities, usePlanned, useSportContext } from '@/features/sport/hooks';
import { longDate, sportLabels } from '@/features/sport/labels';

/**
 * Accueil, direction « Immersif » (choix de Remi du 09/12/2026) : en-tête en dégradé (sans
 * pourcentage ni kcal depuis le 12/12/2026, roue crantée à gauche du « + »), puis les
 * synthèses (séance, nutrition, corps, forme, bilans des coachs, alertes de coordination).
 */
export default function HomeScreen() {
  const { today, ready } = useSportContext();
  const date = longDate(today);
  const name = useProfile().data?.profile.display_name?.trim().split(/\s+/)[0];
  const router = useRouter();
  return (
    <HeroScreen
      kicker={date.charAt(0).toUpperCase() + date.slice(1)}
      title={name ? `Salut ${name}` : 'Accueil'}
      actions={[
        {
          icon: 'settings',
          label: 'Paramètres de l’accueil',
          onPress: () => router.push('/profil/accueil'),
        },
      ]}
    >
      <View className="gap-s12 md:flex-row">
        <TodaySportCard />
        <NutritionCard today={today} />
      </View>
      {/* Suivi du corps (demande de Remi du 12/12/2026) : un appui ouvre Progression. */}
      <HomeBodyCard />
      {/* Bilan du jour unique (demande de Remi du 11/12/2026) : fait une fois par le coach,
          ses trois parties s'affichent ici sans nouvelle demande. Forme : sommeil et
          récupération mesurés (Health Connect) rapprochés des séances. */}
      <DayBriefCard section="form" verdict>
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

/** Apports d'une date face aux objectifs de son type de journée (même calcul que l'écran Nutrition). */
function useDayProgress(date: string) {
  const entries = useEntries(date, date);
  const plan = usePlan(date, date);
  const dayTypes = useDayTypes();
  const ready = Boolean(entries.data && plan.data && dayTypes.data);
  const { type, fromPlan } = dayTypeFor(plan.data?.[0]?.day.day_type_id, dayTypes.data ?? []);
  const progress = ready
    ? progressAgainstTargets(dayTotals(entries.data ?? []), targetsOf(type))
    : [];
  return { ready, progress, type, fromPlan, dayTypes: dayTypes.data ?? [] };
}

const fr = (n: number) => Math.round(n).toLocaleString('fr-FR');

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

/**
 * Carte Nutrition (demande de Remi du 13/12/2026), sur le modèle de la carte Sport :
 * pastille, jour, titre « Nutrition », niveau de glucides du type de journée en pastille
 * (LOW / MODERATE / HIGH), puis quatre anneaux « mangé / objectif » (couleurs de macros fixes).
 * Depuis le 16/12/2026 (demande de Remi), on y change le jour (‹ ›) et le type de journée
 * (la pastille ouvre la liste des types, comme dans Nutrition) sans quitter l'Accueil.
 */
function NutritionCard({ today }: { today: string }) {
  const scheme = useThemeScheme();
  const router = useRouter();
  const [picked, setPicked] = useState<string | null>(null);
  const date = picked ?? today;
  const isToday = date === today;
  const day = useDayProgress(date);
  const { type, progress, ready } = day;
  const level = type?.carb_level ?? null;
  const [choosing, setChoosing] = useState(false);
  const setType = useNutritionMutation((s, id: string | null) => s.setPlanDayType(date, id));
  const label = longDate(date);
  const dayLabel = isToday
    ? 'Aujourd’hui'
    : date === addDays(today, 1)
      ? 'Demain'
      : date === addDays(today, -1)
        ? 'Hier'
        : label.charAt(0).toUpperCase() + label.slice(1);
  const go = (d: string | null) => {
    setPicked(d === today ? null : d);
    setChoosing(false);
  };
  const open = () =>
    router.push(isToday ? '/nutrition' : { pathname: '/nutrition/jour', params: { date } });
  return (
    <Card className="gap-s12 md:flex-1">
      <View className="flex-row items-center gap-s12">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Nutrition, ${dayLabel}${type ? `, ${type.name}` : ''}`}
          accessibilityHint="Ouvre le journal de ce jour"
          onPress={open}
          className="flex-1 flex-row items-center gap-s12 active:opacity-80"
        >
          <GradientBadge name="nutrition" icon="nutrition" size={52} />
          <View className="flex-1">
            <Text variant="caption" className="text-[13.5px]" numberOfLines={1}>
              {dayLabel}
            </Text>
            <Text className="font-extrabold text-[18px] leading-[23px]" accessibilityRole="header">
              Nutrition
            </Text>
            {type ? (
              <Text variant="caption" className="text-[13.5px]" numberOfLines={1}>
                {type.name}
              </Text>
            ) : null}
          </View>
        </Pressable>
        {day.dayTypes.length ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Type de journée : ${level ? carbLevelLabels[level] : type?.name ?? 'aucun'}`}
            accessibilityHint="Changer le type de journée"
            accessibilityState={{ expanded: choosing }}
            onPress={() => setChoosing((v) => !v)}
            className={`min-h-touch flex-row items-center gap-s4 rounded-pill px-s12 active:opacity-80 ${
              choosing ? 'bg-energy/10' : 'bg-surface-2'
            }`}
          >
            <CarbLevelSteps level={level} />
            <Text variant="label" className="text-[12.5px]">
              {level ? carbLevelShort[level] : 'AUTRE'}
            </Text>
            <View style={{ transform: [{ rotate: choosing ? '-90deg' : '90deg' }] }}>
              <Icon name="chevron" size={14} strokeWidth={2.4} color={semantic.energy[scheme]} />
            </View>
          </Pressable>
        ) : null}
      </View>
      {choosing ? (
        <DayTypeOptions
          type={type}
          fromPlan={day.fromPlan}
          dayTypes={day.dayTypes}
          onPick={(id) => {
            setType.mutate(id);
            setChoosing(false);
          }}
          onManage={() => router.push('/nutrition/journees')}
        />
      ) : null}
      <View className="flex-row items-center gap-s8">
        <Button label="‹" variant="outline" size={36} accessibilityLabel="Jour précédent" onPress={() => go(addDays(date, -1))} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={isToday ? 'Aujourd’hui' : `${label}, revenir à aujourd’hui`}
          accessibilityLiveRegion="polite"
          onPress={() => go(null)}
          disabled={isToday}
          className="min-h-[36px] flex-1 items-center justify-center rounded-pill bg-surface-2 px-s12 active:opacity-80"
        >
          <Text variant="label" className="text-[13.5px]" numberOfLines={1}>
            {dayLabel}
          </Text>
        </Pressable>
        <Button label="›" variant="outline" size={36} accessibilityLabel="Jour suivant" onPress={() => go(addDays(date, 1))} />
      </View>
      {ready ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Ouvrir le journal" onPress={open} className="active:opacity-80">
          <View className="flex-row justify-between">
            {macroRings.map((m) => {
              const p = progress.find((x) => x.key === m.key);
                const consumed = p?.consumed ?? 0;
                const target = p?.target ?? null;
                const color = m.color[scheme];
                return (
                  <View
                    key={m.key}
                    accessible
                    accessibilityLabel={`${m.label} : ${fr(consumed)} grammes${target ? ` sur ${fr(target)}` : ''}`}
                    className="flex-1 items-center gap-s4"
                  >
                    <Ring
                      size={66}
                      stroke={6}
                      ratio={p?.ratio ?? 0}
                      color={color}
                      track={`${color}26`}
                    >
                      <Text className="font-extrabold text-[15px] leading-[18px]">
                        {fr(consumed)}
                      </Text>
                      <Text variant="label" className="text-[10.5px] leading-[13px]">
                        /{target ? fr(target) : '–'} g
                      </Text>
                    </Ring>
                    <Text variant="label">{m.label}</Text>
                  </View>
                );
              })}
          </View>
        </Pressable>
      ) : (
        <Text variant="secondary">…</Text>
      )}
    </Card>
  );
}
