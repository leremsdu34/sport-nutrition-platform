import { Card, Text } from '@tandem/ui';

export function ConfigMissing() {
  return (
    <Card>
      <Text variant="heading">Supabase n’est pas configuré</Text>
      <Text variant="secondary">
        Copie apps/mobile/.env.example en .env.local et renseigne EXPO_PUBLIC_SUPABASE_URL et
        EXPO_PUBLIC_SUPABASE_ANON_KEY (affichés par « pnpm db:start »).
      </Text>
    </Card>
  );
}
