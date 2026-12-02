import { PrivacyRequestError } from '@tandem/api-client';
import { ACCOUNT_DELETION_PHRASE, EXPORTS_PER_DAY, type ConsentType } from '@tandem/domain';
import { Button, Text } from '@tandem/ui';
import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { TextField } from '@/components/TextField';
import { clearReminders } from '@/features/notifications/reminders';
import { saveExport } from '@/features/privacy/export-file';
import { useConsentHistory, usePrivacyService } from '@/features/privacy/hooks';
import { ProfileLoader, Section } from '@/features/profile/components';
import { useSessionStore } from '@/lib/session';

export default function MyDataScreen() {
  return (
    <ProfileLoader
      title="Mes données"
      intro="Tes données t’appartiennent : tu peux les consulter, les emporter ou tout effacer."
    >
      {() => <MyData />}
    </ProfileLoader>
  );
}

const consentLabels: Record<ConsentType, string> = {
  terms: 'Conditions d’utilisation',
  privacy_policy: 'Politique de confidentialité',
  health_data: 'Données de santé',
  ai_coach: 'Coachs IA',
  photos: 'Photos de repas',
  integration_healthkit: 'Apple Santé',
  integration_health_connect: 'Health Connect',
  integration_garmin: 'Garmin',
  integration_strava: 'Strava',
};

const dateTime = (iso: string) =>
  new Date(iso).toLocaleString('fr-FR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

const messageOf = (e: unknown, fallback: string) =>
  e instanceof PrivacyRequestError ? e.message : fallback;

function MyData() {
  const router = useRouter();
  return (
    <>
      <Section
        title="Ce que Tandem garde"
        hint="Hébergement dans l’Union européenne. Aucune publicité, aucune revente."
      >
        <Text variant="secondary">
          Ton profil, ton suivi (séances, repas, récupération) et, seulement avec ton accord, tes
          données de santé, tes échanges avec les coachs et tes photos de repas.
        </Text>
        <Button
          label="Lire la politique de confidentialité"
          variant="secondary"
          onPress={() => router.push('/confidentialite')}
        />
      </Section>
      <ExportSection />
      <ConsentHistorySection onSettings={() => router.push('/profil/parametres')} />
      <SessionsSection />
      <DeleteAccountSection />
    </>
  );
}

function ExportSection() {
  const service = usePrivacyService();
  const [done, setDone] = useState<string | null>(null);
  const run = useMutation({
    mutationFn: async () => {
      const doc = await service!.exportData();
      await saveExport(doc);
      return Object.keys(doc.tables).length;
    },
    onSuccess: (n) => setDone(`Fichier prêt : ${n} rubrique${n > 1 ? 's' : ''} de données.`),
  });
  return (
    <Section
      title="Exporter mes données"
      hint={`Un fichier JSON lisible par d’autres services, avec tout ce que Tandem garde sur toi (${EXPORTS_PER_DAY} exports par jour au plus).`}
    >
      {run.isError ? (
        <Text variant="caption" className="text-error" accessibilityRole="alert">
          {messageOf(run.error, 'L’export a échoué. Réessaie.')}
        </Text>
      ) : null}
      {done && !run.isError ? (
        <Text variant="caption" className="text-ok" accessibilityLiveRegion="polite">
          {done}
        </Text>
      ) : null}
      <Button
        label="Exporter mes données"
        variant="outline"
        loading={run.isPending}
        disabled={!service}
        onPress={() => {
          setDone(null);
          run.mutate();
        }}
      />
    </Section>
  );
}

function ConsentHistorySection({ onSettings }: { onSettings: () => void }) {
  const history = useConsentHistory();
  return (
    <Section
      title="Mes accords"
      hint="Chaque accord et chaque retrait est daté et gardé comme preuve. Tu les changes dans Paramètres ou Santé et contraintes."
    >
      {history.isPending ? (
        <ActivityIndicator accessibilityLabel="Chargement des accords" />
      ) : history.isError ? (
        <Text variant="caption" className="text-error">
          Impossible de charger tes accords.
        </Text>
      ) : history.data.length === 0 ? (
        <Text variant="secondary">Aucun accord enregistré.</Text>
      ) : (
        <View className="gap-s8">
          {history.data.slice(0, 20).map((c) => (
            <View key={c.id} className="flex-row items-start gap-s8">
              <Text className="flex-1">{consentLabels[c.consent_type]}</Text>
              <View className="items-end">
                <Text variant="caption" className={c.granted ? 'text-ok' : 'text-ink-2'}>
                  {c.granted ? 'Accordé' : 'Retiré'}
                </Text>
                <Text variant="caption">{dateTime(c.recorded_at)}</Text>
              </View>
            </View>
          ))}
        </View>
      )}
      <Button label="Changer mes accords" variant="secondary" onPress={onSettings} />
    </Section>
  );
}

function SessionsSection() {
  const service = usePrivacyService();
  const out = useMutation({
    mutationFn: async () => {
      await clearReminders().catch(() => undefined);
      await service!.signOutEverywhere();
    },
  });
  return (
    <Section
      title="Appareils connectés"
      hint="Téléphone perdu, ordinateur partagé : ferme ta session partout, y compris ici."
    >
      {out.isError ? (
        <Text variant="caption" className="text-error" accessibilityRole="alert">
          La déconnexion a échoué. Réessaie.
        </Text>
      ) : null}
      <Button
        label="Me déconnecter de tous les appareils"
        variant="outline"
        loading={out.isPending}
        disabled={!service}
        onPress={() => out.mutate()}
      />
    </Section>
  );
}

function DeleteAccountSection() {
  const service = usePrivacyService();
  const email = useSessionStore((s) => s.session?.user.email);
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const remove = useMutation({
    mutationFn: async () => {
      await service!.deleteAccount({ email: email ?? '', password, confirm });
      await clearReminders().catch(() => undefined);
    },
  });
  const ready = password.length > 0 && confirm.trim() === ACCOUNT_DELETION_PHRASE;

  return (
    <Section
      title="Supprimer mon compte"
      hint="Tout est effacé immédiatement et définitivement : profil, suivi, données de santé, conversations, photos. Pense à exporter tes données avant."
    >
      {!open ? (
        <Button label="Supprimer mon compte" variant="outline" onPress={() => setOpen(true)} />
      ) : (
        <>
          <TextField
            label="Ton mot de passe"
            secureTextEntry
            autoCapitalize="none"
            autoComplete="current-password"
            value={password}
            onChangeText={setPassword}
          />
          <TextField
            label={`Tape ${ACCOUNT_DELETION_PHRASE} pour confirmer`}
            autoCapitalize="characters"
            autoCorrect={false}
            value={confirm}
            onChangeText={setConfirm}
          />
          {remove.isError ? (
            <Text variant="caption" className="text-error" accessibilityRole="alert">
              {messageOf(remove.error, 'La suppression a échoué. Réessaie plus tard.')}
            </Text>
          ) : null}
          <Button
            label="Supprimer définitivement"
            variant="destructive"
            loading={remove.isPending}
            disabled={!ready || !service || !email}
            onPress={() => remove.mutate()}
          />
          <Button
            label="Annuler"
            variant="secondary"
            disabled={remove.isPending}
            onPress={() => {
              setOpen(false);
              setPassword('');
              setConfirm('');
              remove.reset();
            }}
          />
        </>
      )}
    </Section>
  );
}
