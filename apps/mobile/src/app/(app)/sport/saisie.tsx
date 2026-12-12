import type { ActivityDetail, ExerciseRow, PlannedSessionRow } from '@tandem/api-client';
import {
  BODY_AREAS,
  DATA_QUALITIES,
  RUNNING_SESSION_TYPES,
  SPORT_TYPES,
  STRENGTH_FORMATS,
  TENNIS_SESSION_TYPES,
  TRAINING_UNIT_LABELS,
  addDays,
  distanceFromDisplay,
  distanceToDisplay,
  elevationFromDisplay,
  elevationToDisplay,
  formatDuration,
  hasDistance,
  parseDuration,
  utcToZoned,
  weightFromDisplay,
  weightToDisplay,
  zonedTimeToUtc,
  type BodyArea,
  type DataQuality,
  type ExercisePrescription,
  type RunningSessionType,
  type SportType,
  type StrengthFormat,
  type TennisSessionType,
} from '@tandem/domain';
import { roundTo } from '@tandem/shared';
import { suggestPlannedMatch } from '@tandem/training-engine';
import { Button, Card, Text } from '@tandem/ui';
import {
  activityHealthInputSchema,
  activityInputSchema,
  exerciseSetsInputSchema,
  type ActivityHealthInput,
  type ExerciseSetInput,
} from '@tandem/validation';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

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
  useActivity,
  useExercises,
  usePlanned,
  usePlannedOne,
  useSportContext,
  useSportMutation,
} from '@/features/sport/hooks';
import {
  bodyAreaLabels,
  fatigueLabels,
  isoToFr,
  qualityLabels,
  rpeLabels,
  runningTypeLabels,
  sportLabels,
  strengthFormatLabels,
  tennisTypeLabels,
} from '@/features/sport/labels';
import {
  ExerciseBlock,
  ExercisePicker,
  emptySet,
  newKey,
  type ExerciseBlockDraft,
} from '@/features/sport/StrengthEditor';

type Params = { id?: string; planned?: string; date?: string; sport?: string };

/** Saisie manuelle d'une activité (cahier § 5) : running, musculation, tennis, autres sports. */
export default function ActivityEntryScreen() {
  const params = useLocalSearchParams<Params>();
  const ctx = useSportContext();
  const existing = useActivity(params.id);
  const planned = usePlannedOne(params.id ? undefined : params.planned);
  const exercises = useExercises();

  const title = params.id ? 'Modifier l’activité' : 'Nouvelle activité';
  if (!ctx.ready) return <SportScreen title={title}>{null}</SportScreen>;
  return (
    <SportScreen
      title={title}
      intro={
        params.id
          ? undefined
          : 'Saisie manuelle : les valeurs sont enregistrées comme déclarées par toi.'
      }
    >
      <QueryState query={exercises} label="les exercices">
        {(ex) =>
          params.id ? (
            <QueryState query={existing} label="l’activité">
              {(d) => (
                <ActivityForm
                  key={d.activity.id}
                  exercises={ex}
                  initial={fromDetail(d, ctx)}
                  id={d.activity.id}
                />
              )}
            </QueryState>
          ) : params.planned ? (
            <QueryState query={planned} label="la séance prévue">
              {(p) => <ActivityForm key={p.id} exercises={ex} initial={fromPlanned(p, ex, ctx)} />}
            </QueryState>
          ) : (
            <ActivityForm exercises={ex} initial={blank(params, ctx)} />
          )
        }
      </QueryState>
    </SportScreen>
  );
}

type Ctx = ReturnType<typeof useSportContext>;

interface Draft {
  sport: SportType;
  title: string;
  date: string;
  time: string;
  duration: string;
  distance: string;
  elevation: string;
  cadence: string;
  rpe: number | null;
  fatigue: number | null;
  energy: string;
  energyQuality: DataQuality | null;
  runningType: RunningSessionType | null;
  strengthFormat: StrengthFormat | null;
  tennisType: TennisSessionType | null;
  notes: string;
  plannedId: string | null;
  blocks: ExerciseBlockDraft[];
  avgHr: string;
  maxHr: string;
  area: BodyArea | null;
  level: number | null;
  note: string;
  hadHealth: boolean;
}

