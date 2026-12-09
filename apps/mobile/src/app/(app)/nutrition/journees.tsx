import type { DayTypeRow } from '@tandem/api-client';
import {
  ageOn,
  CARB_LEVELS,
  DAY_CATEGORIES,
  type CarbLevel,
  type DayCategory,
  type SportType,
} from '@tandem/domain';
import {
  ACTIVITY_LEVELS,
  algorithmTag,
  CARB_CYCLING_ALGORITHM,
  carbCyclingTargets,
  checkTargetsConsistency,
  dailyExpenditure,
  directionForGoal,
  ENERGY_DIRECTIONS,
  estimateBmr,
  proposeTargets,
  TARGETS_ALGORITHM,
  type ActivityLevel,
  type EnergyDirection,
  type TargetsProposal,
  DEFAULT_MEAL_SPLIT,
  MEAL_SPLIT_SLOTS,
  macrosKcal,
  mealMacrosKcal,
  mealMacrosOf,
  mealMacrosToJson,
  mealSplitOf,
  splitFromMacros,
  type MealMacroTargets,
  type MealSplitSlot,
} from '@tandem/nutrition-engine';
import {
  Button,
  Card,
  CardHeader,
  ChoiceChip,
  EmptyState,
  ProvenanceBadge,
  Text,
  Toggle,
} from '@tandem/ui';
import { dayTypeInputSchema, type DayTypeInput } from '@tandem/validation';
import { useState } from 'react';
import { TextInput, View } from 'react-native';

import { useRevealFocusedInput } from '@/components/keyboard';
import { TextField } from '@/components/TextField';
import { LevelChip } from '@/features/nutrition/components';
import {
  nutritionErrorMessage,
  useDayTypes,
  useNutritionMutation,
  useTargetHistory,
} from '@/features/nutrition/hooks';
import {
  activityLevelLabels,
  carbLevelLabels,
  carbLevelShort,
  dayCategoryLabels,
  directionLabels,
  mealSlotLabels,
} from '@/features/nutrition/labels';
import { ChipGroup, firstIssue } from '@/features/profile/components';
import { useLatestWeight, useProfile } from '@/features/profile/hooks';
import { ErrorText, QueryState, SportScreen } from '@/features/sport/components';
import { parseDecimal, parseIntOrNull, toInput } from '@/features/sport/format';
import { useSportContext } from '@/features/sport/hooks';

type Editing = { id: string | null; init: Partial<DayTypeInput> } | null;

/**
 * Types de journée (cahier § 7.7 et § 8) : objectifs fixés par l'utilisateur, ou proposés par
 * le moteur puis validés. Rien n'est appliqué sans validation ; chaque changement est historisé.
 */
export default function DayTypesScreen() {
  const dayTypes = useDayTypes();
  const [editing, setEditing] = useState<Editing>(null);
  return (
    <SportScreen
      title="Types de journée"
      intro="Repos, course, musculation, tennis : un type par besoin, avec ses objectifs. Tu choisis le type de chaque jour, ou tu valides une suggestion."
    >
      <QueryState query={dayTypes} label="tes types de journée">
        {(types) => (
          <>
            {editing ? (
              <DayTypeForm
                key={editing.id ?? 'new'}
                id={editing.id}
                init={editing.init}
                hasDefault={types.some((t) => t.is_default && t.id !== editing.id)}
                onDone={() => setEditing(null)}
              />
            ) : (
              <Button
                label="Créer un type de journée"
                variant="nutrition"
                onPress={() =>
                  setEditing({ id: null, init: { is_default: !types.some((t) => t.is_default) } })
                }
              />
            )}
            {types.length ? (
              types.map((t) => (
                <DayTypeCard
                  key={t.id}
                  t={t}
                  onEdit={() => setEditing({ id: t.id, init: fromRow(t) })}
                />
              ))
            ) : editing ? null : (
              <EmptyState
                title="Aucun type de journée"
                body="Commence par ta journée habituelle : elle s’appliquera par défaut."
              />
            )}
            <Calculator onUse={(init) => setEditing({ id: null, init })} />
            <History />
          </>
        )}
      </QueryState>
    </SportScreen>
  );
}

