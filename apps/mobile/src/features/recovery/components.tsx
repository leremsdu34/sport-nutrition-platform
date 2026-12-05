import type { ReadinessLevel } from '@tandem/domain';
import type { Readiness, Signal } from '@tandem/recovery-engine';
import { ProvenanceBadge, Text } from '@tandem/ui';
import { Link } from 'expo-router';
import { Pressable, View } from 'react-native';

import { useRecoveryAnalysis } from './hooks';
import { levelDotClass, readinessHints, readinessLabels, sleepText } from './labels';

export function LevelDot({ level }: { level: ReadinessLevel | Signal['level'] }) {
  return <View className={`mt-[6px] h-[10px] w-[10px] rounded-pill ${levelDotClass[level]}`} />;
}

const signalSource: Record<Signal['source'], string> = {
  declared: 'Déclaré',
  measured: 'Mesuré',
  computed: 'Calculé',
};

/** Un signal du moteur : pastille de niveau, explication, provenance. */
export function SignalRow({ signal }: { signal: Signal }) {
  return (
    <View
      className="flex-row gap-s8"
      accessible
      accessibilityLabel={`${signalSource[signal.source]} : ${signal.message}`}
    >
      <LevelDot level={signal.level} />
      <View className="flex-1 gap-s4">
        <Text variant="body">{signal.message}</Text>
        <Text variant="label">{signalSource[signal.source]}</Text>
      </View>
    </View>
  );
}

/** État du jour : niveau, phrase d'orientation et règles déclenchées. */
export function ReadinessSummary({
  readiness,
  compact = false,
}: {
  readiness: Readiness;
  compact?: boolean;
}) {
  const { level, signals } = readiness;
  const shown = compact ? signals.filter((s) => s.level !== 'info').slice(0, 2) : signals;
  return (
    <View className="gap-s12">
      {level ? (
        <View className="flex-row items-center gap-s8">
          <LevelDot level={level} />
          <View className="flex-1 gap-s4">
            <Text variant={compact ? 'heading' : 'title'}>{readinessLabels[level]}</Text>
            <Text variant="secondary">{readinessHints[level]}</Text>
          </View>
        </View>
      ) : (
        <Text variant="secondary">
          Pas encore assez de mesures aujourd’hui pour te donner un état : ta nuit et ta
          récupération arrivent de ta montre via Health Connect.
        </Text>
      )}
      {shown.length ? (
        <View className="gap-s12">
          {shown.map((s) => (
            <SignalRow key={s.code} signal={s} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

/**
 * Chiffres mesurés de la carte « État de forme » (Accueil) : nuit, FC de repos et VFC de ce
 * matin comparées à la référence personnelle, état calculé par le moteur, lien vers le détail.
 */
export function FormMeasures() {
  const analysis = useRecoveryAnalysis();
  const a = analysis.data;
  if (!a) return null;
  const { level, baselines } = a.readiness.value;
  const night = a.sleeps
    .filter((n) => n.local_date === a.today)
    .reduce<number | null>((m, n) => Math.max(m ?? 0, n.asleep_min), null);
  const metric = a.metrics.find((m) => m.local_date === a.today);
  const ref = (v: string | null) => (v ? ` (habituel ${v})` : '');
  const items = [
    night != null
      ? `Nuit ${sleepText(night)}${ref(baselines.sleep ? sleepText(baselines.sleep.mean) : null)}`
      : null,
    metric?.resting_hr != null
      ? `FC repos ${metric.resting_hr} bpm${ref(baselines.restingHr ? `${Math.round(baselines.restingHr.mean)}` : null)}`
      : null,
    metric?.hrv_rmssd_ms != null
      ? `VFC ${Math.round(Number(metric.hrv_rmssd_ms))} ms${ref(baselines.hrv ? `${Math.round(Math.exp(baselines.hrv.mean))}` : null)}`
      : null,
  ].filter((x): x is string => x !== null);
  return (
    <View className="gap-s8">
      {level ? (
        <View className="flex-row items-center gap-s8">
          <LevelDot level={level} />
          <Text variant="heading">{readinessLabels[level]}</Text>
        </View>
      ) : null}
      {items.length ? (
        <View className="flex-row flex-wrap gap-s8">
          {items.map((t) => (
            <Text key={t} variant="caption">
              {t}
            </Text>
          ))}
        </View>
      ) : a.healthConsent ? (
        <Text variant="caption">
          Aucune mesure de ta montre ce matin : la synthèse s’appuie sur ta charge et tes séances.
        </Text>
      ) : null}
      {items.length ? <ProvenanceBadge kind="measured" source="Health Connect" /> : null}
      <Link href="/progression/forme" asChild>
        <Pressable accessibilityRole="link" className="active:opacity-80">
          <Text variant="caption" className="font-semibold text-recovery">
            Voir le détail : sommeil, récupération et charge
          </Text>
        </Pressable>
      </Link>
    </View>
  );
}
