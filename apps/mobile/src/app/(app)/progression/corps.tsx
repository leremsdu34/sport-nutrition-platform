import type { BodyMeasurementRow } from '@tandem/api-client';
import {
  CIRCUMFERENCES,
  COMPOSITION_ALGORITHM,
  GOAL_PROGRESS_ALGORITHM,
  WEIGHT_TREND_ALGORITHM,
  type BodyFatMethod,
  type BodySummary,
} from '@tandem/body-composition-engine';
import { addDays, utcToZoned, type UnitSystem } from '@tandem/domain';
import { Button, ChoiceChip, EmptyState, ProvenanceBadge, Text } from '@tandem/ui';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { WeightChart } from '@/features/body/components';
import { useBodyAnalysis, useBodyMutation, type BodyAnalysis } from '@/features/body/hooks';
import {
  bodyFatMethodLabels,
  fieldLabels,
  fieldText,
  goalLabels,
  lengthText,
  rateStatusLabels,
  signed,
  weightText,
} from '@/features/body/labels';
import { QueryState, SectionCard, SportScreen, Stat } from '@/features/sport/components';
import { fr } from '@/features/sport/format';
import { useSportContext } from '@/features/sport/hooks';
import { longDate, shortDate } from '@/features/sport/labels';

const PERIODS = [
  { days: 28, label: '4 semaines' },
  { days: 91, label: '3 mois' },
  { days: 182, label: '6 mois' },
  { days: 365, label: '12 mois' },
] as const;

const src = (a: { id: string; version: string }) => `${a.id} v${a.version}`;

/** Poids et composition corporelle : la tendance compte, pas le chiffre du matin. */
export default function BodyScreen() {
  const ctx = useSportContext();
  const router = useRouter();
  const [period, setPeriod] = useState<number>(91);
  const analysis = useBodyAnalysis(period);

  if (!ctx.ready) return <SportScreen title="Poids et composition">{null}</SportScreen>;
  if (!ctx.healthConsent)
    return (
      <SportScreen title="Poids et composition">
        <SectionCard
          title="Ton accord est nécessaire"
          hint="Poids, masse grasse et mensurations sont des données de santé : Tandem ne les enregistre qu’avec ton accord explicite, et les efface si tu le retires."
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
      title="Poids et composition"
      intro="Ton poids varie d’un jour à l’autre avec l’eau, le sel et les glucides : c’est la tendance qui compte, pas le chiffre du matin."
    >
      <View className="flex-row flex-wrap gap-s8">
        <Button label="Ajouter une mesure" onPress={() => router.push('/progression/mesure')} />
        <Button
          label="Ma cible"
          variant="secondary"
          onPress={() => router.push('/progression/cible')}
        />
      </View>
      <View className="flex-row flex-wrap gap-s8">
        {PERIODS.map((p) => (
          <ChoiceChip
            key={p.days}
            label={p.label}
            selected={period === p.days}
            onPress={() => setPeriod(p.days)}
          />
        ))}
      </View>
      <QueryState query={analysis} label="tes mesures">
        {(a) => <Content a={a} period={period} units={ctx.units} today={ctx.today} />}
      </QueryState>
    </SportScreen>
  );
}

function Content({
  a,
  period,
  units,
  today,
}: {
  a: BodyAnalysis;
  period: number;
  units: UnitSystem;
  today: string;
}) {
  const s = a.summary.value;
  if (a.measurements.length === 0)
    return (
      <SectionCard title="Pas encore de mesure">
        <EmptyState
          title="Commence par une pesée"
          body="Pèse-toi idéalement le matin, à jeun, deux à trois fois par semaine : la tendance apparaîtra au bout de dix jours."
        />
      </SectionCard>
    );
  return (
    <View className="gap-s12 lg:flex-row lg:items-start">
      <View className="gap-s12 lg:flex-[3]">
        <WeightCard s={s} period={period} units={units} today={today} a={a} />
        <CompositionCard s={s} units={units} />
      </View>
      <View className="gap-s12 lg:flex-[2]">
        <TargetCard a={a} units={units} />
        <History rows={a.measurements} units={units} />
      </View>
    </View>
  );
}

