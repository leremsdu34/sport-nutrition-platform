import { LOAD_SENSITIVITIES, addDays, startOfWeek, type LoadSensitivity } from '@tandem/domain';
import { MIN_DAYS_FOR_RATIO, weeklyLoads } from '@tandem/recovery-engine';
import { Button, Card, EmptyState, ListRow, ProvenanceBadge, Text } from '@tandem/ui';
import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { ChipGroup } from '@/features/profile/components';
import { useProfileMutation } from '@/features/profile/hooks';
import { ReadinessSummary } from '@/features/recovery/components';
import { useRecoveryAnalysis, type RecoveryAnalysis } from '@/features/recovery/hooks';
import {
  methodHints,
  methodLabels,
  sensitivityHints,
  sensitivityLabels,
  sleepText,
} from '@/features/recovery/labels';
import {
  BarChart,
  ErrorText,
  QueryState,
  SectionCard,
  SportScreen,
  Stat,
} from '@/features/sport/components';
import { durationText, fr } from '@/features/sport/format';
import { useSportContext } from '@/features/sport/hooks';
import { shortDate, sportLabels } from '@/features/sport/labels';

const WEEKS = 8;

/**
 * Charge et forme : le détail chiffré derrière la carte « État de forme » de l'Accueil.
 * Uniquement des données mesurées (montre via Health Connect) ou calculées (séances) : le
 * questionnaire de ressenti n'existe plus.
 */
export default function FormScreen() {
  const analysis = useRecoveryAnalysis();
  return (
    <SportScreen
      title="Charge et forme"
      intro="Ton sommeil, ta récupération et ta charge, mesurés."
    >
      <QueryState query={analysis} label="ta récupération">
        {(a) => <Content a={a} />}
      </QueryState>
    </SportScreen>
  );
}

function Content({ a }: { a: RecoveryAnalysis }) {
  const router = useRouter();
  const r = a.readiness.value;
  return (
    <>
      <Card variant="recovery" className="gap-s12">
        <Text variant="label">État du jour</Text>
        <ReadinessSummary readiness={r} />
        <View className="flex-row flex-wrap gap-s8">
          <ProvenanceBadge
            kind="computed"
            source={`${a.readiness.algorithm.id} v${a.readiness.algorithm.version}`}
          />
          <ProvenanceBadge
            kind={a.readiness.dataQuality === 'mixed' ? 'declared' : a.readiness.dataQuality}
            source={`données ${Math.round(a.readiness.completeness * 100)} % complètes`}
          />
        </View>
      </Card>

      <View className="gap-s12 md:flex-row">
        <View className="flex-1 gap-s12">
          <LoadCard a={a} />
          {a.trimp ? <TrimpCard a={a} /> : null}
        </View>
        <View className="flex-1 gap-s12">
          <IndicatorsCard a={a} />
          <SleepCard a={a} />
        </View>
      </View>

      {a.missingRpe.length ? (
        <SectionCard
          title="Séances à compléter"
          hint="Sans effort perçu, la charge d’une séance n’est pas comptée. Rien n’est estimé à ta place."
        >
          {a.missingRpe.map((s) => (
            <ListRow
              key={s.id}
              title={s.title ?? sportLabels[s.sport]}
              summary={`${shortDate(s.local_date)} · ${durationText(s.duration_s)}`}
              onPress={() => router.push({ pathname: '/sport/saisie', params: { id: s.id } })}
            />
          ))}
        </SectionCard>
      ) : null}

      <SensitivityCard current={a.sensitivity} />
    </>
  );
}

