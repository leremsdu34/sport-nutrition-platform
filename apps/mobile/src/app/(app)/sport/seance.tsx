import type { ExerciseRow, PlannedSessionRow } from '@tandem/api-client';
import {
  ISO_WEEKDAYS,
  RUNNING_SESSION_TYPES,
  RUN_STEP_KINDS,
  SPORT_TYPES,
  STRENGTH_FORMATS,
  TENNIS_SESSION_TYPES,
  TRAINING_UNIT_LABELS,
  addDays,
  distanceFromDisplay,
  distanceToDisplay,
  expandRecurrence,
  formatPace,
  isoWeekday,
  paceToDisplay,
  parseDuration,
  weightFromDisplay,
  weightToDisplay,
  type ExercisePrescription,
  type IsoWeekday,
  type RunStep,
  type RunStepKind,
  type RunningSessionType,
  type SportType,
  type StrengthFormat,
  type StructureItem,
  type TennisSessionType,
} from '@tandem/domain';
import { roundTo } from '@tandem/shared';
import { Button, ChoiceChip, Text, Toggle } from '@tandem/ui';
import {
  plannedSessionInputSchema,
  recurrenceInputSchema,
  type PlannedSessionInput,
} from '@tandem/validation';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { TextField } from '@/components/TextField';
import { ChipGroup } from '@/features/profile/components';
import {
  Col,
  DateField,
  ErrorText,
  QueryState,
  Row,
  ScaleField,
  SectionCard,
  SportScreen,
} from '@/features/sport/components';
import { parseDecimal, parseFrDate, parseIntOrNull, toInput } from '@/features/sport/format';
import {
  useExercises,
  usePlannedOne,
  useSportContext,
  useSportMutation,
} from '@/features/sport/hooks';
import {
  dayLabels,
  isoToFr,
  rpeLabels,
  runStepLabels,
  runningTypeLabels,
  sportLabels,
  strengthFormatLabels,
  tennisTypeLabels,
} from '@/features/sport/labels';
import { ExercisePicker, newKey } from '@/features/sport/StrengthEditor';

type Params = { id?: string; replace?: string; date?: string };

/**
 * Programmer une séance (cahier § 5.4) : création, modification (dont déplacement),
 * remplacement, programme récurrent ; séance structurée pour le running et la musculation.
 */
export default function PlanSessionScreen() {
  const params = useLocalSearchParams<Params>();
  const ctx = useSportContext();
  const sourceId = params.id ?? params.replace;
  const source = usePlannedOne(sourceId);
  const exercises = useExercises();
  const title = params.id
    ? 'Modifier la séance'
    : params.replace
      ? 'Remplacer la séance'
      : 'Programmer une séance';

  if (!ctx.ready) return <SportScreen title={title}>{null}</SportScreen>;
  return (
    <SportScreen title={title}>
      <QueryState query={exercises} label="les exercices">
        {(ex) =>
          sourceId ? (
            <QueryState query={source} label="la séance">
              {(p) => (
                <PlanForm
                  key={p.id}
                  exercises={ex}
                  initial={fromRow(p, ctx.units)}
                  mode={params.id ? 'edit' : 'replace'}
                  sourceId={p.id}
                />
              )}
            </QueryState>
          ) : (
            <PlanForm exercises={ex} initial={blank(params.date ?? ctx.today)} mode="create" />
          )
        }
      </QueryState>
    </SportScreen>
  );
}

interface StepDraft {
  key: string;
  kind: RunStepKind | 'repeat';
  duration: string;
  distance: string;
  paceMin: string;
  paceMax: string;
  times: string;
  /** Étapes d'une répétition (course, récupération). */
  steps: StepDraft[];
}
interface PrescriptionDraft {
  key: string;
  exerciseId: string;
  sets: string;
  reps: string;
  duration: string;
  load: string;
  rest: string;
  tempo: string;
}
interface Draft {
  sport: SportType;
  title: string;
  date: string;
  time: string;
  duration: string;
  distance: string;
  rpe: number | null;
  runningType: RunningSessionType | null;
  strengthFormat: StrengthFormat | null;
  tennisType: TennisSessionType | null;
  notes: string;
  steps: StepDraft[];
  prescriptions: PrescriptionDraft[];
  repeat: boolean;
  weekdays: IsoWeekday[];
  until: string;
}

