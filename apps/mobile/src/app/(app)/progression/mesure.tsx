import { BODY_FAT_METHODS, type BodyFatMethod } from '@tandem/body-composition-engine';
import { addDays, weightFromDisplay, zonedTimeToUtc } from '@tandem/domain';
import { roundTo } from '@tandem/shared';
import { bodyMeasurementInputSchema } from '@tandem/validation';
import { Button, Text } from '@tandem/ui';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { TextField } from '@/components/TextField';
import { useBodyMutation } from '@/features/body/hooks';
import { bodyFatMethodLabels, cmFromDisplay, lengthUnit, weightUnit } from '@/features/body/labels';
import { ChipGroup } from '@/features/profile/components';
import {
  Col,
  DateField,
  ErrorText,
  Row,
  SectionCard,
  SportScreen,
} from '@/features/sport/components';
import { parseDecimal, parseFrDate } from '@/features/sport/format';
import { useSportContext } from '@/features/sport/hooks';
import { isoToFr } from '@/features/sport/labels';

const LENGTHS = [
  ['waist_cm', 'Tour de taille', 'au nombril'],
  ['hip_cm', 'Tour de hanches', 'au plus large'],
  ['chest_cm', 'Tour de poitrine', 'sous les aisselles'],
  ['arm_cm', 'Tour de bras', 'biceps détendu'],
  ['thigh_cm', 'Tour de cuisse', 'au plus large'],
] as const;
type LengthKey = (typeof LENGTHS)[number][0];

