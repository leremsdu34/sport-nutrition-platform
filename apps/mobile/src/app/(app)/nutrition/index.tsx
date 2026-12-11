import type { DayTypeRow, FoodEntryRow, FoodItemRow, PlanItemRow } from '@tandem/api-client';
import { addDays, MEAL_SLOT_ORDER, type MealSlot } from '@tandem/domain';
import {
  comparePlanToActual,
  dayTotals,
  entryNutrients,
  mealKey,
  mealScoreDetail,
  mealSplitOf,
  mealTargets,
  progressAgainstTargets,
  sumNutrients,
  DAY_TOTALS_ALGORITHM,
  type MealSplit,
  type MealSplitSlot,
} from '@tandem/nutrition-engine';
import { Button, Card, CardHeader, Icon, ProvenanceBadge, Text, semantic, themeStyle } from '@tandem/ui';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { Modal, Pressable, View } from 'react-native';

import { GradientBadge } from '@/components/Gradient';
import { HeroScreen, onHero } from '@/components/HeroScreen';
import { useHasTopBar } from '@/components/Screen';
import { TextField } from '@/components/TextField';
import { MealCoachCard } from '@/features/coach/MealCoachCard';
import {
  FoodRow,
  FoodSourceBadge,
  MealScoreExplanation,
  MealScoreFace,
  missingValues,
  MissingValuesNote,
  macroLine,
  MacroTotals,
} from '@/features/nutrition/components';
import {
  useDayTypes,
  useEntries,
  useHydration,
  nutritionErrorMessage,
  useLibrary,
  useNutritionMutation,
  usePlan,
} from '@/features/nutrition/hooks';
import { Chevron, DaySummary, DayTargetsDetail, IconButton, StarButton, SwipeToDelete, TargetZoneList, ThinBar } from '@/features/nutrition/journal';
import { carbLevelShort, DEFAULT_SLOTS, mealSlotLabels } from '@/features/nutrition/labels';
import { useMealAnchor } from '@/features/nutrition/meal-anchor';
import {
  dayTypeFor,
  favoriteLinesFromEntries,
  lineName,
  quantityText,
  storedLineNutrients,
  storedLinesToEntries,
  targetsOf,
  type RecipeBookEntry,
} from '@/features/nutrition/model';
import { ErrorText, QueryState, SportScreen } from '@/features/sport/components';
import { useThemeScheme } from '@/features/profile/use-theme-scheme';
import { useSportContext } from '@/features/sport/hooks';
import { longDate } from '@/features/sport/labels';

/**
 * Nutrition (spec Phase 1) : « Que me reste-t-il à manger ? ». Écran allégé (07/12/2026) :
 * anneau des kcal restantes et mini-jauges, repas compacts avec « + » ; les rubriques
 * (semaine, recettes, types de journée, modèles, favoris, bilan, aliments) sont derrière la roue crantée.
 */
