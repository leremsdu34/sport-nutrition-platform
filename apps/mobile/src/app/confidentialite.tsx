import { Button, Text } from '@tandem/ui';
import { useRouter } from 'expo-router';

import { Screen } from '@/components/Screen';
import { LegalText } from '@/features/privacy/LegalText';

/** Politique de confidentialité et conditions : lisibles avant l'inscription comme après. */
export default function PrivacyPolicyScreen() {
  const router = useRouter();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  return (
    <Screen>
      <Text variant="title" accessibilityRole="header">
        Confidentialité et conditions
      </Text>
      <LegalText />
      <Button label="Fermer" variant="outline" onPress={close} />
    </Screen>
  );
}
