import type { DataQuality } from '@tandem/domain';
import { View } from 'react-native';
import { Text } from './Text';

/** Chaque chiffre dit d'où il vient (cahier § 3.3). */
export type Provenance = DataQuality | 'computed';

const labels: Record<Provenance, string> = {
  measured: 'Mesuré',
  estimated: 'Estimé',
  declared: 'Déclaré',
  computed: 'Calculé',
};

export function ProvenanceBadge({ kind, source }: { kind: Provenance; source?: string }) {
  const text = source ? `${labels[kind]} · ${source}` : labels[kind];
  return (
    <View
      accessibilityLabel={`Provenance : ${text}`}
      className="self-start rounded-badge border border-line px-s8 py-s4"
    >
      <Text variant="label">{text}</Text>
    </View>
  );
}