function fromRow(t: DayTypeRow): Partial<DayTypeInput> {
  return {
    name: t.name,
    category: t.category,
    carb_level: t.carb_level,
    energy_kcal: t.energy_kcal,
    protein_g: t.protein_g,
    carbs_g: t.carbs_g,
    fat_g: t.fat_g,
    fiber_g: t.fiber_g,
    water_ml: t.water_ml,
    // Une modification à la main fait de l'objectif un objectif « fixé par toi ».
    origin: t.origin === 'coach' ? 'manual' : t.origin,
    algorithm_version: t.algorithm_version,
    rationale: t.rationale,
    is_default: t.is_default,
    meal_split: (() => {
      const { macros, ...pct } = mealSplitOf(t.meal_split);
      return macros ? { ...pct, macros: mealMacrosToJson(macros) } : pct;
    })(),
  };
}

function DayTypeCard({ t, onEdit }: { t: DayTypeRow; onEdit: () => void }) {
  const remove = useNutritionMutation((s, id: string) => s.deleteDayType(id));
  const macros = mealSplitOf(t.meal_split).macros;
  return (
    <Card className="gap-s8">
      <CardHeader
        title={t.name}
        right={<LevelChip level={t.carb_level ? carbLevelShort[t.carb_level] : null} />}
      />
      <Text variant="caption">
        {dayCategoryLabels[t.category]}
        {t.is_default ? ' · par défaut' : ''}
      </Text>
      <Text variant="body">
        {t.energy_kcal ?? '—'} kcal · Protéines {t.protein_g ?? '—'} g · Glucides {t.carbs_g ?? '—'} g · Lipides{' '}
        {t.fat_g ?? '—'} g{t.fiber_g ? ` · fibres ${t.fiber_g} g` : ''}
      </Text>
      {MEAL_SPLIT_SLOTS.some((k) => macros?.[k]) ? (
        <Text variant="caption">
          {MEAL_SPLIT_SLOTS.flatMap((k) => {
            const m = macros?.[k];
            return m
              ? [`${mealSlotLabels[k]} : P ${fmtG(m.p)} · G ${fmtG(m.c)} · L ${fmtG(m.f)} g · ${mealMacrosKcal(m)} kcal`]
              : [];
          }).join('\n')}
        </Text>
      ) : null}
      <ProvenanceBadge
        kind={t.origin === 'manual' ? 'declared' : 'computed'}
        source={
          t.origin === 'engine'
            ? `proposé par ${t.algorithm_version ?? 'le moteur'}, validé`
            : t.origin === 'coach'
              ? 'proposé par le coach, vérifié par le moteur, validé'
              : 'fixé par toi'
        }
      />
      <View className="flex-row flex-wrap gap-s8">
        <Button
          label="Modifier"
          variant="outline"
          size={36}
          accessibilityLabel={`Modifier ${t.name}`}
          onPress={onEdit}
        />
        <Button
          label="Supprimer"
          variant="outline"
          size={36}
          accessibilityLabel={`Supprimer ${t.name}`}
          loading={remove.isPending}
          onPress={() => remove.mutate(t.id)}
        />
      </View>
    </Card>
  );
}

const num = (v: number | null | undefined, d = 0) => toInput(v ?? null, d);

type MacroText = { p: string; c: string; f: string; k: string };
const MACRO_COLS = [
  { k: 'p', label: 'Protéines g', name: 'protéines en grammes' },
  { k: 'c', label: 'Glucides g', name: 'glucides en grammes' },
  { k: 'f', label: 'Lipides g', name: 'lipides en grammes' },
  { k: 'k', label: 'kcal', name: 'kilocalories (facultatif)' },
] as const;
const fmtG = (v: number) => v.toLocaleString('fr-FR', { maximumFractionDigits: 1 });

