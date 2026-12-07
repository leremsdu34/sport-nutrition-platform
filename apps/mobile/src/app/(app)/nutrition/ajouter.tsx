import type { FoodItemRow } from '@tandem/api-client';
import type { OffSuggestion } from '@tandem/integrations';
import { Button, Card, EmptyState, Icon, semantic, Text, type IconName } from '@tandem/ui';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';

import { TextField } from '@/components/TextField';
import { useAiConsent } from '@/features/coach/hooks';
import { photoErrorMessage, useEstimateFood } from '@/features/meal-photo/hooks';
import { FoodRow, FoodSourceBadge, macroLine, MealScoreFace } from '@/features/nutrition/components';
import {
  useFavoriteIds,
  useFoods,
  useFoodSearch,
  useLibrary,
  useOffSearch,
  useNutritionMutation,
  useOwnFoods,
  useRecentIds,
  useTemplates,
} from '@/features/nutrition/hooks';
import { ThinBar } from '@/features/nutrition/journal';
import { mealSlotLabels } from '@/features/nutrition/labels';
import { lineName, storedLineNutrients, storedLinesToEntries } from '@/features/nutrition/model';
import { addParams, type AddParams } from '@/features/nutrition/params';
import { useMealProgress } from '@/features/nutrition/use-meal-progress';
import { useThemeScheme } from '@/features/profile/use-theme-scheme';
import { ErrorText, SportScreen } from '@/features/sport/components';
import { useSportContext } from '@/features/sport/hooks';
import { MEAL_SLOTS, type MealSlot } from '@tandem/domain';
import { sumNutrients } from '@tandem/nutrition-engine';

type Tab = 'barcode' | 'search' | 'photo' | 'ai' | 'meals' | 'favorites' | 'recipes' | 'mine';
const tabs: Record<Tab, { label: string; icon: IconName }> = {
  barcode: { label: 'Code-barres', icon: 'barcode' },
  search: { label: 'Recherche', icon: 'search' },
  photo: { label: 'Photo', icon: 'camera' },
  ai: { label: 'Ajout IA', icon: 'sparkles' },
  meals: { label: 'Mes repas', icon: 'meal' },
  favorites: { label: 'Favoris', icon: 'star' },
  recipes: { label: 'Recettes', icon: 'book' },
  mine: { label: 'Mes aliments', icon: 'apple' },
};

/**
 * Fenêtre d'ajout (cahier § 7.1), ouverte par le « + » d'un repas : en-tête du repas (kcal notées
 * / objectif), puis une rangée de modes — code-barres, recherche, photo, ajout IA — suivie de
 * « mes aliments » : repas favoris, favoris, recettes, aliments personnels.
 */
export default function AddFoodScreen() {
  const params = useLocalSearchParams<AddParams>();
  const router = useRouter();
  const ctx = useSportContext();
  const [tab, setTab] = useState<Tab>('search');
  const slot = (MEAL_SLOTS as readonly string[]).includes(params.slot ?? '') ? (params.slot as MealSlot) : null;
  const shared = addParams(params);
  const journal = params.mode !== 'pick' && params.mode !== 'plan';
  const progress = useMealProgress(params.date ?? ctx.today, journal ? slot : null, params.label ?? null);
  const shown: Tab[] = [
    'barcode',
    'search',
    ...(journal ? (['photo'] as const) : []),
    'ai',
    ...(journal ? (['meals'] as const) : []),
    'favorites',
    ...(params.noRecipes ? [] : (['recipes'] as const)),
    'mine',
  ];

  const openFood = (f: FoodItemRow) =>
    router.push({ pathname: '/nutrition/quantite', params: { ...shared, foodId: f.id } });
  const onTab = (t: Tab) => {
    // Code-barres et photo ouvrent leur écran ; les autres modes s'affichent ici.
    if (t === 'barcode') router.push({ pathname: '/nutrition/scanner', params: shared } as Href);
    else if (t === 'photo') router.push({ pathname: '/nutrition/photo', params: shared } as Href);
    else setTab(t);
  };
  const mealName = slot ? (slot === 'custom' ? (params.label ?? 'Autre prise') : mealSlotLabels[slot]) : null;
  const title = params.mode === 'pick' ? 'Choisir un aliment' : (mealName ?? 'Ajouter');

  return (
    <SportScreen title={title}>
      {progress ? (
        <View
          accessible
          accessibilityLabel={`${Math.round(progress.consumed)} kilocalories notées${
            progress.target ? ` sur ${Math.round(progress.target)}` : ''
          }`}
          className="gap-s4"
        >
          <View className="flex-row items-center gap-s8">
            <Text variant="label">
              {Math.round(progress.consumed).toLocaleString('fr-FR')}
              {progress.target ? ` / ${Math.round(progress.target).toLocaleString('fr-FR')}` : ''} kcal
            </Text>
            <MealScoreFace score={progress.score} size={20} />
          </View>
          {progress.target ? <ThinBar ratio={progress.consumed / progress.target} /> : null}
        </View>
      ) : null}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerClassName="gap-s8 pr-s16"
        accessibilityRole="tablist"
      >
        {shown.map((t) => (
          <ModeTile key={t} tab={t} selected={tab === t} onPress={() => onTab(t)} />
        ))}
      </ScrollView>
      {tab === 'search' ? (
        <SearchPane shared={shared} onPick={openFood} />
      ) : tab === 'ai' ? (
        <AiPane
          shared={shared}
          journal={journal}
          onCreated={(foodId) => router.push({ pathname: '/nutrition/quantite', params: { ...shared, foodId } })}
        />
      ) : tab === 'recipes' ? (
        <RecipeList shared={shared} />
      ) : tab === 'meals' ? (
        <MealFavorites date={params.date ?? null} slot={slot} label={params.label ?? null} />
      ) : tab === 'favorites' || tab === 'mine' ? (
        <FoodList tab={tab} onPick={openFood} />
      ) : null}
    </SportScreen>
  );
}