/** Nouvelle mesure : poids, composition et mensurations, toutes facultatives sauf une. */
export default function MeasurementScreen() {
  const ctx = useSportContext();
  const router = useRouter();
  const u = ctx.units;
  const [date, setDate] = useState(isoToFr(ctx.today));
  const [weight, setWeight] = useState('');
  const [fat, setFat] = useState('');
  const [method, setMethod] = useState<BodyFatMethod | null>(null);
  const [muscle, setMuscle] = useState('');
  const [lengths, setLengths] = useState<Record<LengthKey, string>>({
    waist_cm: '',
    hip_cm: '',
    chest_cm: '',
    arm_cm: '',
    thigh_cm: '',
  });
  const [error, setError] = useState<string | null>(null);
  const [dateError, setDateError] = useState<string | null>(null);
  const save = useBodyMutation((s, input: Parameters<typeof s.addMeasurement>[0]) =>
    s.addMeasurement(input),
  );

  if (!ctx.ready) return <SportScreen title="Nouvelle mesure">{null}</SportScreen>;
  if (!ctx.healthConsent)
    return (
      <SportScreen title="Nouvelle mesure">
        <SectionCard
          title="Ton accord est nécessaire"
          hint="Ces mesures sont des données de santé : Tandem ne les enregistre qu’avec ton accord explicite."
        >
          <Button
            label="Gérer mon accord santé"
            variant="secondary"
            onPress={() => router.push('/profil/sante')}
          />
        </SectionCard>
      </SportScreen>
    );

  const submit = async () => {
    setError(null);
    const iso = parseFrDate(date);
    if (!iso || iso > ctx.today || iso < addDays(ctx.today, -365))
      return setDateError('Date au format JJ/MM/AAAA, dans l’année écoulée');
    setDateError(null);
    const values = { weight, fat, muscle, ...lengths };
    const parsed = Object.fromEntries(
      Object.entries(values).map(([k, v]) => [k, parseDecimal(v)]),
    ) as Record<keyof typeof values, number | null>;
    if (Object.values(parsed).some((v) => v != null && Number.isNaN(v)))
      return setError('Nombre attendu, par exemple 72,5');
    const kg = (v: number | null) => (v == null ? null : roundTo(weightFromDisplay(v, u), 2));
    const cm = (v: number | null) => (v == null ? null : roundTo(cmFromDisplay(v, u), 1));
    // Aujourd'hui : l'heure actuelle ; un autre jour : 8 h, heure locale.
    const now = new Date();
    const measured_at =
      iso === ctx.today ? now.toISOString() : zonedTimeToUtc(iso, '08:00', ctx.timezone);
    const input = {
      measured_at,
      weight_kg: kg(parsed.weight),
      body_fat_pct: parsed.fat,
      body_fat_method: parsed.fat != null ? (method ?? 'other') : null,
      muscle_mass_kg: kg(parsed.muscle),
      waist_cm: cm(parsed.waist_cm),
      hip_cm: cm(parsed.hip_cm),
      chest_cm: cm(parsed.chest_cm),
      arm_cm: cm(parsed.arm_cm),
      thigh_cm: cm(parsed.thigh_cm),
    };
    const check = bodyMeasurementInputSchema.safeParse(input);
    if (!check.success) {
      const issue = check.error.issues[0];
      const field = String(issue?.path[0] ?? '');
      return setError(
        issue?.code === 'custom'
          ? issue.message
          : `${fieldName[field] ?? 'Valeur'} hors des bornes plausibles`,
      );
    }
    try {
      await save.mutateAsync(check.data);
      router.back();
    } catch {
      setError('L’enregistrement a échoué. Réessaie dans un instant.');
    }
  };

  const set = (k: LengthKey) => (v: string) => setLengths((l) => ({ ...l, [k]: v }));

  return (
    <SportScreen
      title="Nouvelle mesure"
      intro="Tout est facultatif sauf une valeur. Idéalement le matin, à jeun, après être passé aux toilettes."
    >
      <SectionCard title="Quand">
        <DateField
          label="Date"
          value={date}
          onChange={setDate}
          shortcuts={[
            { label: 'Aujourd’hui', iso: ctx.today },
            { label: 'Hier', iso: addDays(ctx.today, -1) },
          ]}
          error={dateError ?? undefined}
        />
      </SectionCard>

      <SectionCard title="Poids et composition">
        <Row>
          <Col>
            <TextField
              label={`Poids (${weightUnit(u)})`}
              keyboardType="decimal-pad"
              value={weight}
              onChangeText={setWeight}
              placeholder="72,5"
            />
          </Col>
          <Col>
            <TextField
              label="Masse grasse (%)"
              keyboardType="decimal-pad"
              value={fat}
              onChangeText={setFat}
              placeholder="18,5"
            />
          </Col>
          <Col>
            <TextField
              label={`Masse musculaire (${weightUnit(u)})`}
              keyboardType="decimal-pad"
              value={muscle}
              onChangeText={setMuscle}
            />
          </Col>
        </Row>
        <View className="gap-s8">
          <Text variant="caption">Masse grasse mesurée avec</Text>
          <ChipGroup<BodyFatMethod>
            options={BODY_FAT_METHODS}
            labels={bodyFatMethodLabels}
            selected={method ? [method] : []}
            onToggle={(m) => setMethod(method === m ? null : m)}
          />
          <Text variant="caption">
            Garde la même méthode d’une fois sur l’autre : deux méthodes ne se comparent pas.
          </Text>
        </View>
      </SectionCard>

      <SectionCard
        title="Mensurations"
        hint="Au mètre ruban, sans serrer. Le tour de taille est souvent plus parlant que le poids."
      >
        <View className="gap-s12 md:flex-row md:flex-wrap">
          {LENGTHS.map(([k, label, hint]) => (
            <View key={k} className="md:min-w-[200px] md:flex-1">
              <TextField
                label={`${label} (${lengthUnit(u)}), ${hint}`}
                keyboardType="decimal-pad"
                value={lengths[k]}
                onChangeText={set(k)}
              />
            </View>
          ))}
        </View>
      </SectionCard>

      <ErrorText message={error} />
      <Button label="Enregistrer" loading={save.isPending} onPress={() => void submit()} />
    </SportScreen>
  );
}

const fieldName: Record<string, string> = {
  weight_kg: 'Poids',
  body_fat_pct: 'Masse grasse',
  muscle_mass_kg: 'Masse musculaire',
  waist_cm: 'Tour de taille',
  hip_cm: 'Tour de hanches',
  chest_cm: 'Tour de poitrine',
  arm_cm: 'Tour de bras',
  thigh_cm: 'Tour de cuisse',
};