/** Objectifs en grammes saisis : un repas vide est ignoré, un repas à moitié rempli est refusé. */
function readMealMacros(
  t: Record<MealSplitSlot, MacroText>,
): { ok: true; macros: MealMacroTargets } | { ok: false; error: string } {
  const macros: MealMacroTargets = {};
  for (const slot of MEAL_SPLIT_SLOTS) {
    const v = { p: parseDecimal(t[slot].p), c: parseDecimal(t[slot].c), f: parseDecimal(t[slot].f) };
    const kcal = parseIntOrNull(t[slot].k);
    const vals = Object.values(v);
    if (vals.every((x) => x === null) && kcal === null) continue;
    if (vals.some((x) => x === null || !Number.isFinite(x)))
      return {
        ok: false,
        error: `${mealSlotLabels[slot]} : indique protéines, glucides et lipides (en g), ou vide la ligne.`,
      };
    if (kcal !== null && !(Number.isFinite(kcal) && kcal >= 1 && kcal <= 5000))
      return { ok: false, error: `${mealSlotLabels[slot]} : kcal entre 1 et 5 000, ou laisse vide.` };
    // Une décimale au plus : la colonne meal_split est limitée à 512 octets.
    const r1 = (x: number | null) => Math.round((x ?? 0) * 10) / 10;
    macros[slot] = { p: r1(v.p), c: r1(v.c), f: r1(v.f), k: kcal };
  }
  return { ok: true, macros };
}

function sumMealMacros(m: MealMacroTargets) {
  const list = MEAL_SPLIT_SLOTS.flatMap((s) => (m[s] ? [m[s]] : []));
  if (!list.length) return null;
  const add = (k: 'p' | 'c' | 'f') => Math.round(list.reduce((a, x) => a + x[k], 0) * 10) / 10;
  return { p: add('p'), c: add('c'), f: add('f'), kcal: list.reduce((a, x) => a + mealMacrosKcal(x), 0) };
}