function LoadCard({ a }: { a: RecoveryAnalysis }) {
  const ctx = useSportContext();
  const m = a.srpe;
  const thisWeek = startOfWeek(ctx.today, ctx.weekStartsOn);
  const weekStarts = Array.from({ length: WEEKS }, (_, i) =>
    addDays(thisWeek, (i - WEEKS + 1) * 7),
  );
  const weeks = weeklyLoads(a.loads, 'srpe', weekStarts);
  return (
    <SectionCard title={methodLabels.srpe} hint={methodHints.srpe}>
      {!m ? (
        <EmptyState
          title="Pas encore de charge"
          body="Enregistre tes séances avec leur effort perçu (1 à 10) pour suivre ta charge."
        />
      ) : (
        <>
          <View className="flex-row flex-wrap gap-s8">
            <Stat
              label="7 derniers jours"
              value={`${fr(m.weekLoad, 0)} UA`}
              provenance="computed"
            />
            <Stat
              label="Récente / habituelle"
              value={
                m.ratio != null ? fr(m.ratio, 2) : `dans ${MIN_DAYS_FOR_RATIO - m.daysOfHistory} j`
              }
              provenance="computed"
            />
            <Stat
              label="Aiguë (7 j) · chronique (28 j)"
              value={`${fr(m.acute, 0)} · ${fr(m.chronic, 0)}`}
              provenance="computed"
            />
            {m.monotony != null ? (
              <Stat label="Monotonie" value={fr(m.monotony, 1)} provenance="computed" />
            ) : null}
            {m.weeklyChange != null ? (
              <Stat
                label="Vs 4 semaines précédentes"
                value={`${m.weeklyChange >= 1 ? '+' : ''}${fr((m.weeklyChange - 1) * 100, 0)} %`}
                provenance="computed"
              />
            ) : null}
          </View>
          <BarChart
            tone="recovery"
            label="Charge sRPE par semaine"
            data={weeks.map((w) => ({
              key: w.weekStart,
              label: shortDate(w.weekStart).split(' ')[0] as string,
              value: w.load,
              partial: w.weekStart === thisWeek,
            }))}
            format={(v) => `${fr(v, 0)} UA`}
          />
          <Text variant="caption">
            {WEEKS} dernières semaines. Le rapport récente / habituelle signale une hausse rapide :
            ce n’est pas un seuil de blessure. Ton repère actuel :{' '}
            {fr(a.readiness.value.ratioThreshold, 2)}.
          </Text>
          <ProvenanceBadge kind="computed" source="sRPE · tes efforts déclarés" />
        </>
      )}
    </SectionCard>
  );
}

function TrimpCard({ a }: { a: RecoveryAnalysis }) {
  const m = a.trimp;
  if (!m) return null;
  return (
    <SectionCard
      title={methodLabels.trimp}
      hint={`${methodHints.trimp} Série à part : jamais additionnée à la sRPE.`}
    >
      <View className="flex-row flex-wrap gap-s8">
        <Stat label="7 derniers jours" value={fr(m.weekLoad, 0)} provenance="estimated" />
        {m.ratio != null ? (
          <Stat label="Récente / habituelle" value={fr(m.ratio, 2)} provenance="estimated" />
        ) : null}
      </View>
    </SectionCard>
  );
}