export default function NutritionScreen() {
  const ctx = useSportContext();
  // Ouvert depuis la semaine : /nutrition/jour?date=AAAA-MM-JJ.
  const params = useLocalSearchParams<{ date?: string }>();
  const [picked, setDate] = useState<string | null>(params.date ?? null);
  const date = picked ?? ctx.today;
  const entries = useEntries(date, date);
  const plan = usePlan(date, date);
  const dayTypes = useDayTypes();
  const planFoodIds = useMemo(
    () => (plan.data ?? []).flatMap((d) => d.items.flatMap((i) => (i.food_item_id ? [i.food_item_id] : []))),
    [plan.data],
  );
  const library = useLibrary(planFoodIds);
  const query = {
    isPending: !ctx.ready || entries.isPending || plan.isPending || dayTypes.isPending || library.isPending,
    isError: entries.isError || plan.isError || dayTypes.isError || library.isError,
    data:
      entries.data && plan.data && dayTypes.data && library.data
        ? { entries: entries.data, plan: plan.data[0] ?? null, dayTypes: dayTypes.data, library: library.data }
        : undefined,
    refetch: () => {
      void entries.refetch();
      void plan.refetch();
      void dayTypes.refetch();
      library.refetch();
    },
  };
  const label = longDate(date);
  const router = useRouter();
  const openSettings = useCallback(
    () => router.push({ pathname: '/nutrition/parametres', params: { date } }),
    [router, date],
  );
  const hasTopBar = useHasTopBar();
  const dayLabel = date === ctx.today ? 'Aujourd’hui' : label.charAt(0).toUpperCase() + label.slice(1);
  const content = (
    <QueryState query={query} label="ton journal">
      {(d) => (
        <Day
          date={date}
          {...d}
          // Coach IA juste après les repas (demande de Remi du 07/12/2026).
          coach={<MealCoachCard date={date} />}
        />
      )}
    </QueryState>
  );
  if (hasTopBar) {
    // Écran racine : en-tête « Immersif » en dégradé, roue crantée à gauche du « + »
    // (demandes de Remi du 09/12/2026), navigation entre les jours dans l'en-tête.
    return (
      <HeroScreen
        kicker={date === ctx.today ? longDate(date).replace(/^./, (c) => c.toUpperCase()) : 'Ton journal'}
        title="Nutrition"
        actions={[{ icon: 'settings', label: 'Paramètres nutrition', onPress: openSettings }]}
        hero={
          <View className="flex-row items-center gap-s8">
            <HeroPill label="‹" a11y="Jour précédent" onPress={() => setDate(addDays(date, -1))} />
            <HeroPill
              label={dayLabel}
              a11y={date === ctx.today ? 'Aujourd’hui' : `${label}, revenir à aujourd’hui`}
              onPress={() => setDate(null)}
              disabled={date === ctx.today}
              grow
            />
            <HeroPill label="›" a11y="Jour suivant" onPress={() => setDate(addDays(date, 1))} />
          </View>
        }
      >
        {content}
      </HeroScreen>
    );
  }
  return (
    <SportScreen title="Nutrition">
      <View className="flex-row items-center gap-s8">
        <Button label="‹" variant="outline" size={36} accessibilityLabel="Jour précédent" onPress={() => setDate(addDays(date, -1))} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={date === ctx.today ? 'Aujourd’hui' : `${label}, revenir à aujourd’hui`}
          accessibilityLiveRegion="polite"
          onPress={() => setDate(null)}
          disabled={date === ctx.today}
          className="min-h-[36px] flex-1 items-center justify-center rounded-pill bg-surface-2 px-s12 active:opacity-80"
        >
          <Text variant="heading" numberOfLines={1}>
            {dayLabel}
          </Text>
        </Pressable>
        <Button label="›" variant="outline" size={36} accessibilityLabel="Jour suivant" onPress={() => setDate(addDays(date, 1))} />
        {/* Journal d'une date ouvert depuis la semaine (sans en-tête) : roue crantée ici. */}
        <IconButton icon="settings" tone="soft" size={40} label="Paramètres nutrition" onPress={openSettings} />
      </View>
      {content}
    </SportScreen>
  );
}