function DayTypeForm({
  id,
  init,
  hasDefault,
  onDone,
}: {
  id: string | null;
  init: Partial<DayTypeInput>;
  hasDefault: boolean;
  onDone: () => void;
}) {
  const reveal = useRevealFocusedInput();
  const [name, setName] = useState(init.name ?? '');
  const [category, setCategory] = useState<DayCategory>(init.category ?? 'custom');
  const [level, setLevel] = useState<CarbLevel | null>(init.carb_level ?? null);
  const [energy, setEnergy] = useState(num(init.energy_kcal));
  const [protein, setProtein] = useState(num(init.protein_g));
  const [carbs, setCarbs] = useState(num(init.carbs_g));
  const [fat, setFat] = useState(num(init.fat_g));
  const [fiber, setFiber] = useState(num(init.fiber_g));
  const [water, setWater] = useState(num(init.water_ml));
  const [isDefault, setDefault] = useState(init.is_default ?? false);
  const [split, setSplit] = useState<Record<MealSplitSlot, string>>(
    () =>
      Object.fromEntries(
        MEAL_SPLIT_SLOTS.map((k) => [k, String((init.meal_split ?? DEFAULT_MEAL_SPLIT)[k])]),
      ) as Record<MealSplitSlot, string>,
  );
  const splitValues = Object.fromEntries(
    MEAL_SPLIT_SLOTS.map((k) => [k, parseIntOrNull(split[k])]),
  ) as Record<MealSplitSlot, number | null>;
  // Objectifs en grammes par repas (facultatifs) : protéines, glucides, lipides.
  const [macroText, setMacroText] = useState<Record<MealSplitSlot, MacroText>>(
    () =>
      Object.fromEntries(
        MEAL_SPLIT_SLOTS.map((k) => {
          const m = mealMacrosOf(init.meal_split?.macros)[k];
          return [k, { p: num(m?.p, 1), c: num(m?.c, 1), f: num(m?.f, 1), k: num(m?.k ?? null) }];
        }),
      ) as Record<MealSplitSlot, MacroText>,
  );
  const macroRead = readMealMacros(macroText);
  const derivedSplit = macroRead.ok ? splitFromMacros(macroRead.macros) : null;
  const macroSum = sumMealMacros(macroRead.ok ? macroRead.macros : {});
  const splitSum = MEAL_SPLIT_SLOTS.reduce((a, k) => a + (Number.isFinite(splitValues[k]) ? (splitValues[k] ?? 0) : 0), 0);
  // Une proposition du moteur reste « moteur » tant que ses chiffres ne sont pas modifiés.
  const [fromEngine, setFromEngine] = useState(init.origin === 'engine');
  const [error, setError] = useState<string | null>(null);
  const save = useNutritionMutation((s, input: DayTypeInput) => s.saveDayType(id, input));
  const edit = (set: (v: string) => void) => (v: string) => {
    set(v);
    setFromEngine(false);
  };
  const values = {
    energy_kcal: parseIntOrNull(energy),
    protein_g: parseDecimal(protein),
    carbs_g: parseDecimal(carbs),
    fat_g: parseDecimal(fat),
  };
  const valid = Object.values(values).every((v) => v === null || Number.isFinite(v));
  const consistency = valid ? checkTargetsConsistency(values) : null;

  const submit = () => {
    setError(null);
    const r = dayTypeInputSchema.safeParse({
      name,
      category,
      carb_level: level,
      ...values,
      fiber_g: parseDecimal(fiber),
      water_ml: parseIntOrNull(water),
      origin: fromEngine ? 'engine' : 'manual',
      algorithm_version: fromEngine ? (init.algorithm_version ?? null) : null,
      rationale: fromEngine ? (init.rationale ?? null) : null,
      is_default: isDefault,
      meal_split: macroRead.ok
        ? {
            ...(derivedSplit ?? splitValues),
            ...(Object.keys(macroRead.macros).length ? { macros: mealMacrosToJson(macroRead.macros) } : {}),
          }
        : splitValues,
    });
    if (!macroRead.ok) {
      setError(macroRead.error);
      return;
    }
    if (!r.success) {
      setError(firstIssue(r.error));
      return;
    }
    save.mutate(r.data, { onSuccess: onDone, onError: (e) => setError(nutritionErrorMessage(e)) });
  };

  return (
    <Card className="gap-s12">
      <CardHeader title={id ? 'Modifier le type' : 'Nouveau type de journée'} />
      <TextField
        label="Nom"
        value={name}
        onChangeText={setName}
        maxLength={40}
        placeholder="Sortie longue"
      />
      <Text variant="caption">Catégorie</Text>
      <ChipGroup
        options={DAY_CATEGORIES}
        labels={dayCategoryLabels}
        selected={[category]}
        onToggle={setCategory}
      />
      <Text variant="caption">Niveau de glucides (facultatif, carb cycling)</Text>
      <View className="flex-row flex-wrap gap-s8">
        {CARB_LEVELS.map((l) => (
          <ChoiceChip
            key={l}
            label={carbLevelLabels[l]}
            selected={level === l}
            onPress={() => setLevel(level === l ? null : l)}
          />
        ))}
      </View>
      <View className="gap-s12 md:flex-row">
        <View className="flex-1">
          <TextField
            label="Énergie (kcal)"
            value={energy}
            onChangeText={edit(setEnergy)}
            keyboardType="number-pad"
          />
        </View>
        <View className="flex-1">
          <TextField
            label="Protéines (g)"
            value={protein}
            onChangeText={edit(setProtein)}
            keyboardType="decimal-pad"
          />
        </View>
      </View>
      <View className="gap-s12 md:flex-row">
        <View className="flex-1">
          <TextField
            label="Glucides (g)"
            value={carbs}
            onChangeText={edit(setCarbs)}
            keyboardType="decimal-pad"
          />
        </View>
        <View className="flex-1">
          <TextField
            label="Lipides (g)"
            value={fat}
            onChangeText={edit(setFat)}
            keyboardType="decimal-pad"
          />
        </View>
      </View>
      <View className="gap-s12 md:flex-row">
        <View className="flex-1">
          <TextField
            label="Fibres (g, facultatif)"
            value={fiber}
            onChangeText={setFiber}
            keyboardType="decimal-pad"
          />
        </View>
        <View className="flex-1">
          <TextField
            label="Eau (ml, facultatif)"
            value={water}
            onChangeText={setWater}
            keyboardType="number-pad"
          />
        </View>
      </View>
      <View className="gap-s8">
        <Text variant="heading">Objectifs par repas (facultatif)</Text>
        <Text variant="caption">
          Protéines, glucides et lipides en grammes, et kcal si tu veux les fixer (sinon calculées à
          partir des grammes). Un repas rempli garde ces objectifs ; les autres suivent la
          répartition en %.
        </Text>
        {MEAL_SPLIT_SLOTS.map((slot) => {
          const m = macroRead.ok ? macroRead.macros[slot] : undefined;
          return (
            <View key={slot} className="gap-s4">
              {/* Nom du repas sur sa ligne : rien n'est coupé, même sur un petit écran. */}
              <View className="flex-row items-baseline justify-between gap-s8">
                <Text variant="body">{mealSlotLabels[slot]}</Text>
                <Text variant="caption">
                  {m ? `${mealMacrosKcal(m).toLocaleString('fr-FR')} kcal${m.k ? ' (fixées)' : ''}` : ''}
                </Text>
              </View>
              <View className="flex-row gap-s8">
                {MACRO_COLS.map((c) => (
                  <View key={c.k} className="flex-1 gap-s4">
                    <Text variant="label" className="text-center">
                      {c.label}
                    </Text>
                    <TextInput
                      accessibilityLabel={`${mealSlotLabels[slot]} : ${c.name}`}
                      value={macroText[slot][c.k]}
                      onChangeText={(v) => setMacroText({ ...macroText, [slot]: { ...macroText[slot], [c.k]: v } })}
                      keyboardType={c.k === 'k' ? 'number-pad' : 'decimal-pad'}
                      onFocus={reveal}
                      maxLength={c.k === 'k' ? 4 : 5}
                      placeholder={c.k === 'k' && m ? String(macrosKcal(m)) : '—'}
                      className="min-h-touch rounded-control border border-line bg-surface px-s4 text-center font-sans text-body text-ink"
                    />
                  </View>
                ))}
              </View>
            </View>
          );
        })}
        {macroSum ? (
          <View className="gap-s8">
            <Text variant="caption" accessibilityLiveRegion="polite">
              Total des repas : {fmtG(macroSum.p)} g de protéines · {fmtG(macroSum.c)} g de glucides ·{' '}
              {fmtG(macroSum.f)} g de lipides · {macroSum.kcal.toLocaleString('fr-FR')} kcal
            </Text>
            <Button
              label="Reprendre ces totaux pour la journée"
              variant="outline"
              size={36}
              onPress={() => {
                setProtein(toInput(macroSum.p, 1));
                setCarbs(toInput(macroSum.c, 1));
                setFat(toInput(macroSum.f, 1));
                setEnergy(String(macroSum.kcal));
                setFromEngine(false);
              }}
            />
          </View>
        ) : null}
        {!macroRead.ok ? <ErrorText message={macroRead.error} /> : null}
      </View>
      {derivedSplit ? (
        <Text variant="caption">
          Répartition de l’énergie déduite des objectifs par repas :{' '}
          {MEAL_SPLIT_SLOTS.map((k) => `${mealSlotLabels[k]} ${derivedSplit[k]} %`).join(' · ')}.
        </Text>
      ) : (
        <>
          <Text variant="caption">Répartition de l’énergie entre les repas (%)</Text>
          <View className="flex-row flex-wrap gap-s8">
            {MEAL_SPLIT_SLOTS.map((k) => (
              <View key={k} className="min-w-[120px] flex-1">
                <TextField
                  label={mealSlotLabels[k]}
                  value={split[k]}
                  onChangeText={(v) => setSplit({ ...split, [k]: v })}
                  keyboardType="number-pad"
                  maxLength={3}
                />
              </View>
            ))}
          </View>
          <Text variant="caption" accessibilityLiveRegion="polite">
            {splitSum === 100
              ? 'Total 100 % : chaque repas a son objectif de kcal et de macros.'
              : `Total ${splitSum} % : la répartition doit faire 100 %.`}
          </Text>
        </>
      )}
      {consistency ? (
        <Text variant="caption" accessibilityLiveRegion="polite">
          {consistency.message}
        </Text>
      ) : null}
      <Toggle
        label={
          hasDefault && !init.is_default
            ? 'Type par défaut (remplace le type par défaut actuel)'
            : 'Type par défaut'
        }
        value={isDefault}
        onValueChange={setDefault}
      />
      {fromEngine && init.rationale ? <Text variant="caption">{init.rationale}</Text> : null}
      <ErrorText message={error} />
      <Button label="Enregistrer" variant="nutrition" loading={save.isPending} onPress={submit} />
      <Button label="Annuler" variant="outline" onPress={onDone} />
    </Card>
  );
}