const step = (kind: StepDraft['kind'], p: Partial<StepDraft> = {}): StepDraft => ({
  key: newKey(),
  kind,
  duration: '',
  distance: '',
  paceMin: '',
  paceMax: '',
  times: kind === 'repeat' ? '6' : '',
  steps: kind === 'repeat' ? [step('run'), step('recovery')] : [],
  ...p,
});

function blank(date: string): Draft {
  return {
    sport: 'running',
    title: '',
    date: isoToFr(date),
    time: '',
    duration: '',
    distance: '',
    rpe: null,
    runningType: null,
    strengthFormat: null,
    tennisType: null,
    notes: '',
    steps: [],
    prescriptions: [],
    repeat: false,
    weekdays: [isoWeekday(date) as IsoWeekday],
    until: isoToFr(addDays(date, 7 * 8 - 1)),
  };
}

const secText = (s: number | undefined) =>
  s == null
    ? ''
    : s % 60 === 0
      ? String(s / 60)
      : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

function fromRow(p: PlannedSessionRow, units: 'metric' | 'imperial'): Draft {
  const items = (Array.isArray(p.structure) ? p.structure : []) as unknown as StructureItem[];
  const toStep = (s: RunStep): StepDraft =>
    step(s.kind, {
      duration: secText(s.duration_s),
      distance: s.distance_m ? toInput(s.distance_m, 0) : '',
      paceMin: s.pace_min_s_per_km ? formatPace(paceToDisplay(s.pace_min_s_per_km, units)) : '',
      paceMax: s.pace_max_s_per_km ? formatPace(paceToDisplay(s.pace_max_s_per_km, units)) : '',
    });
  return {
    ...blank(p.scheduled_on),
    sport: p.sport,
    title: p.title ?? '',
    time: p.start_time?.slice(0, 5) ?? '',
    duration: p.planned_duration_min ? String(p.planned_duration_min) : '',
    distance: p.planned_distance_m
      ? toInput(distanceToDisplay(p.planned_distance_m, units), 2)
      : '',
    rpe: p.target_rpe,
    runningType: p.running_type,
    strengthFormat: p.strength_format,
    tennisType: p.tennis_type,
    notes: p.notes ?? '',
    steps: items
      .filter(
        (i): i is RunStep | Extract<StructureItem, { kind: 'repeat' }> => i.kind !== 'exercise',
      )
      .map((i) =>
        i.kind === 'repeat'
          ? step('repeat', { times: String(i.times), steps: i.steps.map(toStep) })
          : toStep(i),
      ),
    prescriptions: items
      .filter((i): i is ExercisePrescription => i.kind === 'exercise')
      .map((i) => ({
        key: newKey(),
        exerciseId: i.exercise_id,
        sets: String(i.sets),
        reps: i.reps != null ? String(i.reps) : '',
        duration: i.duration_s != null ? String(i.duration_s) : '',
        load: i.load_kg != null ? toInput(weightToDisplay(i.load_kg, units), 1) : '',
        rest: i.rest_s != null ? String(i.rest_s) : '',
        tempo: i.tempo ?? '',
      })),
  };
}

/** Allure saisie « 4:30 » (par km ou mile) → secondes par km. */
function parsePace(text: string, units: 'metric' | 'imperial'): number | null | 'invalid' {
  const t = text.trim();
  if (!t) return null;
  const m = /^(\d{1,2}):([0-5]\d)$/.exec(t);
  if (!m) return 'invalid';
  const perUnit = Number(m[1]) * 60 + Number(m[2]);
  return Math.round(units === 'metric' ? perUnit : (perUnit * 1000) / 1609.344);
}

