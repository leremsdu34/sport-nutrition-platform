import { View } from 'react-native';
import { Button } from './Button';
import { Text } from './Text';

export function EmptyState({ title, body }: { title: string; body?: string }) {
  return (
    <View className="items-center gap-s8 p-s24">
      <Text variant="heading" className="text-center">
        {title}
      </Text>
      {body ? (
        <Text variant="secondary" className="text-center">
          {body}
        </Text>
      ) : null}
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View accessibilityRole="alert" className="items-center gap-s12 p-s24">
      <Text variant="secondary" className="text-center">
        {message}
      </Text>
      {onRetry ? <Button label="Réessayer" variant="secondary" onPress={onRetry} /> : null}
    </View>
  );
}
