import type { CheckinRow, RecoveryMetricRow } from '@tandem/api-client';
import { BODY_AREAS, addDays, type BodyArea } from '@tandem/domain';
import { checkinInputSchema, recoveryMetricsInputSchema } from '@tandem/validation';
import { Button, Card, Text } from '@tandem/ui';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { TextField } from '@/components/TextField';
import { ChipGroup } from '@/features/profile/components';
import { useCheckins, useRecoveryMetrics, useRecoveryMutation } from '@/features/recovery/hooks';
import {
  fatigueScale,
  parseSleep,
  sleepQualityScale,
  sleepText,
  sorenessScale,
  stressScale,
} from '@/features/recovery/labels';
import {
  Col,
  ErrorText,
  QueryState,
  Row,
  ScaleField,
  SectionCard,
  SportScreen,
} from '@/features/sport/components';
import { fr, parseDecimal, parseIntOrNull } from '@/features/sport/format';
import { useSportContext } from '@/features/sport/hooks';
import { bodyAreaLabels, longDate } from '@/features/sport/labels';

/** Check-in quotidien (cahier § 6) : 20 secondes, tout est facultatif sauf une valeur. */
export default function CheckinScreen() {
  const ctx = useSportContext();
  const params = useLocalSearchParams<{ date?: string }>();
  const date =
    params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date) && params.date <= ctx.today
      ? params.date
      : ctx.today;
  const checkins = useCheckins(date, date);
  const metrics = useRecoveryMetrics(date, date, ctx.healthConsent);
  const metricsQuery = ctx.healthConsent
    ? metrics
    : { isPending: false, isError: false, data: [] as RecoveryMetricRow[], refetch: () => null };

  if (!ctx.ready) return <SportScreen title="Check-in">{null}</SportScreen>;
  return (
    <SportScreen title="Check-in" intro={`Comment te sens-tu ? ${longDate(date)}.`}>
      <QueryState query={checkins} label="ton check-in">
        {(c) => (
          <QueryState query={metricsQuery} label="tes mesures">
            {(m) => (
              <CheckinForm
                key={date}
                date={date}
                existing={c[0] ?? null}
                manual={m.find((x) => x.source_type === 'manual') ?? null}
                imported={m.filter((x) => x.source_type !== 'manual')}
              />
            )}
          </QueryState>
        )}
      </QueryState>
    </SportScreen>
  );
}

interface Draft {
  sleep: string;
  sleepQuality: number | null;
  fatigue: number | null;
  stress: number | null;
  soreness: number | null;
  note: string;
  restingHr: string;
  hrv: string;
  painArea: BodyArea | null;
  painLevel: number | null;
}