function PlanForm({
  exercises,
  initial,
  mode,
  sourceId,
}: {
  exercises: ExerciseRow[];
  initial: Draft;
  mode: 'create' | 'edit' | 'replace';
  sourceId?: string;
}) {
  const ctx = useSportContext();
  const router = useRouter();
  const [d, setD] = useState<Draft>(initial);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const patch = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const u = TRAINING_UNIT_LABELS[ctx.units];

  const save = useSportMutation(
    async (
      s,
      input: {
        session: PlannedSessionInput;
        recurrence: { weekdays: IsoWeekday[]; from: string; to: string } | null;
      },
    ) => {
      if (mode === 'edit' && sourceId) return s.savePlanned(input.session, sourceId);
      if (mode === 'replace' && sourceId) return s.replacePlanned(sourceId, input.session);
      if (input.recurrence) return s.createRecurring(input.session, input.recurrence);
      return s.savePlanned(input.session);
    },
  );

  const buildSteps = (list: StepDraft[]): StructureItem[] | string => {
    const out: StructureItem[] = [];
    for (const s of list) {
      if (s.kind === 'repeat') {
        const times = parseIntOrNull(s.times);
        const inner = buildSteps(s.steps);
        if (typeof inner === 'string') return inner;
        if (times == null || Number.isNaN(times)) return 'Répétition : nombre de fois attendu';
        out.push({ kind: 'repeat', times, steps: inner as RunStep[] });
        continue;
      }
      const dur = s.duration.trim() ? parseDuration(s.duration) : null;
      const dist = parseDecimal(s.distance);
      const pMin = parsePace(s.paceMin, ctx.units);
      const pMax = parsePace(s.paceMax, ctx.units);
      if (s.duration.trim() && dur == null) return `${runStepLabels[s.kind]} : durée invalide`;
      if (Number.isNaN(dist)) return `${runStepLabels[s.kind]} : distance invalide`;
      if (pMin === 'invalid' || pMax === 'invalid')
        return `${runStepLabels[s.kind]} : allure au format 4:30`;
      const r: RunStep = { kind: s.kind };
      if (dur != null) r.duration_s = dur;
      if (dist != null) r.distance_m = dist;
      // Allure saisie « de … à … » : la plus rapide est la plus petite valeur.
      if (pMin != null && pMax != null) {
        r.pace_min_s_per_km = Math.min(pMin, pMax);
        r.pace_max_s_per_km = Math.max(pMin, pMax);
      } else if (pMin != null) r.pace_min_s_per_km = pMin;
      out.push(r);
    }
    return out;
  };

  const submit = async () => {
    const dateIso = parseFrDate(d.date);
    if (!dateIso) return setError('Date au format JJ/MM/AAAA');
    if (d.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(d.time))
      return setError('Heure au format HH:MM');
    const dur = parseIntOrNull(d.duration);
    const dist = parseDecimal(d.distance);
    if (Number.isNaN(dur) || Number.isNaN(dist)) return setError('Un nombre est mal saisi.');

    let structure: StructureItem[] = [];
    if (d.sport === 'running') {
      const s = buildSteps(d.steps);
      if (typeof s === 'string') return setError(s);
      structure = s;
    } else if (d.sport === 'strength_training') {
      for (const p of d.prescriptions) {
        const nums = [
          parseIntOrNull(p.sets),
          parseIntOrNull(p.reps),
          parseIntOrNull(p.duration),
          parseDecimal(p.load),
          parseIntOrNull(p.rest),
        ];
        if (nums.some((n) => Number.isNaN(n)))
          return setError(`${byId.get(p.exerciseId)?.name ?? 'Exercice'} : nombre mal saisi`);
        const [sets, reps, duration, load, rest] = nums as (number | null)[];
        const item: ExercisePrescription = {
          kind: 'exercise',
          exercise_id: p.exerciseId,
          sets: sets ?? 3,
        };
        if (reps != null) item.reps = reps;
        if (duration != null) item.duration_s = duration;
        if (load != null) item.load_kg = roundTo(weightFromDisplay(load, ctx.units), 1);
        if (rest != null) item.rest_s = rest;
        if (p.tempo.trim()) item.tempo = p.tempo.trim().toUpperCase();
        structure.push(item);
      }
    }

    const parsed = plannedSessionInputSchema.safeParse({
      sport: d.sport,
      title: d.title.trim() || null,
      scheduled_on: dateIso,
      start_time: d.time || null,
      planned_duration_min: dur,
      planned_distance_m: dist != null ? roundTo(distanceFromDisplay(dist, ctx.units), 1) : null,
      target_rpe: d.rpe,
      running_type: d.sport === 'running' ? d.runningType : null,
      strength_format: d.sport === 'strength_training' ? d.strengthFormat : null,
      tennis_type: d.sport === 'tennis' ? d.tennisType : null,
      structure,
      notes: d.notes.trim() || null,
    });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Saisie invalide');

    let recurrence = null;
    if (mode === 'create' && d.repeat) {
      const until = parseFrDate(d.until);
      if (!until) return setError('Date de fin au format JJ/MM/AAAA');
      const r = recurrenceInputSchema.safeParse({ weekdays: d.weekdays, from: dateIso, to: until });
      if (!r.success) return setError(r.error.issues[0]?.message ?? 'Récurrence invalide');
      recurrence = r.data;
    }

    setError(null);
    try {
      await save.mutateAsync({ session: parsed.data, recurrence });
      router.back();
    } catch {
      setError('L’enregistrement a échoué. Vérifie ta connexion et réessaie.');
    }
  };

  const occurrences =
    mode === 'create' && d.repeat && parseFrDate(d.date) && parseFrDate(d.until)
      ? expandRecurrence(d.weekdays, parseFrDate(d.date) as string, parseFrDate(d.until) as string)
          .length
      : 0;

  const setStep = (list: StepDraft[], key: string, p: Partial<StepDraft>): StepDraft[] =>
    list.map((s) => (s.key === key ? { ...s, ...p } : { ...s, steps: setStep(s.steps, key, p) }));
  const removeStep = (list: StepDraft[], key: string): StepDraft[] =>
    list.filter((s) => s.key !== key).map((s) => ({ ...s, steps: removeStep(s.steps, key) }));

  const renderStep = (s: StepDraft, nested = false) =>
    s.kind === 'repeat' ? (
      <View key={s.key} className="gap-s8 rounded-control border border-sport p-s12">
        <View className="flex-row items-end gap-s8">
          <View className="w-[120px]">
            <TextField
              label="Répéter (fois)"
              value={s.times}
              keyboardType="number-pad"
              onChangeText={(t) => patch({ steps: setStep(d.steps, s.key, { times: t }) })}
            />
          </View>
          <View className="flex-1" />
          <Button
            label="Retirer"
            variant="outline"
            size={36}
            onPress={() => patch({ steps: removeStep(d.steps, s.key) })}
          />
        </View>
        {s.steps.map((x) => renderStep(x, true))}
        <View className="flex-row flex-wrap gap-s8">
          {(['run', 'recovery'] as const).map((k) => (
            <Button
              key={k}
              label={`+ ${runStepLabels[k]}`}
              variant="secondary"
              size={36}
              onPress={() =>
                patch({ steps: setStep(d.steps, s.key, { steps: [...s.steps, step(k)] }) })
              }
            />
          ))}
        </View>
      </View>
    ) : (
      <View key={s.key} className={`gap-s8 rounded-control bg-surface-2 p-s12 ${nested ? '' : ''}`}>
        <View className="flex-row items-center justify-between">
          <Text variant="heading">{runStepLabels[s.kind]}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Retirer l’étape ${runStepLabels[s.kind]}`}
            onPress={() => patch({ steps: removeStep(d.steps, s.key) })}
            className="min-h-touch min-w-touch items-center justify-center"
          >
            <Text variant="heading" className="text-ink-2">
              ×
            </Text>
          </Pressable>
        </View>
        <Row>
          <Col>
            <TextField
              label="Durée (min ou min:s)"
              value={s.duration}
              keyboardType="numbers-and-punctuation"
              onChangeText={(t) => patch({ steps: setStep(d.steps, s.key, { duration: t }) })}
            />
          </Col>
          <Col>
            <TextField
              label="ou distance (m)"
              value={s.distance}
              keyboardType="decimal-pad"
              onChangeText={(t) => patch({ steps: setStep(d.steps, s.key, { distance: t }) })}
            />
          </Col>
        </Row>
        {s.kind === 'run' ? (
          <Row>
            <Col>
              <TextField
                label={`Allure de (${u.pace})`}
                placeholder="4:20"
                value={s.paceMin}
                keyboardType="numbers-and-punctuation"
                onChangeText={(t) => patch({ steps: setStep(d.steps, s.key, { paceMin: t }) })}
              />
            </Col>
            <Col>
              <TextField
                label={`à (${u.pace})`}
                placeholder="4:30"
                value={s.paceMax}
                keyboardType="numbers-and-punctuation"
                onChangeText={(t) => patch({ steps: setStep(d.steps, s.key, { paceMax: t }) })}
              />
            </Col>
          </Row>
        ) : null}
      </View>
    );

  return (
    <>
      {mode === 'replace' ? (
        <Text variant="secondary">La séance d’origine restera visible comme « remplacée ».</Text>
      ) : null}
      <SectionCard title="Séance">
        <ChipGroup
          options={SPORT_TYPES}
          labels={sportLabels}
          selected={[d.sport]}
          onToggle={(s) =>
            patch({ sport: s, runningType: null, strengthFormat: null, tennisType: null })
          }
        />
        {d.sport === 'running' ? (
          <ChipGroup
            options={RUNNING_SESSION_TYPES}
            labels={runningTypeLabels}
            selected={d.runningType ? [d.runningType] : []}
            onToggle={(t) => patch({ runningType: d.runningType === t ? null : t })}
          />
        ) : null}
        {d.sport === 'strength_training' ? (
          <ChipGroup
            options={STRENGTH_FORMATS}
            labels={strengthFormatLabels}
            selected={d.strengthFormat ? [d.strengthFormat] : []}
            onToggle={(t) => patch({ strengthFormat: d.strengthFormat === t ? null : t })}
          />
        ) : null}
        {d.sport === 'tennis' ? (
          <ChipGroup
            options={TENNIS_SESSION_TYPES}
            labels={tennisTypeLabels}
            selected={d.tennisType ? [d.tennisType] : []}
            onToggle={(t) => patch({ tennisType: d.tennisType === t ? null : t })}
          />
        ) : null}
        <TextField
          label="Titre (facultatif)"
          value={d.title}
          onChangeText={(t) => patch({ title: t })}
          maxLength={80}
        />
      </SectionCard>

      <SectionCard title="Quand">
        <DateField
          label="Date"
          value={d.date}
          onChange={(v) => patch({ date: v })}
          shortcuts={[
            { label: 'Aujourd’hui', iso: ctx.today },
            { label: 'Demain', iso: addDays(ctx.today, 1) },
          ]}
        />
        <Row>
          <Col>
            <TextField
              label="Heure (facultatif)"
              placeholder="HH:MM"
              value={d.time}
              onChangeText={(t) => patch({ time: t })}
              keyboardType="numbers-and-punctuation"
            />
          </Col>
          <Col>
            <TextField
              label="Durée prévue (min)"
              value={d.duration}
              onChangeText={(t) => patch({ duration: t })}
              keyboardType="number-pad"
            />
          </Col>
          {d.sport === 'running' ||
          d.sport === 'cycling' ||
          d.sport === 'hiking' ||
          d.sport === 'swimming' ? (
            <Col>
              <TextField
                label={`Distance prévue (${u.distance})`}
                value={d.distance}
                onChangeText={(t) => patch({ distance: t })}
                keyboardType="decimal-pad"
              />
            </Col>
          ) : null}
        </Row>
        <ScaleField
          label="Intensité visée (RPE)"
          min={1}
          max={10}
          value={d.rpe}
          labels={rpeLabels}
          onChange={(v) => patch({ rpe: v })}
        />
        {mode === 'create' ? (
          <>
            <Toggle
              label="Répéter chaque semaine (programme récurrent)"
              value={d.repeat}
              onValueChange={(v) => patch({ repeat: v })}
            />
            {d.repeat ? (
              <>
                <View className="flex-row flex-wrap gap-s8">
                  {ISO_WEEKDAYS.map((w) => (
                    <ChoiceChip
                      key={w}
                      label={dayLabels[w]}
                      selected={d.weekdays.includes(w)}
                      onPress={() =>
                        patch({
                          weekdays: d.weekdays.includes(w)
                            ? d.weekdays.filter((x) => x !== w)
                            : [...d.weekdays, w],
                        })
                      }
                    />
                  ))}
                </View>
                <DateField
                  label="Jusqu’au"
                  value={d.until}
                  onChange={(v) => patch({ until: v })}
                  shortcuts={[]}
                />
                <Text variant="caption">
                  {occurrences} séance{occurrences > 1 ? 's' : ''} seront créées (26 semaines au
                  plus). Chacune reste modifiable.
                </Text>
              </>
            ) : null}
          </>
        ) : null}
      </SectionCard>

      {d.sport === 'running' ? (
        <SectionCard
          title="Séance structurée"
          hint="Facultatif : échauffement, blocs répétés, retour au calme."
        >
          {d.steps.map((s) => renderStep(s))}
          <View className="flex-row flex-wrap gap-s8">
            {RUN_STEP_KINDS.map((k) => (
              <Button
                key={k}
                label={`+ ${runStepLabels[k]}`}
                variant="secondary"
                size={36}
                onPress={() => patch({ steps: [...d.steps, step(k)] })}
              />
            ))}
            <Button
              label="+ Répétition"
              variant="secondary"
              size={36}
              onPress={() => patch({ steps: [...d.steps, step('repeat')] })}
            />
          </View>
        </SectionCard>
      ) : null}

      {d.sport === 'strength_training' ? (
        <SectionCard title="Exercices prévus" hint="Séries, répétitions, charge, repos, tempo.">
          {d.prescriptions.map((p, i) => {
            const e = byId.get(p.exerciseId);
            const set = (x: Partial<PrescriptionDraft>) =>
              patch({
                prescriptions: d.prescriptions.map((y) => (y.key === p.key ? { ...y, ...x } : y)),
              });
            return (
              <View key={p.key} className="gap-s8 rounded-control bg-surface-2 p-s12">
                <View className="flex-row items-center justify-between gap-s8">
                  <Text variant="heading" className="flex-1">
                    {i + 1}. {e?.name ?? 'Exercice'}
                  </Text>
                  <Button
                    label="Retirer"
                    variant="outline"
                    size={36}
                    onPress={() =>
                      patch({ prescriptions: d.prescriptions.filter((y) => y.key !== p.key) })
                    }
                  />
                </View>
                <Row>
                  <Col>
                    <TextField
                      label="Séries"
                      value={p.sets}
                      keyboardType="number-pad"
                      onChangeText={(t) => set({ sets: t })}
                    />
                  </Col>
                  {e?.measure === 'time' ? (
                    <Col>
                      <TextField
                        label="Durée (s)"
                        value={p.duration}
                        keyboardType="number-pad"
                        onChangeText={(t) => set({ duration: t })}
                      />
                    </Col>
                  ) : (
                    <Col>
                      <TextField
                        label="Répétitions"
                        value={p.reps}
                        keyboardType="number-pad"
                        onChangeText={(t) => set({ reps: t })}
                      />
                    </Col>
                  )}
                  <Col>
                    <TextField
                      label={`Charge (${u.load})`}
                      value={p.load}
                      keyboardType="decimal-pad"
                      onChangeText={(t) => set({ load: t })}
                    />
                  </Col>
                  <Col>
                    <TextField
                      label="Repos (s)"
                      value={p.rest}
                      keyboardType="number-pad"
                      onChangeText={(t) => set({ rest: t })}
                    />
                  </Col>
                  <Col>
                    <TextField
                      label="Tempo"
                      value={p.tempo}
                      onChangeText={(t) => set({ tempo: t.toUpperCase() })}
                    />
                  </Col>
                </Row>
              </View>
            );
          })}
          {picking ? (
            <ExercisePicker
              exercises={exercises}
              onClose={() => setPicking(false)}
              onPick={(e) => {
                patch({
                  prescriptions: [
                    ...d.prescriptions,
                    {
                      key: newKey(),
                      exerciseId: e.id,
                      sets: String(e.default_sets ?? 3),
                      reps:
                        e.measure === 'reps' && e.default_reps != null
                          ? String(e.default_reps)
                          : '',
                      duration: e.measure === 'time' ? '30' : '',
                      load: '',
                      rest: e.default_rest_s != null ? String(e.default_rest_s) : '',
                      tempo: '',
                    },
                  ],
                });
                setPicking(false);
              }}
            />
          ) : (
            <Button
              label="Ajouter un exercice"
              variant="secondary"
              onPress={() => setPicking(true)}
            />
          )}
        </SectionCard>
      ) : null}

      <SectionCard title="Notes">
        <TextField
          label="Consignes, objectif de la séance"
          value={d.notes}
          onChangeText={(t) => patch({ notes: t })}
          multiline
          maxLength={1000}
        />
      </SectionCard>

      <ErrorText message={error} />
      <Button
        label={
          mode === 'edit'
            ? 'Enregistrer'
            : mode === 'replace'
              ? 'Remplacer la séance'
              : d.repeat
                ? 'Créer le programme'
                : 'Programmer'
        }
        loading={save.isPending}
        onPress={() => void submit()}
      />
    </>
  );
}