function WeightCard({
  s,
  a,
  period,
  units,
  today,
}: {
  s: BodySummary;
  a: BodyAnalysis;
  period: number;
  units: UnitSystem;
  today: string;
}) {
  const latestRaw = s.daily[s.daily.length - 1];
  const from = addDays(today, -period);
  return (
    <SectionCard
      title="Poids"
      hint="Tendance : moyenne lissée de tes pesées (environ 10 jours de mémoire)."
    >
      {s.latest ? (
        <>
          <View className="flex-row flex-wrap gap-s8">
            <Stat
              label="Tendance"
              value={weightText(s.latest.trendKg, units)}
              provenance="computed"
            />
            {latestRaw ? (
              <Stat
                label={`Pesée du ${shortDate(latestRaw.date)}`}
                value={weightText(latestRaw.weightKg, units)}
                provenance={latestRaw.quality}
              />
            ) : null}
            <Stat
              label="Sur la période"
              value={
                s.periodChange ? signed(s.periodChange.deltaKg, (v) => weightText(v, units)) : '—'
              }
              provenance="computed"
            />
            <Stat
              label="Rythme (4 semaines)"
              value={
                s.rate ? `${signed(s.rate.kgPerWeek, (v) => weightText(v, units, 2))}/sem.` : '—'
              }
              provenance="computed"
            />
          </View>
          <WeightChart
            points={s.trend}
            from={from}
            to={today}
            units={units}
            targetKg={a.goal?.target_weight_kg ?? null}
          />
          {s.rate ? (
            <Text variant="caption">
              Soit {signed(s.rate.pctPerWeek, (v) => `${fr(v, 2)} %`)} de ton poids par semaine, sur{' '}
              {s.rate.points} pesées du {shortDate(s.rate.from)} au{' '}
              {shortDate(s.rate.to).replace(/\.$/, '')}.
            </Text>
          ) : (
            <Text variant="caption">
              Pour estimer un rythme, il faut au moins 4 pesées étalées sur 10 jours.
            </Text>
          )}
          {s.rateAssessment ? (
            <View className="gap-s4 rounded-control bg-surface-2 p-s12">
              <Text variant="heading">{rateStatusLabels[s.rateAssessment.status]}</Text>
              <Text variant="secondary">
                Objectif principal : {goalLabels[s.rateAssessment.goal]}. Repère :{' '}
                {fr(s.rateAssessment.range.min, 2)} à {fr(s.rateAssessment.range.max, 2)} % par
                semaine.
                {s.rateAssessment.status === 'too_fast' && s.rateAssessment.goal === 'fat_loss'
                  ? ' Au-delà de 1 % par semaine, tu risques de perdre du muscle et de la performance.'
                  : ''}
                {s.rateAssessment.status === 'too_fast' && s.rateAssessment.goal === 'muscle_gain'
                  ? ' Au-delà de 0,5 % par semaine, le surplus part surtout en gras.'
                  : ''}
              </Text>
            </View>
          ) : null}
          <ProvenanceBadge kind="computed" source={src(WEIGHT_TREND_ALGORITHM)} />
        </>
      ) : (
        <Text variant="secondary">Aucune pesée sur la période : ajoute ton poids.</Text>
      )}
    </SectionCard>
  );
}