/** Tuile de mode : pictogramme dans une pastille, libellé dessous (maquette de saisie). */
function ModeTile({ tab, selected, onPress }: { tab: Tab; selected: boolean; onPress: () => void }) {
  const scheme = useThemeScheme();
  const t = tabs[tab];
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={t.label}
      accessibilityState={{ selected }}
      onPress={onPress}
      className="w-[84px] items-center gap-s4 active:opacity-80"
    >
      <View
        className={`h-[48px] w-[84px] items-center justify-center rounded-pill ${
          selected ? 'bg-nutrition/15' : 'border border-line bg-surface'
        }`}
      >
        <Icon name={t.icon} size={22} color={selected ? semantic.nutrition[scheme] : semantic.ink[scheme]} />
      </View>
      <Text variant={selected ? 'label' : 'caption'} numberOfLines={1} className={selected ? 'text-ink' : ''}>
        {t.label}
      </Text>
    </Pressable>
  );
}

/** Recherche : base, aliments personnels, puis Open Food Facts ; récents tant que rien n'est tapé. */
function SearchPane({ shared, onPick }: { shared: Record<string, string>; onPick: (f: FoodItemRow) => void }) {
  const router = useRouter();
  const [q, setQ] = useState('');
  const search = useFoodSearch(q);
  return (
    <>
      <TextField
        label="Rechercher un aliment"
        value={q}
        onChangeText={setQ}
        placeholder="riz, yaourt, pomme…"
        autoCorrect={false}
        returnKeyType="search"
      />
      {q.trim().length >= 2 ? (
        <>
          {search.isPending ? (
            <ActivityIndicator accessibilityLabel="Recherche en cours" />
          ) : search.isError ? (
            <Text variant="secondary" accessibilityRole="alert">
              La recherche a échoué. Réessaie.
            </Text>
          ) : search.data?.length ? (
            <View className="gap-s8" accessibilityLabel={`${search.data.length} résultats`}>
              {search.data.map((f) => (
                <FoodItem key={f.id} food={f} onPress={() => onPick(f)} />
              ))}
            </View>
          ) : (
            <Text variant="secondary">Aucun aliment de base ni personnel pour « {q.trim()} ».</Text>
          )}
          <OffResults
            query={q}
            onPick={(p) =>
              router.push({ pathname: '/nutrition/scanner', params: { ...shared, code: p.barcode } } as Href)
            }
          />
          <AiEstimate
            query={q}
            onCreated={(foodId) => router.push({ pathname: '/nutrition/quantite', params: { ...shared, foodId } })}
          />
        </>
      ) : (
        <>
          <Text variant="label">Récents</Text>
          <FoodList tab="recents" onPick={onPick} />
        </>
      )}
      <Button
        label="Créer un aliment"
        variant="outline"
        size={36}
        onPress={() => router.push({ pathname: '/nutrition/aliment', params: shared } as Href)}
      />
    </>
  );
}

/** Ajout IA : l'IA estime un aliment décrit, ou lit la capture d'écran d'une autre appli. */
function AiPane({
  shared,
  journal,
  onCreated,
}: {
  shared: Record<string, string>;
  journal: boolean;
  onCreated: (foodId: string) => void;
}) {
  const router = useRouter();
  const [q, setQ] = useState('');
  return (
    <>
      <TextField
        label="Décris l’aliment"
        value={q}
        onChangeText={setQ}
        placeholder="whey vanille Bulk, pain aux raisins…"
        autoCorrect={false}
      />
      {q.trim().length >= 2 ? (
        <AiEstimate query={q} onCreated={onCreated} />
      ) : (
        <Text variant="secondary">
          Le coach IA estime les valeurs pour 100 g d’un aliment introuvable ; tu pourras les corriger avec
          l’étiquette.
        </Text>
      )}
      {journal ? (
        <Button
          label="Capture d’écran d’une autre appli"
          variant="outline"
          size={36}
          onPress={() => router.push({ pathname: '/nutrition/photo', params: { ...shared, screenshot: '1' } } as Href)}
        />
      ) : null}
    </>
  );
}