function blank(p: Params, ctx: Ctx): Draft {
  const sport = (SPORT_TYPES as readonly string[]).includes(p.sport ?? '')
    ? (p.sport as SportType)
    : 'running';
  return {
    sport,
    title: '',
    date: isoToFr(p.date && p.date <= ctx.today ? p.date : ctx.today),
    time: '18:00',
    duration: '',
    distance: '',
    elevation: '',
    cadence: '',
    rpe: null,
    fatigue: null,
    energy: '',
    energyQuality: null,
    runningType: null,
    strengthFormat: null,
    tennisType: null,
    notes: '',
    plannedId: null,
    blocks: [],
    avgHr: '',
    maxHr: '',
    area: null,
    level: null,
    note: '',
    hadHealth: false,
  };
}

function fromPlanned(p: PlannedSessionRow, ex: ExerciseRow[], ctx: Ctx): Draft {
  const byId = new Map(ex.map((e) => [e.id, e]));
  const structure = Array.isArray(p.structure)
    ? (p.structure as unknown as ExercisePrescription[])
    : [];
  const blocks = structure
    .filter((s) => s.kind === 'exercise' && byId.has(s.exercise_id))
    .map((s) => ({
      key: newKey(),
      exerciseId: s.exercise_id,
      sets: Array.from({ length: s.sets }, () => ({
        ...emptySet(byId.get(s.exercise_id)),
        reps: s.reps != null ? String(s.reps) : '',
        duration: s.duration_s != null ? String(s.duration_s) : '',
        load: s.load_kg != null ? toInput(weightToDisplay(s.load_kg, ctx.units), 1) : '',
        rest: s.rest_s != null ? String(s.rest_s) : '',
        tempo: s.tempo ?? '',
      })),
    }));
  return {
    ...blank({ sport: p.sport }, ctx),
    sport: p.sport,
    title: p.title ?? '',
    date: isoToFr(p.scheduled_on),
    time: p.start_time?.slice(0, 5) ?? '18:00',
    duration: p.planned_duration_min ? String(p.planned_duration_min) : '',
    distance: p.planned_distance_m
      ? toInput(distanceToDisplay(p.planned_distance_m, ctx.units), 2)
      : '',
    runningType: p.running_type,
    strengthFormat: p.strength_format,
    tennisType: p.tennis_type,
    plannedId: p.id,
    blocks,
  };
}

function fromDetail(d: ActivityDetail, ctx: Ctx): Draft {
  const a = d.activity;
  const local = utcToZoned(a.started_at, a.timezone);
  const blocks: ExerciseBlockDraft[] = [];
  for (const s of d.sets) {
    let b = blocks[s.position - 1];
    if (!b) {
      b = { key: newKey(), exerciseId: s.exercise_id, sets: [] };
      blocks[s.position - 1] = b;
    }
    b.sets.push({
      reps: s.reps != null ? String(s.reps) : '',
      load: s.load_kg != null ? toInput(weightToDisplay(s.load_kg, ctx.units), 1) : '',
      duration: s.duration_s != null ? String(s.duration_s) : '',
      rest: s.rest_s != null ? String(s.rest_s) : '',
      tempo: s.tempo ?? '',
      warmup: s.is_warmup,
      round: s.round != null ? String(s.round) : '',
    });
  }
  return {
    sport: a.sport,
    title: a.title ?? '',
    date: isoToFr(local.date),
    time: local.time,
    duration: formatDuration(a.duration_s),
    distance: a.distance_m ? toInput(distanceToDisplay(a.distance_m, ctx.units), 2) : '',
    elevation:
      a.elevation_gain_m != null
        ? toInput(elevationToDisplay(a.elevation_gain_m, ctx.units), 0)
        : '',
    cadence: a.avg_cadence_spm != null ? String(a.avg_cadence_spm) : '',
    rpe: a.rpe,
    fatigue: a.fatigue_after,
    energy: a.energy_kcal != null ? String(a.energy_kcal) : '',
    energyQuality: a.energy_quality,
    runningType: a.running_type,
    strengthFormat: a.strength_format,
    tennisType: a.tennis_type,
    notes: a.notes ?? '',
    plannedId: a.planned_session_id,
    blocks: blocks.filter(Boolean),
    avgHr: d.health?.avg_hr != null ? String(d.health.avg_hr) : '',
    maxHr: d.health?.max_hr != null ? String(d.health.max_hr) : '',
    area: (d.health?.discomfort_area as BodyArea | null) ?? null,
    level: d.health?.discomfort_level ?? null,
    note: d.health?.discomfort_note ?? '',
    hadHealth: d.health != null,
  };
}