function CompositionCard({ s, units }: { s: BodySummary; units: UnitSystem }) {
  const c = s.composition;
  const circ = CIRCUMFERENCES.filter((f) => s.fields[f]);
  if (!c.latest && !s.fields.muscle_mass_kg && circ.length === 0)
    return (
      <SectionCard
        title="Composition et mensurations"
        hint="Masse grasse, masse musculaire, tour de taille : facultatifs, mais plus parlants que le poids seul."
      >
        <Text variant="secondary">
          Le tour de taille suffit pour commencer : un mètre ruban, au niveau du nombril, le matin.
        </Text>
      </SectionCard>
    );
  return (
    <SectionCard
      title="Composition et mensurations"
      hint="Chaque méthode (balance, plis, DEXA) donne son propre chiffre : on ne compare que des mesures de même méthode."
    >
      {c.latest ? (
        <View className="flex-row flex-wrap gap-s8">
          <Stat
            label={`Masse grasse · ${shortDate(c.latest.date)}`}
            value={`${fr(c.latest.bodyFatPct, 1)} %`}
            provenance="declared"
            {...(c.latest.method
              ? { source: bodyFatMethodLabels[c.latest.method as BodyFatMethod] }
              : {})}
          />
          <Stat
            label="Masse grasse"
            value={weightText(c.latest.fatMassKg, units)}
            provenance="computed"
          />
          <Stat
            label="Masse maigre"
            value={weightText(c.latest.leanMassKg, units)}
            provenance="computed"
          />
        </View>
      ) : null}
      {c.change ? (
        <Text variant="secondary">
          En {c.change.days} jours : masse grasse{' '}
          {signed(c.change.fatMassDeltaKg, (v) => weightText(v, units))}, masse maigre{' '}
          {signed(c.change.leanMassDeltaKg, (v) => weightText(v, units))} (
          {signed(c.change.bodyFatDeltaPct, (v) => `${fr(v, 1)} point${v >= 2 ? 's' : ''}`)}).
        </Text>
      ) : null}
      {(['muscle_mass_kg', ...circ] as const).map((f) => {
        const v = s.fields[f];
        if (!v) return null;
        return (
          <View key={f} className="flex-row items-center justify-between gap-s8">
            <Text variant="secondary">{fieldLabels[f]}</Text>
            <Text variant="heading">
              {fieldText(f, v.latest, units)}
              {v.change != null && v.change !== 0 ? (
                <Text variant="caption">
                  {'  '}
                  {signed(v.change, (x) =>
                    f === 'muscle_mass_kg' ? weightText(x, units) : lengthText(x, units),
                  )}
                </Text>
              ) : null}
            </Text>
          </View>
        );
      })}
      <ProvenanceBadge kind="computed" source={src(COMPOSITION_ALGORITHM)} />
    </SectionCard>
  );
}

function TargetCard({ a, units }: { a: BodyAnalysis; units: UnitSystem }) {
  const router = useRouter();
  const p = a.summary.value.projection;
  const g = a.goal;
  if (!g)
    return (
      <SectionCard
        title="Ta cible"
        hint="Facultatif : un poids, un taux de masse grasse ou un tour de taille à atteindre."
      >
        <Button
          label="Fixer une cible"
          variant="secondary"
          onPress={() => router.push('/progression/cible')}
        />
      </SectionCard>
    );
  const waist = a.summary.value.fields.waist_cm;
  const fat = a.summary.value.composition.latest;
  return (
    <SectionCard
      title="Ta cible"
      hint={g.target_date ? `Échéance : ${longDate(g.target_date)}.` : undefined}
    >
      {p ? (
        <View className="gap-s8">
          <Text variant="heading">
            {p.reached
              ? `Cible atteinte : ${weightText(p.targetKg, units)}`
              : `${weightText(Math.abs(p.remainingKg), units)} à ${p.remainingKg < 0 ? 'perdre' : 'prendre'} pour ${weightText(p.targetKg, units)}`}
          </Text>
          {!p.reached ? (
            <Text variant="secondary">
              {p.eta
                ? `À ton rythme actuel : vers le ${longDate(p.eta)} (${fr(p.weeksAtRate ?? 0, 0)} semaines).`
                : 'Au rythme actuel, la cible ne se rapproche pas encore.'}
              {p.requiredKgPerWeek != null
                ? ` Pour l’échéance : ${signed(p.requiredKgPerWeek, (v) => weightText(v, units, 2))} par semaine.`
                : ''}
            </Text>
          ) : null}
          {p.ambitious ? (
            <Text variant="secondary" className="text-warn">
              Cette échéance demande plus de 1 % de ton poids par semaine : la repousser protégerait
              ta masse musculaire.
            </Text>
          ) : null}
        </View>
      ) : null}
      {g.target_body_fat_pct != null ? (
        <Text variant="secondary">
          Masse grasse visée : {fr(g.target_body_fat_pct, 1)} %
          {fat ? ` (dernière mesure ${fr(fat.bodyFatPct, 1)} %)` : ''}
        </Text>
      ) : null}
      {g.target_waist_cm != null ? (
        <Text variant="secondary">
          Tour de taille visé : {lengthText(g.target_waist_cm, units)}
          {waist ? ` (dernier ${lengthText(waist.latest, units)})` : ''}
        </Text>
      ) : null}
      <View className="flex-row flex-wrap items-center justify-between gap-s8">
        <ProvenanceBadge kind="computed" source={src(GOAL_PROGRESS_ALGORITHM)} />
        <Button
          label="Modifier"
          variant="outline"
          size={36}
          onPress={() => router.push('/progression/cible')}
        />
      </View>
    </SectionCard>
  );
}