/** Niveau de glucides en trois crans (bas, modéré, élevé), couleur des glucides. */
function CarbLevelSteps({ level }: { level: DayTypeRow['carb_level'] }) {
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

const carbLevelText = (level: DayTypeRow['carb_level']) =>
  level === 'low' ? 'Glucides bas' : level === 'moderate' ? 'Glucides modérés' : level === 'high' ? 'Glucides élevés' : 'Glucides libres';

/**
 * Résumé d'un type : son niveau écrit (LOW, MODERATE, HIGH ou AUTRE, comme Remi le veut le
 * 09/12/2026) puis les objectifs clés.
 */
const dayTypeSummary = (t: DayTypeRow, full = false) =>
  [
    t.carb_level ? carbLevelShort[t.carb_level] : 'AUTRE',
    t.energy_kcal ? `${Math.round(t.energy_kcal).toLocaleString('fr-FR')} kcal` : null,
    full && t.protein_g ? `P ${Math.round(t.protein_g)}` : null,
    full && t.carbs_g ? `G ${Math.round(t.carbs_g)}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

/** Cadre du type de journée et choix du type (refonte du 09/12/2026). */
function DayTypePicker({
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
      ) : null}
    </View>
  );
}

/** Pictogramme d'un repas (direction « Immersif », choix de Remi du 09/12/2026). */
const mealEmoji: Record<MealSlot, string> = {
  breakfast: '🥣',
  lunch: '🍽️',
  snack: '🍎',
  pre_workout: '⚡',
  post_workout: '💪',
  dinner: '🌙',
  custom: '🍴',
};

function MealIcon({ slot }: { slot: MealSlot }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="h-[44px] w-[44px] items-center justify-center rounded-[14px] bg-surface-2"
    >
      <Text className="text-[22px] leading-[28px]">{mealEmoji[slot]}</Text>
    </View>
  );
}

/** Bouton translucide de l'en-tête en dégradé (navigation entre les jours). */
function HeroPill({
  label,
  a11y,
  onPress,
  disabled = false,
  grow = false,
}: {
  label: string;
  a11y: string;
  onPress: () => void;
  disabled?: boolean;
  grow?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      accessibilityLiveRegion={grow ? 'polite' : undefined}
      onPress={onPress}
      disabled={disabled}
      className={`h-[40px] items-center justify-center rounded-pill px-s16 active:opacity-80 ${grow ? 'flex-1' : 'w-[48px]'}`}
      style={{ backgroundColor: `${onHero}2E`, borderWidth: 1, borderColor: `${onHero}66` }}
    >
      <Text className="font-bold text-[16px] leading-[20px]" style={{ color: onHero }} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Fenêtre d'explication de l'émoticône d'un repas, ouverte en touchant l'émoticône (Remi, 08/12/2026). */
function ScorePopup({
  visible,
  title,
  score,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  score: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  const scheme = useThemeScheme();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      {/* Sur le web, la Modal sort du thème : on y réapplique les variables de couleur. */}
      <View style={themeStyle(scheme)} className="flex-1 items-center justify-center px-s16">
        <Pressable accessibilityLabel="Fermer" onPress={onClose} className="absolute inset-0 bg-scrim/40" />
        <View accessibilityViewIsModal className="w-full max-w-[420px] gap-s12 rounded-card bg-surface p-s16">
          <View className="flex-row items-center gap-s8">
            <Text variant="heading">{title}</Text>
            {score}
          </View>
          {children}
          <Button label="Fermer" variant="outline" size={36} onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

/** Repas dont les objectifs sont fixés à la main (grammes, kcal) dans le type de journée. */
const fixedMeal = (split: MealSplit, slot: MealSlot) =>
  !!split.macros?.[slot as MealSplitSlot];

function Day({
  date,
  entries,
  plan,
  dayTypes,
  library,
  coach,
}: {
  date: string;
  coach: ReactNode;
  entries: FoodEntryRow[];
  plan: { day: { id: string; day_type_id: string | null }; items: PlanItemRow[] } | null;
  dayTypes: DayTypeRow[];
  library: { foods: Map<string, FoodItemRow>; recipes: Map<string, RecipeBookEntry> };
}) {
  const router = useRouter();
  const { type, fromPlan } = dayTypeFor(plan?.day.day_type_id, dayTypes);
  const targets = targetsOf(type);
  const split = mealSplitOf(type?.meal_split);
  const totals = dayTotals(entries);
  const progress = progressAgainstTargets(totals, targets);
  const [choosing, setChoosing] = useState(false);
  const [details, setDetails] = useState(false);
  const [explained, setExplained] = useState<string | null>(null);
  const [faceOpen, setFaceOpen] = useState<string | null>(null);
  // Repas favori : étoile touchée (nom à saisir), puis nom enregistré, par repas affiché.
  const [starring, setStarring] = useState<string | null>(null);
  const [starred, setStarred] = useState<Record<string, string>>({});
  const remove = useNutritionMutation((s, id: string) => s.deleteEntry(id));
  const setType = useNutritionMutation((s, id: string | null) => s.setPlanDayType(date, id));
  const log = useNutritionMutation((s, inputs: Parameters<typeof s.addEntries>[0]) => s.addEntries(inputs));
  // Au retour de la saisie, l'écran reste sur le repas en cours (Remi, 11/12/2026).
  const anchor = useMealAnchor();

  const planned = plan?.items ?? [];
  const loggedPlanIds = new Set(entries.map((e) => e.plan_item_id).filter(Boolean));
  const comparison = planned.length
    ? comparePlanToActual(
        planned.flatMap((i) => {
          const n = storedLineNutrients(i, library.foods, library.recipes);
          return n ? [{ meal_slot: i.meal_slot, meal_label: i.meal_label, nutrients: n }] : [];
        }),
        entries,
      ).value
    : null;

  // Prises affichées : les prises habituelles, plus toute prise saisie ou prévue.
  const meals = new Map<string, { slot: MealSlot; label: string | null }>();
  for (const s of DEFAULT_SLOTS) meals.set(s, { slot: s, label: null });
  for (const x of [...entries, ...planned]) meals.set(mealKey(x.meal_slot, x.meal_label), { slot: x.meal_slot, label: x.meal_label });
  const sorted = [...meals].sort(([, a], [, b]) => MEAL_SLOT_ORDER.indexOf(a.slot) - MEAL_SLOT_ORDER.indexOf(b.slot));

  const logPlanned = (items: PlanItemRow[]) => {
    const inputs = storedLinesToEntries(items, library, (i) => ({
      date,
      slot: i.meal_slot,
      label: i.meal_label,
      planItemId: i.id ?? null,
    }));
    if (inputs.length) log.mutate(inputs);
  };

  // Type de journée en tête du résumé (refonte du 09/12/2026, demande de Remi) : pastille,
  // nom en clair, niveau de glucides en trois crans ; touché, la liste des types s'ouvre
  // avec l'objectif de chacun, le type actif coché.
  const typeHeader = (
    <DayTypePicker
      type={type}
      fromPlan={fromPlan}
      dayTypes={dayTypes}
      open={choosing}
      onToggle={() => (dayTypes.length ? setChoosing(!choosing) : router.push('/nutrition/journees'))}
      onPick={(id) => {
        setType.mutate(id);
        setChoosing(false);
      }}
      onManage={() => router.push('/nutrition/journees')}
    />
  );

  return (
    <>
      <DaySummary
        progress={progress}
        consumedKcal={totals.energy_kcal ?? 0}
        expanded={details}
        onToggle={() => setDetails(!details)}
        header={typeHeader}
      >
        <DayTargetsDetail progress={progress} rationale={type?.rationale ?? null} />
        {comparison && comparison.hasPlan ? (
          <View className="gap-s4">
            <Text variant="label">Prévu et réel</Text>
            <Text variant="body">
              Prévu {Math.round(comparison.planned?.energy_kcal ?? 0)} kcal · noté{' '}
              {Math.round(comparison.actual?.energy_kcal ?? 0)} kcal
            </Text>
            <Text variant="caption">
              {comparison.meals.filter((m) => m.status === 'as_planned').length} repas comme prévu,{' '}
              {comparison.meals.filter((m) => m.status === 'different').length} différent
              {comparison.meals.filter((m) => m.status === 'different').length > 1 ? 's' : ''},{' '}
              {comparison.meals.filter((m) => m.status === 'planned_not_logged').length} pas encore noté
              {comparison.meals.filter((m) => m.status === 'planned_not_logged').length > 1 ? 's' : ''}. Un écart
              n’a pas à être rattrapé les jours suivants.
            </Text>
          </View>
        ) : null}
        <View className="flex-row flex-wrap gap-s8">
          <ProvenanceBadge kind="computed" source={`${DAY_TOTALS_ALGORITHM.id} v${DAY_TOTALS_ALGORITHM.version}`} />
          {totals.count ? <ProvenanceBadge kind="declared" source={`${totals.count} saisie${totals.count > 1 ? 's' : ''}`} /> : null}
        </View>
      </DaySummary>
      <MissingValuesNote
        items={entries.map((e) => ({ key: e.id, name: e.name, missing: missingValues(e) }))}
        onOpen={(entryId) => router.push({ pathname: '/nutrition/quantite', params: { entryId, date } })}
      />

      {sorted.map(([key, m]) => {
        const items = entries.filter((e) => mealKey(e.meal_slot, e.meal_label) === key);
        const todo = planned.filter((i) => mealKey(i.meal_slot, i.meal_label) === key && !loggedPlanIds.has(i.id));
        const t = sumNutrients(items.map(entryNutrients));
        const title = m.slot === 'custom' ? (m.label ?? mealSlotLabels.custom) : mealSlotLabels[m.slot];
        const mt = mealTargets(targets, split, m.slot);
        const mp = mt ? progressAgainstTargets(t, mt) : null;
        const detail = mp ? mealScoreDetail(mp, items.length > 0) : null;
        const kcal = Math.round(t.energy_kcal ?? 0);
        const kcalTarget = mt?.energy_kcal ?? null;
        const open = explained === key;
        return (
          <View key={key} {...anchor.register(key)}>
            <Card className="gap-s8">
              <View className="flex-row items-center gap-s12">
                <MealIcon slot={m.slot} />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${title} : ${kcal} kilocalories${kcalTarget ? ` sur ${Math.round(kcalTarget)}` : ''}`}
                  accessibilityHint={open ? 'Masque le détail du repas' : 'Affiche le détail du repas'}
                  accessibilityState={{ expanded: open }}
                  onPress={() => setExplained(open ? null : key)}
                  className="flex-1 gap-s4 active:opacity-80"
                >
                  <View className="flex-row items-center gap-s8">
                    <Text variant="heading">{title}</Text>
                    {/* L'explication de l'émoticône s'affiche seulement quand on la touche (Remi, 08/12/2026). */}
                    <MealScoreFace
                      score={detail?.score ?? null}
                      size={26}
                      onPress={() => setFaceOpen(faceOpen === key ? null : key)}
                    />
                  </View>
                  <Text variant="caption">
                    {kcal.toLocaleString('fr-FR')}
                    {kcalTarget ? ` / ${Math.round(kcalTarget).toLocaleString('fr-FR')}` : ''} kcal
                  </Text>
                  {kcalTarget ? <ThinBar ratio={kcal / kcalTarget} /> : null}
                </Pressable>
                {items.length && favoriteLinesFromEntries(items).length ? (
                  <StarButton
                    on={!!starred[key] || starring === key}
                    label={`le ${title.toLowerCase()}`}
                    onPress={() => setStarring(starring === key ? null : key)}
                  />
                ) : null}
                <IconButton
                  icon="plus"
                  label={`Ajouter au ${title.toLowerCase()}`}
                  onPress={() =>
                    anchor.remember(key, () =>
                      router.push({
                        pathname: '/nutrition/ajouter',
                        params: { date, slot: m.slot, ...(m.label ? { label: m.label } : {}) },
                      }),
                    )
                  }
                />
              </View>
              {mt || items.length ? (
                <Chevron
                  expanded={open}
                  label={open ? `Masquer les objectifs du ${title.toLowerCase()}` : `Afficher les objectifs du ${title.toLowerCase()}`}
                  onPress={() => setExplained(open ? null : key)}
                />
              ) : null}
              {open ? (
                // Objectifs détaillés du repas avec leurs zones (demande de Remi du 08/12/2026).
                <View className="gap-s12">
                  {mp && mt ? (
                    <>
                      <Text variant="label">
                        Objectifs du repas{' '}
                        {fixedMeal(split, m.slot)
                          ? '(fixés par toi)'
                          : `(${split[m.slot as keyof typeof split] as number} % du jour)`}
                      </Text>
                      <TargetZoneList progress={mp} />
                    </>
                  ) : items.length ? (
                    <MacroTotals totals={t} compact />
                  ) : null}
                </View>
              ) : null}
              {detail && mp ? (
                <ScorePopup
                  visible={faceOpen === key}
                  title={title}
                  score={<MealScoreFace score={detail.score} size={32} />}
                  onClose={() => setFaceOpen(null)}
                >
                  <MealScoreExplanation detail={detail} progress={mp} />
                </ScorePopup>
              ) : null}
              {items.map((e) => (
                <SwipeToDelete key={e.id} label={e.name} onDelete={() => remove.mutate(e.id)}>
                  <FoodRow
                    title={e.name}
                    detail={
                      open
                        ? [e.brand, quantityText(e), macroLine(e)].filter(Boolean).join(' · ')
                        : [quantityText(e), e.energy_kcal === null ? null : `${Math.round(e.energy_kcal)} kcal`]
                            .filter(Boolean)
                            .join(' · ')
                    }
                    badge={open ? <FoodSourceBadge source={e.source_code} isRecipe={!!e.recipe_id} /> : undefined}
                    onPress={() =>
                      anchor.remember(key, () =>
                        router.push({ pathname: '/nutrition/quantite', params: { entryId: e.id, date } }),
                      )
                    }
                    a11yHint="Modifier la quantité ; glisser vers la gauche pour supprimer"
                  />
                </SwipeToDelete>
              ))}
              {todo.map((i) => (
                <FoodRow
                  key={i.id}
                  dashed
                  title={lineName(i, library.foods, library.recipes)}
                  detail={`Prévu · ${quantityText(i)}`}
                  right={<Button label="Noter" variant="secondary" size={36} onPress={() => logPlanned([i])} />}
                />
              ))}
              {todo.length > 1 ? (
                <Button label="Noter tout le repas prévu" variant="secondary" size={36} onPress={() => logPlanned(todo)} />
              ) : null}
              {starring === key && items.length ? (
                <SaveMealFavorite
                  entries={items}
                  slot={m.slot}
                  title={title}
                  onClose={() => setStarring(null)}
                  onSaved={(n) => setStarred((x) => ({ ...x, [key]: n }))}
                />
              ) : null}
            </Card>
          </View>
        );
      })}
      <Button
        label="Ajouter une autre prise"
        variant="outline"
        size={36}
        onPress={() => router.push({ pathname: '/nutrition/ajouter', params: { date, slot: 'custom' } })}
      />
      {coach}
      <ErrorText
        message={
          log.isError || setType.isError
            ? 'L’enregistrement a échoué. Réessaie.'
            : remove.isError
              ? nutritionErrorMessage(remove.error)
              : null
        }
      />
      <Hydration date={date} targetMl={type?.water_ml ?? null} />
    </>
  );
}

