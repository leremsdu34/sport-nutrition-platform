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

/** Couleur par provenance (planche du design system) : un carré et le texte. */
const tones: Record<Provenance, { dot: string; text: string }> = {
  measured: { dot: 'bg-sport', text: 'text-sport' },
  estimated: { dot: 'bg-warn', text: 'text-warn' },
  declared: { dot: 'bg-recovery', text: 'text-recovery' },
  computed: { dot: 'bg-nutrition', text: 'text-nutrition' },
};

export function ProvenanceBadge({ kind, source }: { kind: Provenance; source?: string }) {
  const text = source ? `${labels[kind]} · ${source}` : labels[kind];
  const tone = tones[kind];
  return (
    <View
      accessibilityLabel={`Provenance : ${text}`}
      className="flex-row items-center gap-[5px] self-start rounded-badge border border-line px-[7px] py-[2px]"
    >
      <View className={`h-[7px] w-[7px] rounded-[2px] ${tone.dot}`} />
      <Text variant="caption" className={`font-semibold text-[12px] ${tone.text}`}>
        {text}
      </Text>
    </View>
  );
}