const PAGE = 12;

function History({ rows, units }: { rows: BodyMeasurementRow[]; units: UnitSystem }) {
  const ctx = useSportContext();
  const [count, setCount] = useState(PAGE);
  const [confirm, setConfirm] = useState<string | null>(null);
  const del = useBodyMutation((s, id: string) => s.deleteMeasurement(id));
  const sorted = [...rows].reverse();
  return (
    <SectionCard title="Historique" hint="Les mesures importées se gèrent depuis leur source.">
      {sorted.slice(0, count).map((r) => {
        const parts = [
          r.weight_kg != null ? weightText(r.weight_kg, units) : null,
          r.body_fat_pct != null ? `${fr(r.body_fat_pct, 1)} % MG` : null,
          r.muscle_mass_kg != null ? `muscle ${weightText(r.muscle_mass_kg, units)}` : null,
          ...CIRCUMFERENCES.map((f) =>
            r[f] != null
              ? `${fieldLabels[f].replace('Tour de ', '')} ${lengthText(r[f] as number, units)}`
              : null,
          ),
        ].filter(Boolean);
        const local = utcToZoned(r.measured_at, ctx.timezone);
        const manual = r.source_type === 'manual';
        return (
          <View key={r.id} className="gap-s4 border-b border-line pb-s8">
            <View className="flex-row items-center justify-between gap-s8">
              <Text variant="heading">
                {shortDate(local.date)} · {local.time}
              </Text>
              {manual ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    confirm === r.id ? 'Confirmer la suppression' : 'Supprimer cette mesure'
                  }
                  onPress={() =>
                    confirm === r.id
                      ? del.mutate(r.id, { onSettled: () => setConfirm(null) })
                      : setConfirm(r.id)
                  }
                  className="min-h-touch justify-center px-s8 active:opacity-70"
                >
                  <Text variant="caption" className={confirm === r.id ? 'text-error' : ''}>
                    {confirm === r.id ? 'Confirmer' : 'Supprimer'}
                  </Text>
                </Pressable>
              ) : (
                <ProvenanceBadge kind={r.data_quality} source={r.origin ?? r.source_type} />
              )}
            </View>
            <Text variant="secondary">{parts.join(' · ')}</Text>
          </View>
        );
      })}
      {sorted.length > count ? (
        <Button
          label="Voir plus"
          variant="outline"
          size={36}
          onPress={() => setCount((c) => c + PAGE)}
        />
      ) : null}
    </SectionCard>
  );
}