const SESSION_PRESETS = [0, 45, 90] as const;
const categorySport: Partial<Record<DayCategory, SportType>> = {
  running: 'running',
  strength: 'strength_training',
  tennis: 'tennis',
};

/**
 * Calculateur (cahier § 8.1 à 8.3) : besoins estimés, puis objectifs proposés avec leurs raisons.
 * Rien n'est enregistré tant que l'utilisateur ne valide pas.
 */
function Calculator({ onUse }: { onUse: (init: Partial<DayTypeInput>) => void }) {
  const ctx = useSportContext();
  const profile = useProfile();
  const weight = useLatestWeight(ctx.healthConsent);
  const p = profile.data;
  const [open, setOpen] = useState(false);
  const [wText, setWText] = useState('');
  const [level, setLevel] = useState<ActivityLevel>('light');
  const goal = p?.goals[0]?.goal_type ?? null;
  const [direction, setDirection] = useState<EnergyDirection>(directionForGoal(goal));
  const [category, setCategory] = useState<DayCategory>('rest');
  const [minutes, setMinutes] = useState<(typeof SESSION_PRESETS)[number]>(0);
  const create = useNutritionMutation(async (s, inputs: DayTypeInput[]) => {
    for (const i of inputs) await s.saveDayType(null, i);
  });

  if (!open)
    return (
      <Card className="gap-s8">
        <CardHeader title="Estimer mes besoins" right={<ProvenanceBadge kind="estimated" />} />
        <Text variant="secondary">
          Le moteur estime ta dépense et propose des objectifs, avec ses raisons. Tu valides ou tu
          ajustes.
        </Text>
        <Button label="Ouvrir le calculateur" variant="secondary" onPress={() => setOpen(true)} />
      </Card>
    );

  const kg = parseDecimal(wText) ?? (weight.data ? Number(weight.data.weight_kg) : null);
  const heightCm = p?.profile.height_m ? Math.round(Number(p.profile.height_m) * 100) : null;
  const age = p?.profile.birth_date ? ageOn(p.profile.birth_date, ctx.today) : null;
  let proposal: { value: TargetsProposal; warnings: string[]; bmr: number } | null = null;
  let problem: string | null = null;
  if (!kg || !Number.isFinite(kg)) problem = 'Indique ton poids.';
  else if (!heightCm || age === null)
    problem = 'Renseigne ta taille et ta date de naissance dans ton profil.';
  else {
    try {
      const bmr = estimateBmr('mifflin_st_jeor', {
        weightKg: kg,
        heightCm,
        age,
        sex: p?.profile.biological_sex ?? null,
      });
      const sport = categorySport[category];
      const exp = dailyExpenditure(
        bmr.kcal,
        level,
        sport && minutes ? [{ sport, durationMin: minutes }] : [],
        kg,
      );
      const r = proposeTargets({
        expenditureKcal: exp.totalKcal,
        bmrKcal: bmr.kcal,
        bodyMassKg: kg,
        direction,
      });
      proposal = {
        value: r.value,
        bmr: bmr.kcal,
        warnings: [...bmr.warnings, ...r.warnings].map((w) => w.message),
      };
    } catch {
      problem = 'Valeurs hors des plages prises en charge.';
    }
  }
  const cycling =
    proposal && kg
      ? carbCyclingTargets({
          bodyMassKg: kg,
          proteinG: proposal.value.protein_g,
          fatG: proposal.value.fat_g,
          fiberG: proposal.value.fiber_g,
          floorKcal: proposal.bmr,
        })
      : null;

  return (
    <Card className="gap-s12">
      <CardHeader title="Estimer mes besoins" right={<ProvenanceBadge kind="estimated" />} />
      <TextField
        label={`Poids (kg)${weight.data ? `, dernière pesée ${toInput(Number(weight.data.weight_kg), 1)} kg` : ''}`}
        value={wText}
        onChangeText={setWText}
        keyboardType="decimal-pad"
        placeholder={weight.data ? toInput(Number(weight.data.weight_kg), 1) : '70'}
      />
      <Text variant="caption">Activité hors sport</Text>
      <ChipGroup
        options={ACTIVITY_LEVELS}
        labels={activityLevelLabels}
        selected={[level]}
        onToggle={setLevel}
      />
      <Text variant="caption">Direction</Text>
      <ChipGroup
        options={ENERGY_DIRECTIONS}
        labels={directionLabels}
        selected={[direction]}
        onToggle={setDirection}
      />
      <Text variant="caption">Journée de</Text>
      <ChipGroup
        options={DAY_CATEGORIES}
        labels={dayCategoryLabels}
        selected={[category]}
        onToggle={setCategory}
      />
      {categorySport[category] ? (
        <View className="flex-row flex-wrap gap-s8">
          {SESSION_PRESETS.map((m) => (
            <ChoiceChip
              key={m}
              label={m ? `${m} min` : 'sans séance'}
              selected={minutes === m}
              onPress={() => setMinutes(m)}
            />
          ))}
        </View>
      ) : null}
      {problem ? <Text variant="secondary">{problem}</Text> : null}
      {proposal ? (
        <View className="gap-s8 rounded-control bg-surface-2 p-s12">
          <Text variant="heading">
            {proposal.value.energy_kcal} kcal · Protéines {proposal.value.protein_g} g · Glucides{' '}
            {proposal.value.carbs_g} g · Lipides {proposal.value.fat_g} g
          </Text>
          {proposal.value.rationale.map((r) => (
            <Text key={r} variant="caption">
              {r}
            </Text>
          ))}
          {proposal.warnings.map((w) => (
            <Text key={w} variant="caption">
              {w}
            </Text>
          ))}
          <ProvenanceBadge
            kind="estimated"
            source={`${TARGETS_ALGORITHM.id} v${TARGETS_ALGORITHM.version}`}
          />
          <Button
            label="Créer un type avec ces objectifs"
            variant="nutrition"
            onPress={() =>
              onUse({
                name: dayCategoryLabels[category],
                category,
                carb_level: null,
                energy_kcal: proposal.value.energy_kcal,
                protein_g: proposal.value.protein_g,
                carbs_g: proposal.value.carbs_g,
                fat_g: proposal.value.fat_g,
                fiber_g: proposal.value.fiber_g,
                origin: 'engine',
                algorithm_version: algorithmTag(TARGETS_ALGORITHM),
                rationale: proposal.value.rationale.join(' '),
              })
            }
          />
        </View>
      ) : null}
      {cycling ? (
        <View className="gap-s8">
          <Text variant="heading">Carb cycling</Text>
          <Text variant="caption">
            Protéines et lipides constants, glucides selon le niveau. Tu choisis le niveau de chaque
            jour ; un jour sans séance n’est jamais abaissé d’office.
          </Text>
          {cycling.value.map((d) => (
            <Text key={d.level} variant="body">
              {carbLevelShort[d.level]} : {d.energy_kcal} kcal · Glucides {d.carbs_g} g
              {d.raisedToFloor ? ' (relevé au métabolisme de base)' : ''}
            </Text>
          ))}
          <ErrorText message={create.isError ? 'Création impossible. Réessaie.' : null} />
          <Button
            label="Créer les trois types LOW, MODERATE, HIGH"
            variant="secondary"
            loading={create.isPending}
            onPress={() =>
              create.mutate(
                cycling.value.map((d) => ({
                  name: `Glucides ${d.level === 'low' ? 'bas' : d.level === 'moderate' ? 'modérés' : 'élevés'}`,
                  category: 'custom',
                  carb_level: d.level,
                  energy_kcal: d.energy_kcal,
                  protein_g: d.protein_g,
                  carbs_g: d.carbs_g,
                  fat_g: d.fat_g,
                  fiber_g: d.fiber_g,
                  water_ml: null,
                  origin: 'engine',
                  algorithm_version: algorithmTag(CARB_CYCLING_ALGORITHM),
                  rationale: `Glucides ${carbLevelShort[d.level]} : protéines et lipides constants.`,
                  is_default: false,
                })),
              )
            }
          />
        </View>
      ) : null}
      <Button label="Fermer le calculateur" variant="outline" onPress={() => setOpen(false)} />
    </Card>
  );
}

function History() {
  const history = useTargetHistory();
  const rows = history.data ?? [];
  if (!rows.length) return null;
  const ops = { insert: 'Création', update: 'Modification', delete: 'Suppression' } as const;
  return (
    <Card className="gap-s8">
      <CardHeader title="Historique des objectifs" right={<ProvenanceBadge kind="declared" />} />
      {rows.slice(0, 10).map((h) => {
        const s = h.snapshot as { name?: string; energy_kcal?: number | null; origin?: string };
        return (
          <Text key={h.id} variant="caption">
            {new Date(h.changed_at).toLocaleDateString('fr-FR')} · {ops[h.op]} · {s.name ?? '—'}
            {s.energy_kcal ? ` · ${s.energy_kcal} kcal` : ''}
            {s.origin === 'engine' ? ' · proposition validée' : ''}
          </Text>
        );
      })}
    </Card>
  );
}