function CheckinForm({
  date,
  existing,
  manual,
  imported,
}: {
  date: string;
  existing: CheckinRow | null;
  manual: RecoveryMetricRow | null;
  imported: RecoveryMetricRow[];
}) {
  const ctx = useSportContext();
  const router = useRouter();
  const [d, setD] = useState<Draft>({
    sleep:
      existing?.sleep_duration_min != null
        ? sleepText(existing.sleep_duration_min).replace(' h ', 'h')
        : '',
    sleepQuality: existing?.sleep_quality ?? null,
    fatigue: existing?.fatigue ?? null,
    stress: existing?.stress ?? null,
    soreness: existing?.soreness ?? null,
    note: existing?.note ?? '',
    restingHr: manual?.resting_hr != null ? String(manual.resting_hr) : '',
    hrv: manual?.hrv_rmssd_ms != null ? fr(manual.hrv_rmssd_ms, 1) : '',
    painArea: (manual?.pain_area as BodyArea | null) ?? null,
    painLevel: manual?.pain_level ?? null,
  });
  const patch = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));
  const [error, setError] = useState<string | null>(null);
  const save = useRecoveryMutation(
    (
      s,
      i: {
        checkin: Parameters<typeof s.saveCheckin>[2];
        health: Parameters<typeof s.saveCheckin>[3];
      },
    ) => s.saveCheckin(date, ctx.today, i.checkin, i.health),
  );

  const submit = () => {
    setError(null);
    const sleep = d.sleep.trim() ? parseSleep(d.sleep) : null;
    if (d.sleep.trim() && sleep == null) return setError('Sommeil : 7h30, 7:30 ou 7,5 (heures)');
    const checkin = checkinInputSchema.safeParse({
      sleep_duration_min: sleep,
      sleep_quality: d.sleepQuality,
      fatigue: d.fatigue,
      stress: d.stress,
      soreness: d.soreness,
      note: d.note.trim() || null,
    });
    if (!checkin.success) return setError(checkin.error.issues[0]?.message ?? 'Saisie invalide');

    let health = null;
    if (ctx.healthConsent) {
      const rhr = parseIntOrNull(d.restingHr);
      const hrv = parseDecimal(d.hrv);
      if (Number.isNaN(rhr) || Number.isNaN(hrv)) return setError('Un nombre est mal saisi.');
      if (rhr != null || hrv != null || d.painArea) {
        const h = recoveryMetricsInputSchema.safeParse({
          resting_hr: rhr,
          hrv_rmssd_ms: hrv != null ? Math.round(hrv * 10) / 10 : null,
          pain_area: d.painArea,
          pain_level: d.painArea ? d.painLevel : null,
        });
        if (!h.success) return setError(h.error.issues[0]?.message ?? 'Mesure invalide');
        health = h.data;
      }
    }
    save.mutate(
      { checkin: checkin.data, health },
      {
        onSuccess: () => router.back(),
        onError: () => setError('Enregistrement impossible, réessaie.'),
      },
    );
  };

  const remove = () =>
    save.mutate({ checkin: null, health: null }, { onSuccess: () => router.back() });

  return (
    <>
      <View className="flex-row flex-wrap gap-s8">
        {[0, 1, 2].map((k) => {
          const iso = addDays(ctx.today, -k);
          return (
            <Button
              key={iso}
              size={36}
              variant={iso === date ? 'secondary' : 'outline'}
              label={k === 0 ? 'Aujourd’hui' : k === 1 ? 'Hier' : 'Avant-hier'}
              onPress={() => router.setParams({ date: iso })}
            />
          );
        })}
      </View>

      <SectionCard title="Sommeil" hint="Ta nuit dernière.">
        <TextField
          label="Durée (ex. 7h30)"
          value={d.sleep}
          onChangeText={(t) => patch({ sleep: t })}
          keyboardType="numbers-and-punctuation"
          placeholder="7h30"
        />
        <ScaleField
          label="Qualité"
          min={1}
          max={5}
          value={d.sleepQuality}
          onChange={(v) => patch({ sleepQuality: v })}
          labels={sleepQualityScale}
        />
      </SectionCard>

      <SectionCard title="Ressenti" hint="1 = rien du tout, 5 = au maximum.">
        <ScaleField
          label="Fatigue"
          min={1}
          max={5}
          value={d.fatigue}
          onChange={(v) => patch({ fatigue: v })}
          labels={fatigueScale}
        />
        <ScaleField
          label="Stress"
          min={1}
          max={5}
          value={d.stress}
          onChange={(v) => patch({ stress: v })}
          labels={stressScale}
        />
        <ScaleField
          label="Courbatures"
          min={1}
          max={5}
          value={d.soreness}
          onChange={(v) => patch({ soreness: v })}
          labels={sorenessScale}
        />
        <TextField
          label="Note (facultatif)"
          value={d.note}
          onChangeText={(t) => patch({ note: t })}
          maxLength={280}
        />
      </SectionCard>

      <SectionCard
        title="Mesures et douleur"
        hint={ctx.healthConsent ? 'Données de santé, protégées et facultatives.' : undefined}
      >
        {ctx.healthConsent ? (
          <>
            <Row>
              <Col>
                <TextField
                  label="FC de repos (bpm)"
                  value={d.restingHr}
                  onChangeText={(t) => patch({ restingHr: t })}
                  keyboardType="number-pad"
                />
              </Col>
              <Col>
                <TextField
                  label="VFC, rMSSD (ms)"
                  value={d.hrv}
                  onChangeText={(t) => patch({ hrv: t })}
                  keyboardType="decimal-pad"
                />
              </Col>
            </Row>
            <Text variant="caption">
              Mesure du matin au réveil, avec ta montre ou une application. Saisie à la main, elle
              est enregistrée comme déclarée.
            </Text>
            {imported.length ? (
              <Text variant="caption">
                Mesure importée d’un appareil ce jour-là : elle est prioritaire sur ta saisie.
              </Text>
            ) : null}
            <Text variant="caption">Une douleur aujourd’hui ? (facultatif)</Text>
            <ChipGroup
              options={BODY_AREAS}
              labels={bodyAreaLabels}
              selected={d.painArea ? [d.painArea] : []}
              onToggle={(a) => patch({ painArea: d.painArea === a ? null : a })}
            />
            {d.painArea ? (
              <ScaleField
                label="Intensité de la douleur (1 à 10)"
                min={1}
                max={10}
                value={d.painLevel}
                onChange={(v) => patch({ painLevel: v })}
              />
            ) : null}
          </>
        ) : (
          <Card variant="recovery" className="gap-s8">
            <Text variant="secondary">
              FC de repos, VFC et douleurs sont des données de santé : Tandem ne les enregistre
              qu’avec ton accord, dans Profil, « Santé et contraintes ».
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

      <ErrorText message={error} />
      <Button label="Enregistrer mon check-in" loading={save.isPending} onPress={submit} />
      {existing || manual ? (
        <Button label="Effacer ce check-in" variant="outline" onPress={remove} />
      ) : null}
    </>
  );
}
