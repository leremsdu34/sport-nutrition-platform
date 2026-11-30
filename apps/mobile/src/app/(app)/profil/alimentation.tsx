import type { ProfileBundle } from '@tandem/api-client';
import {
  BUDGETS,
  DIETS,
  EATING_HABITS,
  NUTRITION_FOCUS,
  type Budget,
  type Diet,
  type EatingHabit,
  type NutritionFocus,
} from '@tandem/domain';
import { Text } from '@tandem/ui';
import { foodListInputSchema, nutritionPreferencesUpdateSchema } from '@tandem/validation';
import { useState } from 'react';
import { View } from 'react-native';

import { TextField } from '@/components/TextField';
import {
  ChipGroup,
  ProfileLoader,
  SaveBar,
  Section,
  firstIssue,
} from '@/features/profile/components';
import { useProfileMutation } from '@/features/profile/hooks';
import {
  budgetLabels,
  dietLabels,
  focusLabels,
  habitLabels,
  toggleIn,
} from '@/features/profile/labels';

export default function NutritionPreferencesScreen() {
  return (
    <ProfileLoader
      title="Alimentation"
      intro="Tes habitudes et tes goûts : le coach alimentaire construit ses propositions à partir d’eux, jamais contre eux."
    >
      {(b) => <NutritionEditor bundle={b} />}
    </ProfileLoader>
  );
}

const MEAL_COUNTS = [1, 2, 3, 4, 5, 6] as const;
const mealCountLabels = Object.fromEntries(MEAL_COUNTS.map((n) => [n, String(n)])) as Record<
  (typeof MEAL_COUNTS)[number],
  string
>;
const COOKING = [10, 20, 30, 45, 60] as const;
const cookingLabels: Record<(typeof COOKING)[number], string> = {
  10: '10 min',
  20: '20 min',
  30: '30 min',
  45: '45 min',
  60: '1 h ou plus',
};

function NutritionEditor({ bundle: b }: { bundle: ProfileBundle }) {
  const n = b.nutrition;
  const [diet, setDiet] = useState<Diet | null>(n.diet as Diet | null);
  const [meals, setMeals] = useState<number | null>(n.meals_per_day);
  const [times, setTimes] = useState(n.meal_times.join(', '));
  const [cooking, setCooking] = useState<number | null>(n.cooking_time_min);
  const [budget, setBudget] = useState<Budget | null>(n.budget as Budget | null);
  const [habits, setHabits] = useState<EatingHabit[]>(n.habits as EatingHabit[]);
  const [liked, setLiked] = useState(n.liked_foods.join(', '));
  const [excluded, setExcluded] = useState(n.excluded_foods.join(', '));
  const [focus, setFocus] = useState<NutritionFocus[]>(n.nutrition_focus as NutritionFocus[]);
  const [status, setStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);
  const save = useProfileMutation((s, v: Parameters<typeof s.updateNutrition>[0]) =>
    s.updateNutrition(v),
  );

  const submit = async () => {
    const likedList = foodListInputSchema.safeParse(liked);
    const excludedList = foodListInputSchema.safeParse(excluded);
    if (!likedList.success) return setError(`Aliments appréciés : ${firstIssue(likedList.error)}`);
    if (!excludedList.success)
      return setError(`Aliments exclus : ${firstIssue(excludedList.error)}`);
    const mealTimes = times
      .split(/[,;\s]+/)
      .map((t) =>
        t
          .trim()
          .replace('h', ':')
          .replace(/^(\d):/, '0$1:'),
      )
      .filter(Boolean);
    const parsed = nutritionPreferencesUpdateSchema.safeParse({
      diet,
      meals_per_day: meals,
      meal_times: mealTimes,
      cooking_time_min: cooking,
      budget,
      habits,
      liked_foods: likedList.data,
      excluded_foods: excludedList.data,
      nutrition_focus: focus,
    });
    if (!parsed.success) return setError(firstIssue(parsed.error));
    setError(null);
    try {
      await save.mutateAsync(parsed.data);
      setStatus('success');
    } catch {
      setStatus('error');
    }
  };

  const single =
    <T,>(current: T | null, set: (v: T | null) => void) =>
    (v: T) =>
      set(current === v ? null : v);

  return (
    <>
      <Section title="Régime alimentaire">
        <ChipGroup
          options={DIETS}
          labels={dietLabels}
          selected={diet ? [diet] : []}
          onToggle={single(diet, setDiet)}
        />
      </Section>

      <Section title="Repas" hint="Nombre de prises alimentaires par jour, collations comprises.">
        <ChipGroup
          options={MEAL_COUNTS}
          labels={mealCountLabels}
          selected={meals ? [meals as (typeof MEAL_COUNTS)[number]] : []}
          onToggle={single(meals, setMeals)}
        />
        <TextField
          label="Horaires habituels (ex. 07:30, 12:30, 20:00)"
          keyboardType="numbers-and-punctuation"
          value={times}
          onChangeText={setTimes}
        />
      </Section>

      <Section title="Temps pour cuisiner" hint="Par repas principal, en général.">
        <ChipGroup
          options={COOKING}
          labels={cookingLabels}
          selected={cooking != null ? COOKING.filter((c) => c === cooking) : []}
          onToggle={single(cooking, setCooking)}
        />
      </Section>

      <Section title="Budget (facultatif)">
        <ChipGroup
          options={BUDGETS}
          labels={budgetLabels}
          selected={budget ? [budget] : []}
          onToggle={single(budget, setBudget)}
        />
      </Section>

      <Section title="Habitudes">
        <ChipGroup
          options={EATING_HABITS}
          labels={habitLabels}
          selected={habits}
          onToggle={(v) => setHabits((l) => toggleIn(l, v))}
        />
      </Section>

      <Section
        title="Goûts"
        hint="Sépare les aliments par des virgules. Les exclusions sont des choix ; pour une allergie, passe par « Santé et contraintes »."
      >
        <TextField label="Aliments que tu aimes" value={liked} onChangeText={setLiked} multiline />
        <TextField
          label="Aliments à éviter"
          value={excluded}
          onChangeText={setExcluded}
          multiline
        />
      </Section>

      <Section title="Ce que tu veux améliorer">
        <ChipGroup
          options={NUTRITION_FOCUS}
          labels={focusLabels}
          selected={focus}
          onToggle={(v) => setFocus((l) => toggleIn(l, v))}
        />
        <View>
          <Text variant="caption">
            Les objectifs chiffrés (calories, macros) seront calculés par le moteur nutritionnel,
            puis proposés à ta validation.
          </Text>
        </View>
      </Section>

      <SaveBar
        onSave={() => void submit()}
        pending={save.isPending}
        status={status}
        error={error}
      />
    </>
  );
}