/**
 * Rien ne convient : le coach IA estime la composition pour 100 g, l'aliment est enregistré
 * (« Valeurs estimées par l'IA ») et on passe directement à la quantité.
 */
function AiEstimate({ query, onCreated }: { query: string; onCreated: (foodId: string) => void }) {
  const consent = useAiConsent();
  const estimate = useEstimateFood();
  if (query.trim().length < 2) return null;
  return (
    <Card className="gap-s8">
      <Text variant="heading">Introuvable ?</Text>
      <Text variant="secondary">
        Le coach IA peut estimer les valeurs de « {query.trim()} » pour 100 g. Tu pourras les corriger avec
        l’étiquette.
      </Text>
      {consent.granted ? (
        <Button
          label="Estimer avec l’IA"
          variant="nutrition"
          size={36}
          loading={estimate.isPending}
          onPress={() => estimate.mutate(query.trim(), { onSuccess: (food) => onCreated(food.id) })}
        />
      ) : (
        <Button
          label="Activer le coach IA pour estimer"
          variant="outline"
          size={36}
          loading={consent.granting || consent.isPending}
          onPress={consent.grant}
        />
      )}
      <ErrorText message={estimate.isError ? photoErrorMessage(estimate.error) : null} />
    </Card>
  );
}

/** Produits du commerce trouvés sur Open Food Facts ; leurs valeurs sont vérifiées au choix. */
function OffResults({ query, onPick }: { query: string; onPick: (p: OffSuggestion) => void }) {
  const off = useOffSearch(query);
  if (query.trim().length < 3) return null;
  return (
    <View className="gap-s8">
      <Text variant="heading">Produits du commerce</Text>
      {off.isPending || off.isFetching ? (
        <ActivityIndicator accessibilityLabel="Recherche des produits du commerce" />
      ) : off.data?.length ? (
        off.data.map((p) => (
          <FoodRow
            key={p.barcode}
            title={p.name}
            detail={[p.brand, p.nutrients ? `pour 100 ${p.basis} · ${macroLine(p.nutrients)}` : null]
              .filter(Boolean)
              .join(' · ')}
            badge={<FoodSourceBadge source="off" />}
            onPress={() => onPick(p)}
          />
        ))
      ) : (
        <EmptyState title="Aucun produit trouvé" body="Essaie la marque et le nom, scanne le produit ou crée l’aliment." />
      )}
      <Text variant="caption">
        Recherche envoyée à Open Food Facts (base collaborative, licence ODbL). Tu vérifies les valeurs de
        l’étiquette avant de les enregistrer.
      </Text>
    </View>
  );
}

/** Repère « + » à droite d'un aliment (l'appui sur toute la ligne ajoute). */
function AddMark() {
  const scheme = useThemeScheme();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="h-[32px] w-[32px] items-center justify-center rounded-pill border-2 border-ink"
    >
      <Icon name="plus" size={16} strokeWidth={2.4} color={semantic.ink[scheme]} />
    </View>
  );
}

function FoodItem({ food: f, onPress }: { food: FoodItemRow; onPress: () => void }) {
  return (
    <FoodRow
      title={f.name}
      detail={[f.brand, `pour 100 ${f.basis}`, macroLine(f)].filter(Boolean).join(' · ')}
      badge={<FoodSourceBadge source={f.source_code} />}
      onPress={onPress}
      right={<AddMark />}
    />
  );
}

