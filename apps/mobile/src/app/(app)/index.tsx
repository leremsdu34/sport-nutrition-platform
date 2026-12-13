import { dayTotals, progressAgainstTargets, type TargetProgress } from '@tandem/nutrition-engine';
import { Card, Chip, Text, macros } from '@tandem/ui';
import { Link, useRouter } from 'expo-router';
import { Pressable, View } from 'react-native';

import { GradientBadge } from '@/components/Gradient';
import { HeroScreen } from '@/components/HeroScreen';
import { Ring } from '@/components/Ring';
import { DayBriefCard } from '@/features/coach/dailyBriefs';
import { CoordinationCard } from '@/features/coordination/AlertCard';
import { useDayTypes, useEntries, usePlan } from '@/features/nutrition/hooks';
import { carbLevelShort } from '@/features/nutrition/labels';
import { dayTypeFor, targetsOf } from '@/features/nutrition/model';
type CarbLevel = 'low' | 'moderate' | 'high';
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
 * synthèses (séance, macros, corps, forme, bilans des coachs, alertes de coordination).
 */
export default function HomeScreen() {
  const { today, ready } = useSportContext();
  const date = longDate(today);
  const name = useProfile().data?.profile.display_name?.trim().split(/\s+/)[0];
  const day = useTodayProgress(today);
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
        <MacrosCard progress={day.progress} typeName={day.typeName} level={day.level} ready={day.ready} />
      </View>
      {/* Suivi du corps (demande de Remi du 12/12/2026) : un appui ouvre Progression. */}
      <HomeBodyCard />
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
  return { ready, progress, typeName: type?.name ?? null, level: type?.carb_level ?? null };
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

// Maquettes temporaires (13/12/2026) : ?v=A|B|C pour les captures.
const variant =
  typeof window !== 'undefined' && window.location?.search
    ? (new URLSearchParams(window.location.search).get('v') ?? 'A')
    : 'A';

function LevelSteps({ level }: { level: CarbLevel | null }) {
  const n = level === 'low' ? 1 : level === 'moderate' ? 2 : level === 'high' ? 3 : 0;
  return (
    <View className="flex-row items-end gap-[3px]">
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

function MacrosCard({
  progress,
  typeName,
  level,
  ready,
}: {
  progress: TargetProgress[];
  typeName: string | null;
  level: CarbLevel | null;
  ready: boolean;
}) {
  const scheme = useThemeScheme();
  const kcal = progress.find((x) => x.key === 'energy_kcal');
  const levelTxt = level ? carbLevelShort[level] : null;
  const header = (
    <View className="flex-row items-center gap-s12">
      <GradientBadge name="nutrition" icon="nutrition" size={52} />
      <View className="flex-1">
        <Text variant="caption" className="text-[13.5px]">
          Aujourd’hui
        </Text>
        <Text className="font-extrabold text-[18px] leading-[23px]" accessibilityRole="header">
          Nutrition
        </Text>
        {variant === 'B' && typeName ? (
          <View className="flex-row items-center gap-s8">
            <LevelSteps level={level} />
            <Text variant="caption" className="text-[13.5px]" numberOfLines={1}>
              {levelTxt ?? typeName}
            </Text>
          </View>
        ) : variant !== 'B' && typeName ? (
          <Text variant="caption" className="text-[13.5px]" numberOfLines={1}>
            {variant === 'C' && kcal?.target
              ? `${typeName} · ${fr(kcal.consumed ?? 0)} / ${fr(kcal.target)} kcal`
              : typeName}
          </Text>
        ) : null}
      </View>
      {variant === 'A' && levelTxt ? <Chip label={levelTxt} variant="accent" /> : null}
      {variant === 'B' && kcal?.target ? (
        <View className="items-end">
          <Text className="font-extrabold text-[16px] leading-[20px]">{fr(kcal.consumed ?? 0)}</Text>
          <Text variant="label">/ {fr(kcal.target)} kcal</Text>
        </View>
      ) : null}
      {variant === 'C' && typeName ? (
        <View className="items-center gap-[2px] rounded-[14px] bg-surface-2 px-s8 py-s4">
          <LevelSteps level={level} />
          <Text variant="label" className="text-[10.5px]">
            {levelTxt}
          </Text>
        </View>
      ) : null}
    </View>
  );
  return (
    <Link href="/nutrition" asChild>
      <Pressable accessibilityRole="button" className="active:opacity-80 md:flex-1">
        <Card className="gap-s12 md:flex-1">
          {header}
          {ready ? (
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
                      size={variant === 'B' ? 66 : 62}
                      stroke={variant === 'B' ? 6 : 7}
                      ratio={p?.ratio ?? 0}
                      color={color}
                      track={`${color}26`}
                    >
                      {variant === 'B' ? (
                        <View className="items-center">
                          <Text className="font-extrabold text-[15px] leading-[18px]">
                            {fr(consumed)}
                          </Text>
                          <Text variant="label" className="text-[10.5px] leading-[13px]">
                            /{target ? fr(target) : '–'} g
                          </Text>
                        </View>
                      ) : (
                        <View className="items-center">
                          <Text className="font-extrabold text-[14px] leading-[17px]">
                            {target ? fr(target) : '–'}
                          </Text>
                          <Text variant="label" className="text-[10px] leading-[12px]">
                            {variant === 'C' ? 'objectif' : 'g'}
                          </Text>
                        </View>
                      )}
                    </Ring>
                    {variant === 'B' ? null : (
                      <Text
                        className={`font-extrabold ${variant === 'C' ? 'text-[13px]' : 'text-[15px]'} leading-[19px]`}
                        numberOfLines={1}
                      >
                        {variant === 'C' && target
                          ? `reste ${fr(Math.max(0, target - consumed))} g`
                          : `${fr(consumed)} g`}
                      </Text>
                    )}
                    <Text variant="label">
                      {m.label}
                    </Text>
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
