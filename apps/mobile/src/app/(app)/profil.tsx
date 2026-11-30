import { Button, Card, Text } from '@tandem/ui';

import { Screen } from '@/components/Screen';
import { supabase } from '@/lib/supabase';
import { useSessionStore } from '@/lib/session';

export default function ProfileScreen() {
  const email = useSessionStore((s) => s.session?.user.email);
  return (
    <Screen>
      <Text variant="title" accessibilityRole="header">
        Profil
      </Text>
      <Card className="gap-s8">
        <Text variant="caption">Connecté</Text>
        <Text variant="heading">{email}</Text>
        <Text variant="secondary">
          Objectifs, préférences et consentements arrivent en Phase 3.
        </Text>
      </Card>
      <Button label="Se déconnecter" variant="outline" onPress={() => supabase?.auth.signOut()} />
    </Screen>
  );
}