/** Repas favoris (repas types) : un appui note tout le repas dans la prise choisie. */
function MealFavorites({ date, slot, label }: { date: string | null; slot: MealSlot | null; label: string | null }) {
  const router = useRouter();
  const ctx = useSportContext();
  const templates = useTemplates();
  const meals = useMemo(
    () => (templates.data ?? []).filter((t) => t.template.kind === 'meal' && t.items.length),
    [templates.data],
  );
  const foodIds = useMemo(
    () => meals.flatMap((m) => m.items.flatMap((i) => (i.food_item_id ? [i.food_item_id] : []))),
    [meals],
  );
  const library = useLibrary(foodIds);
  const log = useNutritionMutation((s, inputs: Parameters<typeof s.addEntries>[0]) => s.addEntries(inputs));
  if (templates.isPending || library.isPending) return <ActivityIndicator accessibilityLabel="Chargement des repas favoris" />;
  if (!meals.length)
    return (
      <EmptyState
        title="Aucun repas favori"
        body="Dans ton journal, note un repas puis appuie sur « Enregistrer en repas favori »."
      />
    );
  const lib = library.data;
  const logMeal = (m: (typeof meals)[number]) => {
    if (!lib) return;
    const target: MealSlot = slot ?? m.template.meal_slot ?? 'lunch';
    const inputs = storedLinesToEntries(m.items, lib, () => ({
      date: date ?? ctx.today,
      slot: target,
      label: target === 'custom' ? (label ?? 'Autre prise') : null,
    }));
    if (inputs.length) log.mutate(inputs, { onSuccess: () => router.back() });
  };
  return (
    <View className="gap-s8">
      {meals.map((m) => {
        const totals = lib
          ? sumNutrients(m.items.flatMap((i) => storedLineNutrients(i, lib.foods, lib.recipes) ?? []))
          : null;
        return (
          <FoodRow
            key={m.template.id}
            title={m.template.name}
            detail={[
              m.items.map((i) => (lib ? lineName(i, lib.foods, lib.recipes) : '')).filter(Boolean).join(', '),
              totals ? macroLine(totals) : null,
            ]
              .filter(Boolean)
              .join(' · ')}
            onPress={() => logMeal(m)}
            a11yHint="Noter tout le repas"
          />
        );
      })}
      {log.isPending ? <ActivityIndicator accessibilityLabel="Enregistrement du repas" /> : null}
      <ErrorText message={log.isError ? 'L’enregistrement a échoué. Réessaie.' : null} />
      <Text variant="caption">Ajoute, modifie ou supprime tes repas favoris dans Nutrition › Paramètres › Repas favoris.</Text>
    </View>
  );
}

function FoodList({ tab, onPick }: { tab: 'recents' | 'favorites' | 'mine'; onPick: (f: FoodItemRow) => void }) {
  const recents = useRecentIds();
  const favorites = useFavoriteIds();
  const own = useOwnFoods();
  const ids = useMemo(
    () => (tab === 'recents' ? (recents.data ?? []) : tab === 'favorites' ? (favorites.data ?? []) : []),
    [tab, recents.data, favorites.data],
  );
  const foods = useFoods(ids);
  if (tab === 'mine') {
    if (own.isPending) return <ActivityIndicator accessibilityLabel="Chargement de tes aliments" />;
    return own.data?.length ? (
      <View className="gap-s8">
        {own.data.map((f) => (
          <FoodItem key={f.id} food={f} onPress={() => onPick(f)} />
        ))}
      </View>
    ) : (
      <EmptyState title="Aucun aliment personnel" body="Crée un aliment ou scanne un produit : il apparaîtra ici." />
    );
  }
  if (foods.isPending || recents.isPending || favorites.isPending)
    return <ActivityIndicator accessibilityLabel="Chargement" />;
  const byId = new Map((foods.data ?? []).map((f) => [f.id, f]));
  const list = ids.flatMap((id) => (byId.get(id) ? [byId.get(id) as FoodItemRow] : []));
  if (!list.length)
    return (
      <EmptyState
        title={tab === 'recents' ? 'Pas encore de saisie' : 'Aucun favori'}
        body={
          tab === 'recents'
            ? 'Les aliments que tu notes apparaîtront ici.'
            : 'Ajoute une étoile à un aliment pour le retrouver ici.'
        }
      />
    );
  return (
    <View className="gap-s8">
      {list.map((f) => (
        <FoodItem key={f.id} food={f} onPress={() => onPick(f)} />
      ))}
    </View>
  );
}

function RecipeList({ shared }: { shared: Record<string, string> }) {
  const router = useRouter();
  const library = useLibrary();
  if (library.isPending) return <ActivityIndicator accessibilityLabel="Chargement des recettes" />;
  const recipes = [...(library.data?.recipes.values() ?? [])];
  if (!recipes.length)
    return (
      <View className="gap-s8">
        <EmptyState title="Aucune recette" body="Crée une recette pour la noter en une fois." />
        <Button label="Créer une recette" variant="outline" onPress={() => router.push('/nutrition/recettes/nouvelle')} />
      </View>
    );
  return (
    <View className="gap-s8">
      {recipes.map((r) => (
        <FoodRow
          key={r.detail.recipe.id}
          title={r.detail.recipe.name}
          detail={r.nutrition ? `par part · ${macroLine(r.nutrition.perServing)}` : 'Valeurs indisponibles'}
          badge={<FoodSourceBadge source="user" isRecipe />}
          {...(r.nutrition
            ? {
                onPress: () =>
                  router.push({
                    pathname: '/nutrition/quantite',
                    params: { ...shared, recipeId: r.detail.recipe.id },
                  }),
              }
            : {})}
        />
      ))}
    </View>
  );
}
