import { Pressable, View } from 'react-native';
import { shadows } from '../tokens';
import { Text } from './Text';

/** Ligne de navigation (liste de réglages) : titre, résumé, état à droite. */
export function ListRow({
  title,
  summary,
  status,
  onPress,
}: {
  title: string;
  summary?: string;
  status?: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[title, summary, status].filter(Boolean).join(', ')}
      onPress={onPress}
      className="min-h-touch flex-row items-center gap-s12 rounded-card border border-line/60 bg-surface p-s16 active:opacity-80"
      style={{ boxShadow: shadows.card }}
    >
      <View className="flex-1 gap-s4">
        <Text variant="heading">{title}</Text>
        {summary ? (
          <Text variant="secondary" numberOfLines={2}>
            {summary}
          </Text>
        ) : null}
      </View>
      {status ? <Text variant="caption">{status}</Text> : null}
      <Text variant="heading" className="text-ink-2" accessibilityElementsHidden>
        ›
      </Text>
    </Pressable>
  );
}