function ActivityForm({
  exercises,
  initial,
  id,
}: {
  exercises: ExerciseRow[];
  initial: Draft;
  id?: string;
}) {
  const ctx = useSportContext();
  const router = useRouter();
  const [d, setD] = useState<Draft>(initial);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const patch = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const u = TRAINING_UNIT_LABELS[ctx.units];

  const dateIso = parseFrDate(d.date);
  const sameDay = usePlanned(dateIso ?? '0000-01-01', dateIso ?? '0000-01-01');
  const durationS = parseDuration(d.duration);
  const suggestion =
    !d.plannedId && dateIso && durationS && sameDay.data
      ? suggestPlannedMatch(
          { sport: d.sport, local_date: dateIso, duration_s: durationS },
          sameDay.data,
        )
      : null;
  const linked = d.plannedId ? sameDay.data?.find((p) => p.id === d.plannedId) : undefined;

  const save = useSportMutation((s, draft: Parameters<typeof s.saveActivity>[0]) =>
    s.saveActivity(draft, id),
  );

  const setSport = (sport: SportType) =>
    patch({
      sport,
      runningType: null,
      strengthFormat: null,
      tennisType: null,
      plannedId: d.plannedId && linked?.sport === sport ? d.plannedId : null,
    });

  const submit = async () => {
    if (!dateIso) return setError('Date au format JJ/MM/AAAA');
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(d.time)) return setError('Heure au format HH:MM');
    if (dateIso > ctx.today)
      return setError('L’activité ne peut pas être dans le futur : programme-la plutôt.');
    if (durationS == null)
      return setError('Durée : minutes (45), min:s (45:30) ou h:min:s (1:05:30)');
    const distance = parseDecimal(d.distance);
    const elevation = parseDecimal(d.elevation);
    const cadence = parseIntOrNull(d.cadence);
    const energy = parseIntOrNull(d.energy);
    if ([distance, elevation, cadence, energy].some((n) => Number.isNaN(n)))
      return setError('Un nombre est mal saisi.');
    const withDistance = hasDistance(d.sport);

    const activity = activityInputSchema.safeParse({
      sport: d.sport,
      title: d.title.trim() || null,
      started_at: zonedTimeToUtc(dateIso, d.time, ctx.timezone),
      timezone: ctx.timezone,
      duration_s: durationS,
      distance_m:
        withDistance && distance != null
          ? roundTo(distanceFromDisplay(distance, ctx.units), 1)
          : null,
      elevation_gain_m:
        withDistance && elevation != null
          ? roundTo(elevationFromDisplay(elevation, ctx.units), 1)
          : null,
      avg_cadence_spm: d.sport === 'running' ? cadence : null,
      rpe: d.rpe,
      fatigue_after: d.fatigue,
      energy_kcal: energy,
      energy_quality: energy != null ? (d.energyQuality ?? 'declared') : null,
      running_type: d.sport === 'running' ? d.runningType : null,
      strength_format: d.sport === 'strength_training' ? d.strengthFormat : null,
      tennis_type: d.sport === 'tennis' ? d.tennisType : null,
      notes: d.notes.trim() || null,
      planned_session_id: d.plannedId,
    });
    if (!activity.success) return setError(activity.error.issues[0]?.message ?? 'Saisie invalide');

    const sets: ExerciseSetInput[] = [];
    if (d.sport === 'strength_training') {
      for (const [i, b] of d.blocks.entries()) {
        for (const [j, s] of b.sets.entries()) {
          const nums = [
            parseIntOrNull(s.reps),
            parseDecimal(s.load),
            parseIntOrNull(s.duration),
            parseIntOrNull(s.rest),
            parseIntOrNull(s.round),
          ];
          if (nums.some((n) => Number.isNaN(n)))
            return setError(
              `${byId.get(b.exerciseId)?.name ?? 'Exercice'}, série ${j + 1} : nombre mal saisi`,
            );
          const [reps, load, dur, rest, round] = nums as (number | null)[];
          sets.push({
            exercise_id: b.exerciseId,
            position: i + 1,
            set_number: j + 1,
            reps: reps ?? null,
            load_kg: load != null ? roundTo(weightFromDisplay(load, ctx.units), 1) : null,
            duration_s: dur ?? null,
            rest_s: rest ?? null,
            tempo: s.tempo.trim() || null,
            is_warmup: s.warmup,
            round: d.strengthFormat && d.strengthFormat !== 'traditional' ? (round ?? null) : null,
          });
        }
      }
      const r = exerciseSetsInputSchema.safeParse(sets);
      if (!r.success) {
        const issue = r.error.issues[0];
        const idx = typeof issue?.path[0] === 'number' ? issue.path[0] : null;
        const s = idx != null ? sets[idx] : undefined;
        return setError(
          s
            ? `${byId.get(s.exercise_id)?.name ?? 'Exercice'}, série ${s.set_number} : ${issue?.message === 'Invalid input' ? 'valeur hors bornes' : issue?.message}`
            : (issue?.message ?? 'Séries invalides'),
        );
      }
    }

    let health: ActivityHealthInput | null = null;
    if (ctx.healthConsent) {
      const avg = parseIntOrNull(d.avgHr);
      const max = parseIntOrNull(d.maxHr);
      if (Number.isNaN(avg) || Number.isNaN(max))
        return setError('Fréquence cardiaque : nombre entier attendu');
      if (avg != null || max != null || d.area) {
        const h = activityHealthInputSchema.safeParse({
          avg_hr: avg,
          max_hr: max,
          discomfort_area: d.area,
          discomfort_level: d.area ? d.level : null,
          discomfort_note: d.area ? d.note.trim() || null : null,
        });
        if (!h.success) return setError(h.error.issues[0]?.message ?? 'Données de santé invalides');
        health = h.data;
      }
    }

    setError(null);
    try {
      const savedId = await save.mutateAsync({ activity: activity.data, sets, health });
      router.replace({ pathname: '/sport/activite/[id]', params: { id: savedId } });
    } catch {
      setError('L’enregistrement a échoué. Vérifie ta connexion et réessaie.');
    }
  };

  return (
    <>
      <SectionCard title="Sport">
        <ChipGroup
          options={SPORT_TYPES}
          labels={sportLabels}
          selected={[d.sport]}
          onToggle={setSport}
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

      <SectionCard title="Quand et combien de temps">
        <DateField
          label="Date"
          value={d.date}
          onChange={(v) => patch({ date: v })}
          shortcuts={[
            { label: 'Aujourd’hui', iso: ctx.today },
            { label: 'Hier', iso: addDays(ctx.today, -1) },
          ]}
        />
        <Row>
          <Col>
            <TextField
              label="Heure de début"
              value={d.time}
              onChangeText={(t) => patch({ time: t })}
              placeholder="HH:MM"
              keyboardType="numbers-and-punctuation"
            />
          </Col>
          <Col>
            <TextField
              label="Durée (45, 45:30 ou 1:05:30)"
              value={d.duration}
              onChangeText={(t) => patch({ duration: t })}
              keyboardType="numbers-and-punctuation"
            />
          </Col>
        </Row>
        {linked ? (
          <View className="gap-s8 rounded-control bg-sport/10 p-s12">
            <Text variant="caption">
              Liée à la séance prévue « {linked.title ?? sportLabels[linked.sport]} ».
            </Text>
            <Button
              label="Délier"
              variant="outline"
              size={36}
              onPress={() => patch({ plannedId: null })}
            />
          </View>
        ) : d.plannedId ? (
          <Text variant="caption">Liée à une séance prévue.</Text>
        ) : suggestion ? (
          <View className="gap-s8 rounded-control bg-sport/10 p-s12">
            <Text variant="caption">
              Une séance de {sportLabels[suggestion.sport].toLowerCase()} était prévue ce jour-là
              {suggestion.planned_duration_min ? ` (${suggestion.planned_duration_min} min)` : ''}.
              C’est elle ?
            </Text>
            <Button
              label="Oui, la marquer comme réalisée"
              size={36}
              onPress={() => patch({ plannedId: suggestion.id })}
            />
          </View>
        ) : null}
      </SectionCard>

      {hasDistance(d.sport) ? (
        <SectionCard title="Parcours">
          <Row>
            <Col>
              <TextField
                label={`Distance (${u.distance})`}
                value={d.distance}
                onChangeText={(t) => patch({ distance: t })}
                keyboardType="decimal-pad"
              />
            </Col>
            <Col>
              <TextField
                label={`Dénivelé positif (${u.elevation})`}
                value={d.elevation}
                onChangeText={(t) => patch({ elevation: t })}
                keyboardType="decimal-pad"
              />
            </Col>
            {d.sport === 'running' ? (
              <Col>
                <TextField
                  label="Cadence (pas/min)"
                  value={d.cadence}
                  onChangeText={(t) => patch({ cadence: t })}
                  keyboardType="number-pad"
                />
              </Col>
            ) : null}
          </Row>
          <Text variant="caption">
            L’allure et la vitesse moyennes sont calculées à l’enregistrement.
          </Text>
        </SectionCard>
      ) : null}

      {d.sport === 'strength_training' ? (
        <SectionCard
          title="Exercices et séries"
          hint={
            d.strengthFormat && d.strengthFormat !== 'traditional'
              ? 'Indique le tour de circuit de chaque série.'
              : undefined
          }
        >
          {d.blocks.map((b, i) => (
            <ExerciseBlock
              key={b.key}
              block={b}
              index={i}
              exercise={byId.get(b.exerciseId)}
              units={ctx.units}
              circuit={!!d.strengthFormat && d.strengthFormat !== 'traditional'}
              onChange={(nb) => patch({ blocks: d.blocks.map((x) => (x.key === b.key ? nb : x)) })}
              onRemove={() => patch({ blocks: d.blocks.filter((x) => x.key !== b.key) })}
            />
          ))}
          {picking ? (
            <ExercisePicker
              exercises={exercises}
              onClose={() => setPicking(false)}
              onPick={(e) => {
                patch({
                  blocks: [
                    ...d.blocks,
                    {
                      key: newKey(),
                      exerciseId: e.id,
                      sets: Array.from({ length: e.default_sets ?? 3 }, () => emptySet(e)),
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

      <SectionCard title="Ressenti" hint="L’effort perçu servira au calcul de charge (Phase 5).">
        <ScaleField
          label="Effort perçu (RPE)"
          min={1}
          max={10}
          value={d.rpe}
          labels={rpeLabels}
          onChange={(v) => patch({ rpe: v })}
        />
        <ScaleField
          label="Fatigue après la séance"
          min={1}
          max={5}
          value={d.fatigue}
          labels={fatigueLabels}
          onChange={(v) => patch({ fatigue: v })}
        />
      </SectionCard>

      <SectionCard
        title="Fréquence cardiaque et gêne"
        hint={ctx.healthConsent ? 'Données de santé, protégées et facultatives.' : undefined}
      >
        {ctx.healthConsent ? (
          <>
            <Row>
              <Col>
                <TextField
                  label="FC moyenne (bpm)"
                  value={d.avgHr}
                  onChangeText={(t) => patch({ avgHr: t })}
                  keyboardType="number-pad"
                />
              </Col>
              <Col>
                <TextField
                  label="FC max (bpm)"
                  value={d.maxHr}
                  onChangeText={(t) => patch({ maxHr: t })}
                  keyboardType="number-pad"
                />
              </Col>
            </Row>
            <Text variant="caption">Une douleur ou une gêne pendant la séance ? (facultatif)</Text>
            <ChipGroup
              options={BODY_AREAS}
              labels={bodyAreaLabels}
              selected={d.area ? [d.area] : []}
              onToggle={(a) => patch({ area: d.area === a ? null : a })}
            />
            {d.area ? (
              <>
                <ScaleField
                  label="Intensité de la gêne"
                  min={1}
                  max={10}
                  value={d.level}
                  onChange={(v) => patch({ level: v })}
                />
                <TextField
                  label="Précision (facultatif)"
                  value={d.note}
                  onChangeText={(t) => patch({ note: t })}
                  maxLength={280}
                  multiline
                />
              </>
            ) : null}
          </>
        ) : (
          <Card variant="recovery" className="gap-s8">
            <Text variant="secondary">
              La fréquence cardiaque et les douleurs sont des données de santé : Tandem ne les
              enregistre qu’avec ton accord, dans Profil, « Santé et contraintes ».
            </Text>
            <Button
              label="Voir mon accord santé"
              variant="outline"
              size={36}
              onPress={() => router.push('/profil/sante')}
            />
          </Card>
        )}
      </SectionCard>

      <SectionCard
        title="Dépense énergétique et notes"
        hint="Facultatif. Une dépense affichée par une montre est une estimation."
      >
        <TextField
          label="Dépense (kcal)"
          value={d.energy}
          onChangeText={(t) => patch({ energy: t })}
          keyboardType="number-pad"
        />
        {d.energy.trim() ? (
          <ChipGroup
            options={DATA_QUALITIES}
            labels={qualityLabels}
            selected={[d.energyQuality ?? 'declared']}
            onToggle={(q) => patch({ energyQuality: q })}
          />
        ) : null}
        <TextField
          label="Notes"
          value={d.notes}
          onChangeText={(t) => patch({ notes: t })}
          multiline
          maxLength={1000}
        />
      </SectionCard>

      {d.hadHealth && !ctx.healthConsent ? (
        <Text variant="caption">
          Les données de santé de cette activité ne sont pas affichées sans ton accord.
        </Text>
      ) : null}
      <ErrorText message={error} />
      <Button
        label={id ? 'Enregistrer les modifications' : 'Enregistrer l’activité'}
        loading={save.isPending}
        onPress={() => void submit()}
      />
    </>
  );
}
