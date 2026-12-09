import type { ExerciseRow } from '@tandem/api-client';
import {
  MUSCLE_GROUPS,
  TRAINING_UNIT_LABELS,
  type MuscleGroup,
  type UnitSystem,
} from '@tandem/domain';
import { Button, ChoiceChip, Text } from '@tandem/ui';
import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';

import { useRevealFocusedInput } from '@/components/keyboard';
import { TextField } from '@/components/TextField';

import { muscleLabels } from './labels';

export interface SetDraft {
  reps: string;
  load: string;
  duration: string;
  rest: string;
  tempo: string;
  warmup: boolean;
  round: string;
}
export interface ExerciseBlockDraft {
  key: string;
  exerciseId: string;
  sets: SetDraft[];
}

export const emptySet = (e?: ExerciseRow): SetDraft => ({
  reps: e?.measure === 'time' ? '' : e?.default_reps != null ? String(e.default_reps) : '',
  load: '',
  duration: '',
  rest: e?.default_rest_s != null ? String(e.default_rest_s) : '',
  tempo: '',
  warmup: false,
  round: '',
});

let seq = 0;
export const newKey = () => `b${Date.now().toString(36)}${(seq++).toString(36)}`;

/** Recherche d'exercice : texte libre et groupe musculaire. */
export function ExercisePicker({
  exercises,
  onPick,
  onClose,
}: {
  exercises: ExerciseRow[];
  onPick: (e: ExerciseRow) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState('');
  const [group, setGroup] = useState<MuscleGroup | null>(null);
  const norm = (s: string) => s.toLocaleLowerCase('fr-FR').normalize('NFD').replace(/[̀-ͯ]/g, '');
  const results = exercises
    .filter((e) => (group ? e.muscle_group === group || e.secondary_muscles.includes(group) : true))
    .filter((e) => norm(e.name).includes(norm(q)))
    .slice(0, 12);
  return (
    <View className="gap-s8 rounded-control border border-line p-s12">
      <TextField label="Rechercher un exercice" value={q} onChangeText={setQ} autoFocus />
      <View className="flex-row flex-wrap gap-s8">
        {MUSCLE_GROUPS.map((g) => (
          <ChoiceChip
            key={g}
            label={muscleLabels[g]}
            selected={group === g}
            onPress={() => setGroup(group === g ? null : g)}
          />
        ))}
      </View>
      {results.map((e) => (
        <Pressable
          key={e.id}
          accessibilityRole="button"
          accessibilityLabel={`Ajouter ${e.name}`}
          onPress={() => onPick(e)}
          className="min-h-touch justify-center rounded-control bg-surface-2 px-s12 py-s8 active:opacity-80"
        >
          <Text variant="body">{e.name}</Text>
          <Text variant="caption">
            {muscleLabels[e.muscle_group as MuscleGroup]}
            {e.user_id ? ' · perso' : ''}
          </Text>
        </Pressable>
      ))}
      {results.length === 0 ? <Text variant="caption">Aucun exercice trouvé.</Text> : null}
      <Button label="Fermer" variant="outline" size={36} onPress={onClose} />
    </View>
  );
}

function Cell({
  label,
  value,
  onChange,
  width = 'w-[64px]',
  keyboard = 'decimal-pad',
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  width?: string;
  keyboard?: 'decimal-pad' | 'number-pad' | 'default';
}) {
  const reveal = useRevealFocusedInput();
  return (
    <View className="gap-s4">
      <Text variant="label">{label}</Text>
      <TextInput
        accessibilityLabel={label}
        onFocus={reveal}
        value={value}
        onChangeText={onChange}
        keyboardType={keyboard}
        className={`min-h-touch rounded-control border border-line bg-surface px-s8 font-sans text-body text-ink ${width}`}
      />
    </View>
  );
}

/** Séries d'un exercice : répétitions ou durée, charge, repos, tempo, échauffement, tour. */
export function ExerciseBlock({
  block,
  exercise,
  index,
  units,
  circuit,
  onChange,
  onRemove,
}: {
  block: ExerciseBlockDraft;
  exercise: ExerciseRow | undefined;
  index: number;
  units: UnitSystem;
  circuit: boolean;
  onChange: (b: ExerciseBlockDraft) => void;
  onRemove: () => void;
}) {
  const timed = exercise?.measure === 'time';
  const patchSet = (i: number, p: Partial<SetDraft>) =>
    onChange({ ...block, sets: block.sets.map((s, j) => (j === i ? { ...s, ...p } : s)) });
  const loadUnit = TRAINING_UNIT_LABELS[units].load;
  return (
    <View className="gap-s8 rounded-control bg-surface-2 p-s12">
      <View className="flex-row items-center justify-between gap-s8">
        <Text variant="heading" className="flex-1">
          {index + 1}. {exercise?.name ?? 'Exercice'}
        </Text>
        <Button label="Retirer" variant="outline" size={36} onPress={onRemove} />
      </View>
      {block.sets.map((s, i) => (
        <View key={i} className="gap-s4">
          <Text variant="caption">
            Série {i + 1}
            {s.warmup ? ' · échauffement' : ''}
          </Text>
          <View className="flex-row flex-wrap items-end gap-s8">
            {timed ? (
              <Cell
                label="Durée (s)"
                value={s.duration}
                keyboard="number-pad"
                onChange={(v) => patchSet(i, { duration: v })}
              />
            ) : (
              <Cell
                label="Rép."
                value={s.reps}
                keyboard="number-pad"
                onChange={(v) => patchSet(i, { reps: v })}
              />
            )}
            <Cell
              label={`Charge (${loadUnit})`}
              value={s.load}
              width="w-[84px]"
              onChange={(v) => patchSet(i, { load: v })}
            />
            <Cell
              label="Repos (s)"
              value={s.rest}
              keyboard="number-pad"
              onChange={(v) => patchSet(i, { rest: v })}
            />
            <Cell
              label="Tempo"
              value={s.tempo}
              keyboard="default"
              onChange={(v) => patchSet(i, { tempo: v.toUpperCase() })}
            />
            {circuit ? (
              <Cell
                label="Tour"
                value={s.round}
                keyboard="number-pad"
                onChange={(v) => patchSet(i, { round: v })}
              />
            ) : null}
            <ChoiceChip
              label="Échauff."
              selected={s.warmup}
              onPress={() => patchSet(i, { warmup: !s.warmup })}
            />
            {block.sets.length > 1 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Supprimer la série ${i + 1}`}
                onPress={() => onChange({ ...block, sets: block.sets.filter((_, j) => j !== i) })}
                className="min-h-touch min-w-touch items-center justify-center active:opacity-70"
              >
                <Text variant="heading" className="text-ink-2">
                  ×
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      ))}
      <Button
        label="Ajouter une série"
        variant="secondary"
        size={36}
        onPress={() => {
          const last = block.sets.at(-1);
          onChange({
            ...block,
            sets: [...block.sets, last ? { ...last, warmup: false } : emptySet(exercise)],
          });
        }}
      />
      {timed ? null : (
        <Text variant="caption">
          Tempo : 4 chiffres (descente, pause, montée, pause), X = explosif.
        </Text>
      )}
    </View>
  );
}
