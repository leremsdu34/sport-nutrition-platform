import type { ReadinessLevel } from '@tandem/domain';
import type { Readiness, Signal } from '@tandem/recovery-engine';
import { Card, Chip, ProvenanceBadge, Text } from '@tandem/ui';
import { View } from 'react-native';

import { levelDotClass, readinessHints, readinessLabels } from './labels';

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
          Pas encore assez d’éléments aujourd’hui pour te donner un état : fais ton check-in.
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

/** Carte d'état du jour, réutilisée par l'Accueil. */
export function ReadinessCard({
  readiness,
  footer,
}: {
  readiness: Readiness;
  footer?: React.ReactNode;
}) {
  return (
    <Card variant="recovery" className="flex-1 gap-s8">
      <Chip label="Récupération" variant="recovery" />
      <ReadinessSummary readiness={readiness} compact />
      <ProvenanceBadge kind="computed" source="moteur récupération v1.0" />
      {footer}
    </Card>
  );
}
