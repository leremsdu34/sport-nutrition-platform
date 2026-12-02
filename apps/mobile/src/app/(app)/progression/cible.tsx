import type { BodyGoalRow } from '@tandem/api-client';
import { addDays, weightFromDisplay, weightToDisplay } from '@tandem/domain';
import { roundTo } from '@tandem/shared';
import { bodyGoalInputSchema } from '@tandem/validation';
import { Button, Text } from '@tandem/ui';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { TextField } from '@/components/TextField';
import { useBodyAnalysis, useBodyMutation, type BodyAnalysis } from '@/features/body/hooks';
import {
  cmFromDisplay,
  cmToDisplay,
  lengthText,
  lengthUnit,
  weightText,
  weightUnit,
} from '@/features/body/labels';
import {
  Col,
  ErrorText,
  QueryState,
  Row,
  SectionCard,
  SportScreen,
} from '@/features/sport/components';
import { fr, parseDecimal, parseFrDate, toInput } from '@/features/sport/format';
import { useSportContext } from '@/features/sport/hooks';
import { isoToFr } from '@/features/sport/labels';

/** Cibles de composition corporelle : le moteur mesure l'écart, il ne fixe rien à ta place. */
export default function BodyGoalScreen() {
  const ctx = useSportContext();
  const router = useRouter();
  const analysis = useBodyAnalysis(91);
  if (!ctx.ready) return <SportScreen title="Ma cible">{null}</SportScreen>;
  if (!ctx.healthConsent)
    return (
      <SportScreen title="Ma cible">
        <SectionCard
          title="Ton accord est nécessaire"
          hint="Tes cibles de poids et de composition sont des données de santé."
        >
          <Button
            label="Gérer mon accord santé"
            variant="secondary"
            onPress={() => router.push('/profil/sante')}
          />
        </SectionCard>
      </SportScreen>
    );
  return (
    <SportScreen
      title="Ma cible"
      intro="Fixe ce qui compte pour toi : un poids, un taux de masse grasse, un tour de taille. Tout est facultatif sauf une cible."
    >
      <QueryState query={analysis} label="ta cible">
        {(a) => <GoalForm key={a.goal?.updated_at ?? 'new'} a={a} goal={a.goal} />}
      </QueryState>
    </SportScreen>
  );
}

function GoalForm({ a, goal }: { a: BodyAnalysis; goal: BodyGoalRow | null }) {
  const ctx = useSportContext();
  const router = useRouter();
  const u = ctx.units;
  const [weight, setWeight] = useState(
    goal?.target_weight_kg != null ? toInput(weightToDisplay(goal.target_weight_kg, u), 1) : '',
  );
  const [fat, setFat] = useState(toInput(goal?.target_body_fat_pct ?? null, 1));
  const [waist, setWaist] = useState(
    goal?.target_waist_cm != null ? toInput(cmToDisplay(goal.target_waist_cm, u), 1) : '',
  );
  const [date, setDate] = useState(goal?.target_date ? isoToFr(goal.target_date) : '');
  const [error, setError] = useState<string | null>(null);
  const save = useBodyMutation((s, input: Parameters<typeof s.saveGoal>[0]) =>
    s.saveGoal(input, goal !== null),
  );
  const remove = useBodyMutation((s, _: null) => s.deleteGoal());
  const latest = a.summary.value.latest;
  const comp = a.summary.value.composition.latest;
  const w = a.summary.value.fields.waist_cm;

  const submit = async () => {
    setError(null);
    const [pw, pf, pc] = [parseDecimal(weight), parseDecimal(fat), parseDecimal(waist)];
    if ([pw, pf, pc].some((v) => v != null && Number.isNaN(v)))
      return setError('Nombre attendu, par exemple 72,5');
    let iso: string | null = null;
    if (date.trim()) {
      iso = parseFrDate(date);
      if (!iso || iso <= ctx.today || iso > addDays(ctx.today, 3 * 365))
        return setError('Échéance au format JJ/MM/AAAA, dans les trois ans à venir');
    }
    const input = {
      target_weight_kg: pw == null ? null : roundTo(weightFromDisplay(pw, u), 2),
      target_body_fat_pct: pf,
      target_waist_cm: pc == null ? null : roundTo(cmFromDisplay(pc, u), 1),
      target_date: iso,
    };
    const check = bodyGoalInputSchema.safeParse(input);
    if (!check.success) {
      const issue = check.error.issues[0];
      return setError(
        issue?.code === 'custom' ? issue.message : 'Cible hors des bornes plausibles',
      );
    }
    try {
      await save.mutateAsync(check.data);
      router.back();
    } catch {
      setError('L’enregistrement a échoué. Réessaie dans un instant.');
    }
  };

  return (
    <>
      <SectionCard
        title="Où tu en es"
        hint="Le poids de référence est ta tendance, pas ta dernière pesée."
      >
        <View className="gap-s4">
          <Text variant="secondary">
            Poids (tendance) : {latest ? weightText(latest.trendKg, u) : 'pas encore de pesée'}
          </Text>
          <Text variant="secondary">
            Masse grasse : {comp ? `${fr(comp.bodyFatPct, 1)} %` : 'non mesurée'}
          </Text>
          <Text variant="secondary">
            Tour de taille : {w ? lengthText(w.latest, u) : 'non mesuré'}
          </Text>
        </View>
      </SectionCard>
      <SectionCard
        title="Cibles"
        hint="Repère : perdre 0,25 à 1 % de son poids par semaine préserve la masse musculaire."
      >
        <Row>
          <Col>
            <TextField
              label={`Poids (${weightUnit(u)})`}
              keyboardType="decimal-pad"
              value={weight}
              onChangeText={setWeight}
            />
          </Col>
          <Col>
            <TextField
              label="Masse grasse (%)"
              keyboardType="decimal-pad"
              value={fat}
              onChangeText={setFat}
            />
          </Col>
          <Col>
            <TextField
              label={`Tour de taille (${lengthUnit(u)})`}
              keyboardType="decimal-pad"
              value={waist}
              onChangeText={setWaist}
            />
          </Col>
        </Row>
        <TextField
          label="Échéance (facultative)"
          value={date}
          onChangeText={setDate}
          placeholder="JJ/MM/AAAA"
          keyboardType="numbers-and-punctuation"
        />
      </SectionCard>
      <ErrorText message={error} />
      <Button label="Enregistrer" loading={save.isPending} onPress={() => void submit()} />
      {goal ? (
        <Button
          label="Supprimer ma cible"
          variant="outline"
          loading={remove.isPending}
          onPress={() => remove.mutate(null, { onSuccess: () => router.back() })}
        />
      ) : null}
    </>
  );
}
