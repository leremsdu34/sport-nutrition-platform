import type { ExerciseRow } from '@tandem/api-client';
import {
  EXERCISE_EQUIPMENT,
  MUSCLE_GROUPS,
  SPORT_LEVELS,
  type ExerciseEquipment,
  type MuscleGroup,
  type SportLevel,
} from '@tandem/domain';
import { Button } from '@tandem/ui';
import { exerciseInputSchema } from '@tandem/validation';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';

import { TextField } from '@/components/TextField';
import { ChipGroup } from '@/features/profile/components';
import { toggleIn } from '@/features/profile/labels';
import {
  Col,
  ErrorText,
  QueryState,
  Row,
  SectionCard,
  SportScreen,
} from '@/features/sport/components';
import { parseIntOrNull } from '@/features/sport/format';
import { useExercises, useSportMutation } from '@/features/sport/hooks';
import { exerciseEquipmentLabels, levelLabels, muscleLabels } from '@/features/sport/labels';

const measureLabels = { reps: 'Répétitions', time: 'Durée' } as const;

/** Création ou modification d'un exercice personnel. */
export default function ExerciseFormScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const exercises = useExercises();
  return (
    <SportScreen title={id ? 'Modifier l’exercice' : 'Nouvel exercice'}>
      {id ? (
        <QueryState query={exercises} label="l’exercice">
          {(list) => <ExerciseForm initial={list.find((e) => e.id === id && e.user_id != null)} />}
        </QueryState>
      ) : (
        <ExerciseForm />
      )}
    </SportScreen>
  );
}

function ExerciseForm({ initial }: { initial?: ExerciseRow | undefined }) {
  const router = useRouter();
  const [name, setName] = useState(initial?.name ?? '');
  const [group, setGroup] = useState<MuscleGroup>((initial?.muscle_group as MuscleGroup) ?? 'core');
  const [secondary, setSecondary] = useState<MuscleGroup[]>(
    (initial?.secondary_muscles as MuscleGroup[]) ?? [],
  );
  const [equipment, setEquipment] = useState<ExerciseEquipment[]>(
    (initial?.required_equipment as ExerciseEquipment[]) ?? [],
  );
  const [level, setLevel] = useState<SportLevel>(initial?.level ?? 'beginner');
  const [measure, setMeasure] = useState<'reps' | 'time'>(initial?.measure ?? 'reps');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [instructions, setInstructions] = useState(initial?.instructions ?? '');
  const [sets, setSets] = useState(initial?.default_sets?.toString() ?? '');
  const [reps, setReps] = useState(initial?.default_reps?.toString() ?? '');
  const [rest, setRest] = useState(initial?.default_rest_s?.toString() ?? '');
  const [error, setError] = useState<string | null>(null);
  const save = useSportMutation((s, v: Parameters<typeof s.saveExercise>[0]) =>
    s.saveExercise(v, initial?.id),
  );

  const submit = async () => {
    const nums = [parseIntOrNull(sets), parseIntOrNull(reps), parseIntOrNull(rest)];
    if (nums.some((n) => Number.isNaN(n))) return setError('Nombre entier attendu');
    const parsed = exerciseInputSchema.safeParse({
      name,
      muscle_group: group,
      secondary_muscles: secondary.filter((m) => m !== group),
      required_equipment: equipment,
      level,
      measure,
      description: description.trim() || null,
      instructions: instructions.trim() || null,
      default_sets: nums[0],
      default_reps: measure === 'reps' ? nums[1] : null,
      default_rest_s: nums[2],
    });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Saisie invalide');
    setError(null);
    try {
      await save.mutateAsync(parsed.data);
      router.back();
    } catch {
      setError('L’enregistrement a échoué. Réessaie.');
    }
  };

  return (
    <>
      <SectionCard title="Exercice">
        <TextField label="Nom" value={name} onChangeText={setName} maxLength={80} />
        <ChipGroup
          options={['reps', 'time'] as const}
          labels={measureLabels}
          selected={[measure]}
          onToggle={setMeasure}
        />
      </SectionCard>
      <SectionCard title="Groupe musculaire principal">
        <ChipGroup
          options={MUSCLE_GROUPS}
          labels={muscleLabels}
          selected={[group]}
          onToggle={setGroup}
        />
      </SectionCard>
      <SectionCard title="Muscles secondaires" hint="Facultatif">
        <ChipGroup
          options={MUSCLE_GROUPS}
          labels={muscleLabels}
          selected={secondary}
          onToggle={(m) => setSecondary((l) => toggleIn(l, m))}
        />
      </SectionCard>
      <SectionCard title="Matériel et niveau">
        <ChipGroup
          options={EXERCISE_EQUIPMENT}
          labels={exerciseEquipmentLabels}
          selected={equipment}
          onToggle={(m) => setEquipment((l) => toggleIn(l, m))}
        />
        <ChipGroup
          options={SPORT_LEVELS}
          labels={levelLabels}
          selected={[level]}
          onToggle={setLevel}
        />
      </SectionCard>
      <SectionCard title="Description et consignes">
        <TextField
          label="Description courte"
          value={description}
          onChangeText={setDescription}
          maxLength={500}
          multiline
        />
        <TextField
          label="Consignes d’exécution"
          value={instructions}
          onChangeText={setInstructions}
          maxLength={1500}
          multiline
        />
      </SectionCard>
      <SectionCard
        title="Repères par défaut"
        hint="Préremplis quand tu ajoutes l’exercice à une séance."
      >
        <Row>
          <Col>
            <TextField
              label="Séries"
              value={sets}
              onChangeText={setSets}
              keyboardType="number-pad"
            />
          </Col>
          {measure === 'reps' ? (
            <Col>
              <TextField
                label="Répétitions"
                value={reps}
                onChangeText={setReps}
                keyboardType="number-pad"
              />
            </Col>
          ) : null}
          <Col>
            <TextField
              label="Repos (s)"
              value={rest}
              onChangeText={setRest}
              keyboardType="number-pad"
            />
          </Col>
        </Row>
      </SectionCard>
      <ErrorText message={error} />
      <Button label="Enregistrer" loading={save.isPending} onPress={() => void submit()} />
    </>
  );
}
