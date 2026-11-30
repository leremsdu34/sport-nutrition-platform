import { EmptyState } from '@tandem/ui';
import { Link } from 'expo-router';

import { Screen } from '@/components/Screen';

export default function NotFound() {
  return (
    <Screen>
      <EmptyState title="Page introuvable" />
      <Link href="/" className="text-center font-medium text-body text-sport">
        Retour à l’accueil
      </Link>
    </Screen>
  );
}