/** Étoile d'un repas touchée : nom du repas favori, puis enregistrement pour le noter ensuite en une fois. */
function SaveMealFavorite({
  entries,
  slot,
  title,
  onClose,
  onSaved,
}: {
  entries: FoodEntryRow[];
  slot: MealSlot;
  title: string;
  onClose: () => void;
  onSaved: (name: string) => void;
}) {
  const [name, setName] = useState(title);
  const [saved, setSaved] = useState<string | null>(null);
  const lines = favoriteLinesFromEntries(entries);
  const save = useNutritionMutation((s, n: string) =>
    s.saveTemplate(
      null,
      { kind: 'meal', name: n, category: null, day_type_id: null, meal_slot: slot, notes: null, is_favorite: true },
      lines,
    ),
  );
  if (!lines.length) return null;
  if (saved)
    return (
      <Text variant="caption" accessibilityLiveRegion="polite">
        « {saved} » est dans tes repas favoris : retrouve-le avec le « + » d’un repas, onglet Mes repas, ou dans les paramètres.
      </Text>
    );
  const skipped = entries.length - lines.length;
  return (
    <View className="gap-s8">
      <TextField label="Nom du repas favori" value={name} onChangeText={setName} maxLength={60} placeholder="Déjeuner du dimanche" />
      {skipped ? (
        <Text variant="caption">
          {skipped} élément{skipped > 1 ? 's' : ''} estimé{skipped > 1 ? 's' : ''} sur photo sans aliment associé ne
          {skipped > 1 ? ' seront' : ' sera'} pas repris.
        </Text>
      ) : null}
      <View className="flex-row flex-wrap gap-s8">
        <Button
          label="Enregistrer"
          variant="nutrition"
          size={36}
          loading={save.isPending}
          disabled={!name.trim()}
          onPress={() =>
            save.mutate(name.trim(), {
              onSuccess: () => {
                setSaved(name.trim());
                onSaved(name.trim());
              },
            })
          }
        />
        <Button label="Annuler" variant="outline" size={36} onPress={onClose} />
      </View>
      <ErrorText message={save.isError ? nutritionErrorMessage(save.error) : null} />
    </View>
  );
}

/** Hydratation déclarée, facultative. */
function Hydration({ date, targetMl }: { date: string; targetMl: number | null }) {
  const logs = useHydration(date, date);
  const add = useNutritionMutation((s, ml: number) => s.addHydration({ local_date: date, volume_ml: ml }));
  const undo = useNutritionMutation((s, id: string) => s.deleteHydration(id));
  const total = (logs.data ?? []).reduce((s, l) => s + l.volume_ml, 0);
  const last = logs.data?.at(-1);
  return (
    <Card className="gap-s8">
      <CardHeader title="Hydratation" right={<ProvenanceBadge kind="declared" />} />
      <Text variant="body" accessibilityLiveRegion="polite">
        {(total / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} l
        {targetMl ? ` sur ${(targetMl / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} l` : ''}
      </Text>
      <View className="flex-row flex-wrap gap-s8">
        <Button label="+ 250 ml" variant="secondary" size={36} onPress={() => add.mutate(250)} />
        <Button label="+ 500 ml" variant="secondary" size={36} onPress={() => add.mutate(500)} />
        {last ? (
          <Button label="Annuler le dernier" variant="outline" size={36} onPress={() => undo.mutate(last.id)} />
        ) : null}
      </View>
    </Card>
  );
}