function IndicatorsCard({ a }: { a: RecoveryAnalysis }) {
  const router = useRouter();
  const { baselines } = a.readiness.value;
  const night = lastNight(a);
  const metricToday = a.metrics.find((m) => m.local_date === a.today);
  const q = (d: 'measured' | 'estimated' | 'declared' | undefined) => d ?? 'measured';
  if (!a.healthConsent) {
    return (
      <SectionCard title="Indicateurs" hint="Comparés à ta propre référence, pas à une norme.">
        <Text variant="caption">
          Sommeil, FC de repos et VFC viennent de ta montre (Health Connect) : ce sont des données
          de santé, elles demandent ton accord.
        </Text>
        <Button
          label="Gérer mon consentement santé"
          variant="outline"
          size={36}
          onPress={() => router.push('/profil/sante')}
        />
      </SectionCard>
    );
  }
  return (
    <SectionCard title="Indicateurs" hint="Comparés à ta propre référence, pas à une norme.">
      <View className="flex-row flex-wrap gap-s8">
        <Stat
          label="Sommeil cette nuit"
          value={night ? sleepText(night.asleep_min) : '—'}
          provenance="measured"
        />
        <Stat
          label="Sommeil habituel"
          value={baselines.sleep ? sleepText(baselines.sleep.mean) : 'après 14 nuits'}
          provenance="computed"
        />
        <Stat
          label="FC de repos"
          value={metricToday?.resting_hr != null ? `${metricToday.resting_hr} bpm` : '—'}
          provenance={q(metricToday?.data_quality)}
        />
        <Stat
          label="Référence FC de repos"
          value={baselines.restingHr ? `${fr(baselines.restingHr.mean, 0)} bpm` : 'après 14 j'}
          provenance="computed"
        />
        <Stat
          label="VFC (rMSSD)"
          value={metricToday?.hrv_rmssd_ms != null ? `${fr(metricToday.hrv_rmssd_ms, 0)} ms` : '—'}
          provenance={q(metricToday?.data_quality)}
        />
        <Stat
          label="Référence VFC"
          value={baselines.hrv ? `${fr(Math.exp(baselines.hrv.mean), 0)} ms` : 'après 21 j'}
          provenance="computed"
        />
      </View>
      {!a.sleeps.length && !a.metrics.length ? (
        <View className="gap-s8">
          <Text variant="caption">
            Aucune mesure reçue : connecte Health Connect pour importer sommeil et récupération.
          </Text>
          <Button
            label="Sources de données"
            variant="outline"
            size={36}
            onPress={() => router.push('/profil/sources')}
          />
        </View>
      ) : null}
    </SectionCard>
  );
}

function SleepCard({ a }: { a: RecoveryAnalysis }) {
  const days = Array.from({ length: 14 }, (_, i) => addDays(a.today, i - 13));
  const byDate = longestNights(a.sleeps);
  const filled = days.filter((d) => byDate.has(d)).length;
  if (!a.healthConsent) return null;
  return (
    <SectionCard title="Sommeil sur 14 nuits" hint="Durée de sommeil mesurée par ta montre.">
      {filled === 0 ? (
        <EmptyState
          title="Aucune nuit mesurée"
          body="Tes nuits importées de Health Connect apparaîtront ici."
        />
      ) : (
        <>
          <BarChart
            tone="recovery"
            label="Sommeil mesuré par nuit"
            data={days.map((d) => ({
              key: d,
              label: d.slice(8, 10),
              value: (byDate.get(d)?.asleep_min ?? 0) / 60,
              partial: false,
            }))}
            format={(v) => (v ? sleepText(v * 60) : 'pas de mesure')}
          />
          <ProvenanceBadge kind="measured" source={`${filled} nuit${filled > 1 ? 's' : ''}`} />
        </>
      )}
    </SectionCard>
  );
}

/** Nuit la plus longue par jour (sieste ou doublon de source écartés). */
function longestNights(sleeps: RecoveryAnalysis['sleeps']) {
  const byDate = new Map<string, RecoveryAnalysis['sleeps'][number]>();
  for (const s of sleeps) {
    const cur = byDate.get(s.local_date);
    if (!cur || s.asleep_min > cur.asleep_min) byDate.set(s.local_date, s);
  }
  return byDate;
}

function lastNight(a: RecoveryAnalysis) {
  return longestNights(a.sleeps).get(a.today) ?? null;
}

function SensitivityCard({ current }: { current: LoadSensitivity }) {
  const save = useProfileMutation((s, v: LoadSensitivity) =>
    s.updateTraining({ load_sensitivity: v }),
  );
  return (
    <SectionCard
      title="Sensibilité des alertes"
      hint="Les repères s’adaptent aussi à ton historique : il n’y a pas de règle unique pour tous."
    >
      <ChipGroup
        options={LOAD_SENSITIVITIES}
        labels={sensitivityLabels}
        selected={[current]}
        onToggle={(v) => save.mutate(v)}
      />
      <Text variant="caption">{sensitivityHints[current]}</Text>
      <ErrorText message={save.isError ? 'Enregistrement impossible, réessaie.' : null} />
    </SectionCard>
  );
}
