import type { ProgressSport, SportLevel } from '@tandem/domain';
import { ChoiceChip } from '@tandem/ui';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { HeroScreen } from '@/components/HeroScreen';
import {
  useActivityGoals,
  useActivityLevels,
  useProgressionLayout,
} from '@/features/progression/hooks';
import {
  BodyCurveCard,
  BodyTiles,
  CaloriesCard,
  MoreLinks,
  PERIODS,
  RunningCard,
  Segmented,
  StrengthCard,
  type SportData,
} from '@/features/progression/sections';
import { QueryState } from '@/features/sport/components';
import { useActivities, useExercises, useSets, useSportContext } from '@/features/sport/hooks';
import { longDate } from '@/features/sport/labels';

const VIEWS = [
  { value: 'corps', label: '⚖️ Corps' },
  { value: 'calories', label: '🔥 Calories' },
  { value: 'course', label: '🏃 Course' },
  { value: 'muscu', label: '🏋️ Muscu' },
] as const;
type ProgressView = (typeof VIEWS)[number]['value'];
const isView = (v: unknown): v is ProgressView => VIEWS.some((x) => x.value === v);

/**
 * Progression, refonte du 12/12/2026 (demande de Remi) : en-tête « Immersif » avec poids, IMC,
 * masse musculaire et masse grasse, courbe par points, calories par jour, bilans course et
 * musculation avec objectifs. Deux affichages au choix dans la roue crantée : fil de cartes
 * (maquette B) ou onglets Corps / Calories / Course / Muscu (maquette A).
 */
export default function ProgressionScreen() {
  const ctx = useSportContext();
  const router = useRouter();
  const layout = useProgressionLayout();
  const params = useLocalSearchParams<{ vue?: string }>();
  // L'onglet ouvert vit dans l'adresse : la carte « Suivi poids » de l'accueil ouvre ?vue=corps.
  const view: ProgressView = isView(params.vue) ? params.vue : 'corps';
  const setView = (v: ProgressView) => router.setParams({ vue: v });
  const [days, setDays] = useState<number>(91);
  const date = longDate(ctx.today);
  const tabs = layout === 'tabs';
  const show = (v: ProgressView) => !tabs || view === v;

  return (
    <HeroScreen
      kicker={date.charAt(0).toUpperCase() + date.slice(1)}
      title="Progression"
      actions={[
        {
          icon: 'settings',
          label: 'Paramètres de la progression',
          onPress: () => router.push('/progression/parametres'),
        },
      ]}
      hero={
        <View className="gap-s16">
          {tabs ? <Segmented onHeroBg value={view} onChange={setView} options={VIEWS} /> : null}
          {show('corps') ? <BodyTiles /> : null}
        </View>
      }
    >
      {show('calories') && tabs ? null : (
        <View className="flex-row flex-wrap gap-s8">
          {PERIODS.map((p) => (
            <ChoiceChip
              key={p.days}
              label={p.label}
              selected={days === p.days}
              onPress={() => setDays(p.days)}
            />
          ))}
        </View>
      )}
      {show('corps') ? <BodyCurveCard days={days} /> : null}
      {show('calories') ? <CaloriesCard /> : null}
      {show('course') || show('muscu') ? (
        <SportSections days={days} only={tabs ? view : null} />
      ) : null}
      {!tabs || view === 'course' || view === 'muscu' ? <MoreLinks /> : null}
    </HeroScreen>
  );
}

function SportSections({ days, only }: { days: number; only: ProgressView | null }) {
  const acts = useActivities({});
  const sets = useSets();
  const exercises = useExercises();
  const goals = useActivityGoals();
  const levels = useActivityLevels();
  const levelMap = useMemo(() => {
    const m: Partial<Record<ProgressSport, SportLevel>> = {};
    for (const l of levels.data ?? []) m[l.sport as ProgressSport] = l.level;
    return m;
  }, [levels.data]);
  return (
    <QueryState query={acts} label="tes activités">
      {(a) => (
        <QueryState query={sets} label="tes séries">
          {(s) => (
            <QueryState query={exercises} label="les exercices">
              {(ex) => {
                const data: SportData = {
                  acts: a,
                  sets: s,
                  exercises: ex,
                  goals: goals.data ?? [],
                  levels: levelMap,
                };
                return (
                  <>
                    {only == null || only === 'course' ? (
                      <RunningCard days={days} data={data} />
                    ) : null}
                    {only == null || only === 'muscu' ? (
                      <StrengthCard days={days} data={data} />
                    ) : null}
                  </>
                );
              }}
            </QueryState>
          )}
        </QueryState>
      )}
    </QueryState>
  );
}
