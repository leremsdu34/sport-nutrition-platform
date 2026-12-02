import { Button, Text } from '@tandem/ui';
import type { ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useLegalStatus } from './hooks';
import { LegalText } from './LegalText';

/**
 * Comptes qui n'ont pas accepté la version courante des conditions et de la politique de
 * confidentialité (créés avant la case de l'inscription, ou textes mis à jour) : acceptation
 * avant d'utiliser l'app. L'accord est enregistré comme les autres consentements.
 */
export function LegalGate({ children }: { children: ReactNode }) {
  const { needsAcceptance, accept } = useLegalStatus();
  if (!needsAcceptance) return <>{children}</>;
  return (
    <SafeAreaView className="flex-1 bg-bg">
      <ScrollView contentContainerClassName="w-full max-w-[720px] self-center gap-s12 p-s16 md:py-[28px]">
        <Text variant="title" accessibilityRole="header">
          Confidentialité et conditions
        </Text>
        <Text variant="secondary">
          Avant de continuer, prends connaissance de la façon dont Tandem traite tes données et des
          conditions d’utilisation.
        </Text>
        <LegalText />
        <View className="gap-s8">
          {accept.isError ? (
            <Text variant="caption" className="text-error" accessibilityRole="alert">
              L’enregistrement a échoué. Réessaie.
            </Text>
          ) : null}
          <Button
            label="J’accepte et je continue"
            loading={accept.isPending}
            onPress={() => accept.mutate()}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
