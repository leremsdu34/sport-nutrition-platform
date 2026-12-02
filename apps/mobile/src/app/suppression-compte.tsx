import { RETENTION } from '@tandem/domain';
import { Button, Card, Text } from '@tandem/ui';
import { useRouter } from 'expo-router';

import { Screen } from '@/components/Screen';
import { PRIVACY_CONTACT } from '@/features/privacy/policy';

const steps = [
  'Ouvre Tandem (app Android ou site web) et connecte-toi.',
  'Va dans Profil → Mes données → Supprimer mon compte.',
  'Redonne ton mot de passe et tape SUPPRIMER pour confirmer.',
];

/**
 * Suppression du compte, lisible sans être connecté : lien exigé par Google Play (fiche
 * « Sécurité des données »). La suppression elle-même se fait dans Profil → Mes données.
 */
export default function AccountDeletionScreen() {
  const router = useRouter();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  return (
    <Screen>
      <Text variant="title" accessibilityRole="header">
        Supprimer ton compte Tandem
      </Text>
      <Card className="gap-s8">
        <Text variant="card-title" accessibilityRole="header">
          Depuis l’app
        </Text>
        {steps.map((s, i) => (
          <Text key={s} variant="secondary">
            {`${i + 1}. ${s}`}
          </Text>
        ))}
        <Text variant="secondary">
          Avant, tu peux exporter toutes tes données au même endroit (Exporter).
        </Text>
      </Card>
      <Card className="gap-s8">
        <Text variant="card-title" accessibilityRole="header">
          Ce qui est effacé
        </Text>
        <Text variant="secondary">
          Tout, immédiatement et définitivement : compte, profil, suivi sportif et alimentaire,
          données de santé, conversations et mémoire des coachs, documents et photos de repas.
        </Text>
        <Text variant="secondary">
          {`Seule reste une ligne anonyme du journal de sécurité (« compte supprimé », sans e-mail ni contenu), effacée au bout de ${RETENTION.auditLogMonths} mois.`}
        </Text>
      </Card>
      <Card className="gap-s8">
        <Text variant="card-title" accessibilityRole="header">
          Plus accès à ton compte ?
        </Text>
        <Text variant="secondary">
          {PRIVACY_CONTACT
            ? `Écris à ${PRIVACY_CONTACT} depuis l’adresse de ton compte : nous supprimons le compte sous un mois au plus.`
            : 'Écris à l’adresse de contact indiquée sur la fiche de l’app, depuis l’adresse de ton compte : nous supprimons le compte sous un mois au plus.'}
        </Text>
      </Card>
      <Button label="Fermer" variant="outline" onPress={close} />
    </Screen>
  );
}
