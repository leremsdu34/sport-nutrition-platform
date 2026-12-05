import type { DataSourceRow, ProfileBundle } from '@tandem/api-client';
import {
  DEFAULT_SOURCE_PRIORITY,
  IMPORT_METRIC_LABELS,
  IMPORT_METRICS,
  IMPORT_SOURCE_LABELS,
  type ImportSource,
  type UnitSystem,
} from '@tandem/domain';
import {
  HC_READ_RECORD_TYPES,
  HC_RECORD_LABELS,
  HC_WRITE_LABELS,
  HC_WRITE_RECORD_TYPES,
  hcCanSync,
  mergeBatches,
  normalizeHealthConnect,
  parseActivityFile,
  type HcRecordType,
} from '@tandem/integrations';
import { Button, Card, Chip, ErrorState, Text } from '@tandem/ui';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { Linking, Platform, View } from 'react-native';

import {
  BatchHistory,
  ImportPreview,
  ImportResultCard,
  WorkingCard,
} from '@/features/integrations/components';
import {
  FIRST_SYNC_DAYS,
  syncSinceIso,
  useHcAutoSyncStore,
  type HcAutoSyncState,
} from '@/features/integrations/autoSync';
import { pickActivityFiles } from '@/features/integrations/files';
import { healthConnect } from '@/features/integrations/health-connect';
import type { HealthConnectStatus } from '@/features/integrations/health-connect-types';
import {
  integrationKeys,
  useBatches,
  useImportFlow,
  useIntegrationMutation,
  useSources,
} from '@/features/integrations/hooks';
import { ProfileLoader, Section } from '@/features/profile/components';
import { useConsents, useProfileMutation } from '@/features/profile/hooks';
import { shortDate } from '@/features/sport/labels';

/** Première synchronisation : 30 jours (Health Connect ne donne pas l'historique plus ancien
 * sans autorisation spécifique). Ensuite, depuis la dernière synchronisation moins 2 jours
 * (les montres envoient parfois une séance en retard ; l'import est idempotent). */
const DAY_MS = 86_400_000;
const daysAgoIso = (days: number) => new Date(Date.now() - days * DAY_MS).toISOString();

export default function SourcesScreen() {
  return (
    <ProfileLoader
      title="Sources de données"
      intro="Ta montre écrit déjà dans Health Connect (Android) ou Apple Santé (iPhone) ; Tandem peut les lire, ou importer directement les fichiers de tes séances. Rien n’est enregistré avant ta confirmation."
    >
      {(b) => <SourcesContent bundle={b} />}
    </ProfileLoader>
  );
}

function SourcesContent({ bundle: b }: { bundle: ProfileBundle }) {
  const timezone = b.profile.timezone ?? 'Europe/Paris';
  const units = (b.preferences.unit_system ?? 'metric') as UnitSystem;
  const sources = useSources();
  const batches = useBatches();
  const sourceRow = (s: ImportSource) => sources.data?.find((r) => r.source_type === s) ?? null;
  const priorities = sourceRow('health_connect')?.metric_priorities ?? null;
  const flow = useImportFlow(timezone, priorities);
  const busy = flow.state.step === 'working' || flow.state.step === 'preview';

  const importFiles = useCallback(async () => {
    try {
      const picked = await pickActivityFiles();
      if (!picked) return;
      flow.working('Lecture des fichiers…');
      const parsed = picked.files.map((f) => parseActivityFile(f.name, f.bytes));
      const batch = mergeBatches(parsed.map((p) => p.batch));
      batch.rejected.push(
        ...picked.skipped.map((s) => ({
          kind: 'file',
          externalId: null,
          reason: `${s.name} : ${s.reason}`,
        })),
      );
      const label =
        picked.files
          .map((f) => f.name)
          .join(', ')
          .slice(0, 200) || null;
      await flow.prepare('file_import', batch, label);
    } catch {
      flow.fail('Lecture des fichiers impossible. Réessaie.');
    }
  }, [flow]);

  return (
    <>
      {flow.state.step === 'working' ? <WorkingCard message={flow.state.message} /> : null}
      {flow.state.step === 'error' ? (
        <Card>
          <ErrorState message={flow.state.message} onRetry={flow.reset} />
        </Card>
      ) : null}
      {flow.state.step === 'preview' ? (
        <ImportPreview
          source={flow.state.source}
          batch={flow.state.batch}
          plan={flow.state.plan}
          timezone={timezone}
          units={units}
          healthConsent={b.healthConsent}
          onAction={flow.setAction}
          onConfirm={() => void flow.confirm()}
          onCancel={flow.reset}
        />
      ) : null}
      {flow.state.step === 'done' ? (
        <ImportResultCard
          source={flow.state.source}
          result={flow.state.result}
          rejected={flow.state.rejected}
          onClose={flow.reset}
        />
      ) : null}

      <HealthConnectCard
        bundle={b}
        row={sourceRow('health_connect')}
        busy={busy}
        onSync={async (granted, since, bodyFromIso) => {
          if (!healthConnect) return;
          try {
            flow.working('Lecture de Health Connect…');
            const records = await healthConnect.read(since, new Date().toISOString(), granted, {
              bodyFromIso,
            });
            await flow.prepare(
              'health_connect',
              normalizeHealthConnect(records, timezone),
              'Synchronisation',
            );
          } catch (e) {
            // Le détail (type d'enregistrement, message d'Android) aide à diagnostiquer.
            const detail = e instanceof Error ? e.message : String(e);
            flow.fail(
              `Lecture de Health Connect impossible. Vérifie les autorisations et réessaie. (${detail.slice(0, 200)})`,
            );
          }
        }}
      />

      <AppleHealthCard />

      <Section
        title={IMPORT_SOURCE_LABELS.file_import}
        hint="Garmin Connect, Coros, Polar, Suunto, Wahoo… : un ou plusieurs fichiers .fit ou .tcx."
      >
        <Text variant="secondary">
          Garmin Connect (site web) : ouvre l’activité, menu ⚙, « Exporter l’original » (un .zip à
          décompresser, qui contient le .fit) ou « Exporter au format TCX ». Le fichier d’origine
          est la source la plus précise : il l’emporte sur Health Connect et Apple Santé pour la
          même séance.
        </Text>
        {!b.healthConsent ? (
          <Text variant="caption">
            Sans ton accord pour les données de santé, seules les séances sont importées : la
            fréquence cardiaque et les pesées sont écartées.
          </Text>
        ) : null}
        <Button label="Importer des fichiers" onPress={() => void importFiles()} disabled={busy} />
        <DeleteSourceData source="file_import" disabled={busy} />
      </Section>

      <Section
        title="Priorité des sources"
        hint="Quand deux sources décrivent la même séance ou la même nuit, la plus précise l’emporte."
      >
        {IMPORT_METRICS.map((m) => (
          <Text key={m} variant="caption">
            {IMPORT_METRIC_LABELS[m]} :{' '}
            {DEFAULT_SOURCE_PRIORITY[m]
              .map((s) =>
                s === 'manual' ? 'saisie manuelle' : IMPORT_SOURCE_LABELS[s as ImportSource],
              )
              .join(' › ')}
          </Text>
        ))}
        <Text variant="caption">
          Une saisie manuelle qui recouvre une séance importée t’est proposée à la fusion : les
          mesures la complètent, ton effort perçu et tes notes sont gardés.
        </Text>
      </Section>

      <Section title="Historique des imports">
        {batches.isPending ? null : batches.isError ? (
          <ErrorState message="Historique indisponible." onRetry={() => void batches.refetch()} />
        ) : (
          <BatchHistory batches={batches.data} timezone={timezone} />
        )}
      </Section>
    </>
  );
}

function HealthConnectCard({
  bundle: b,
  row,
  busy,
  onSync,
}: {
  bundle: ProfileBundle;
  row: DataSourceRow | null;
  busy: boolean;
  onSync: (granted: HcRecordType[], sinceIso: string, bodyFromIso?: string) => Promise<void>;
}) {
  const router = useRouter();
  const consents = useConsents();
  const consentOn =
    consents.data?.find((c) => c.consent_type === 'integration_health_connect')?.granted ?? false;
  const hc = useQuery({
    queryKey: [...integrationKeys.all, 'health-connect'],
    queryFn: async () => {
      const s = await healthConnect!.status();
      const ok = s === 'available';
      return {
        status: s,
        granted: ok ? await healthConnect!.grantedPermissions() : [],
        write: ok ? await healthConnect!.grantedWritePermissions() : [],
      };
    },
    enabled: healthConnect !== null,
  });
  const status: HealthConnectStatus | null = !healthConnect
    ? 'unsupported'
    : hc.isError
      ? 'not_installed'
      : (hc.data?.status ?? null);
  const granted: HcRecordType[] = hc.data?.granted ?? [];
  const writable = hc.data?.write ?? [];
  const auto = useHcAutoSyncStore();
  // Autorisations ajoutées depuis la connexion (masse grasse, pas, écriture des saisies).
  const missing =
    HC_READ_RECORD_TYPES.some((t) => !granted.includes(t)) ||
    HC_WRITE_RECORD_TYPES.some((t) => !writable.includes(t));
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const setConsent = useProfileMutation((s, on: boolean) =>
    s.setConsent('integration_health_connect', on),
  );
  const saveSource = useIntegrationMutation((s, input: { scopes: string[]; active: boolean }) =>
    s.saveSource('health_connect', input.scopes, input.active),
  );
  const purge = useIntegrationMutation((s) => s.deleteImportedData('health_connect'));

  const refresh = () => void hc.refetch();

  const connected = consentOn && hcCanSync(granted);

  const connect = async () => {
    if (!healthConnect) return;
    setError(null);
    try {
      await setConsent.mutateAsync(true);
      const g = await healthConnect.requestPermissions();
      refresh();
      await saveSource.mutateAsync({ scopes: g, active: true });
      if (!hcCanSync(g)) {
        setError('Autorise au moins un type de donnée pour synchroniser Health Connect.');
      }
    } catch {
      setError('La connexion à Health Connect a échoué. Réessaie.');
    }
  };

  const disconnect = async (deleteData: boolean) => {
    setError(null);
    try {
      await setConsent.mutateAsync(false);
      await saveSource.mutateAsync({ scopes: [], active: false });
      if (deleteData) await purge.mutateAsync(undefined);
      await healthConnect?.revokeAll();
      refresh();
      setConfirming(false);
    } catch {
      setError('La déconnexion a échoué. Réessaie.');
    }
  };

  // Autorisations ajoutées après la connexion (masse grasse, pas, écriture) : on les demande ;
  // si la masse grasse vient d'être accordée, on relit le poids et la masse grasse des
  // 30 derniers jours (la synchro suivante repart de la dernière).
  const allowNew = async () => {
    if (!healthConnect) return;
    setError(null);
    try {
      const hadBodyFat = granted.includes('BodyFat');
      const g = await healthConnect.requestPermissions();
      refresh();
      await saveSource.mutateAsync({ scopes: g, active: true });
      await onSync(
        g,
        syncSince(),
        !hadBodyFat && g.includes('BodyFat') ? daysAgoIso(FIRST_SYNC_DAYS) : undefined,
      );
    } catch {
      setError('La demande d’autorisation a échoué. Réessaie.');
    }
  };

  const syncSince = () => syncSinceIso(row?.last_synced_at);

  return (
    <Section
      title={IMPORT_SOURCE_LABELS.health_connect}
      hint="Android. Lecture : séances, fréquence cardiaque, FC de repos, VFC, sommeil, poids, masse grasse, pas. Écriture : ce que tu notes dans Tandem (repas, eau, pesées, séances)."
    >
      {status === 'unsupported' ? (
        <Text variant="secondary">
          {Platform.OS === 'web'
            ? 'Disponible dans l’application Android. Sur le web, importe tes fichiers FIT ou TCX.'
            : 'Health Connect n’existe que sur Android. Sur iPhone, ce sera Apple Santé.'}
        </Text>
      ) : status === null ? (
        <Text variant="secondary">Vérification de Health Connect…</Text>
      ) : status !== 'available' ? (
        <>
          <Text variant="secondary">
            {status === 'update_required'
              ? 'Health Connect doit être mis à jour.'
              : 'Health Connect n’est pas installé sur ce téléphone (intégré à Android 14 et plus).'}
          </Text>
          <Button
            label="Ouvrir le Play Store"
            variant="outline"
            onPress={() =>
              void Linking.openURL('market://details?id=com.google.android.apps.healthdata')
            }
          />
        </>
      ) : !b.healthConsent ? (
        <>
          <Text variant="secondary">
            Ces données sont des données de santé : donne d’abord ton accord dans « Santé et
            contraintes ».
          </Text>
          <Button
            label="Donner mon accord santé"
            variant="outline"
            onPress={() => router.push('/profil/sante')}
          />
        </>
      ) : !connected ? (
        <>
          <Text variant="secondary">
            Garmin Connect, Samsung Health, Polar, Coros… écrivent dans Health Connect. En te
            connectant, tu autorises Tandem à lire ces données et à y écrire ce que tu notes dans
            Tandem (repas, eau, pesées, séances) ; tu choisis le détail dans la fenêtre Android, et
            tu peux tout retirer à tout moment.
          </Text>
          <Button
            label="Connecter Health Connect"
            onPress={() => void connect()}
            loading={setConsent.isPending || saveSource.isPending}
            disabled={busy}
          />
        </>
      ) : (
        <>
          <View className="flex-row flex-wrap gap-s8">
            <Chip label="Connecté" variant="recovery" />
            {row?.last_synced_at ? (
              <Chip label={`Dernière synchro ${shortDate(row.last_synced_at.slice(0, 10))}`} />
            ) : null}
          </View>
          <Text variant="caption" accessibilityLiveRegion="polite">
            {autoSyncText(auto)}
          </Text>
          <Text variant="caption">
            Lecture autorisée : {granted.map((g) => HC_RECORD_LABELS[g]).join(', ')}.
          </Text>
          <Text variant="caption">
            Écriture autorisée :{' '}
            {writable.length ? writable.map((w) => HC_WRITE_LABELS[w]).join(', ') : 'aucune'}.
          </Text>
          <Button
            label="Synchroniser maintenant"
            onPress={() => void onSync(granted, syncSince())}
            disabled={busy}
          />
          {missing ? (
            <View className="gap-s8">
              <Text variant="secondary">
                Nouveau : Tandem peut lire tes pas et la masse grasse de ta balance, et écrire dans
                Health Connect ce que tu notes dans Tandem (repas, eau, pesées, séances saisies à la
                main). Ce qui vient déjà de Health Connect n’y est jamais réécrit.
              </Text>
              <Button
                label="Mettre à jour les autorisations"
                variant="outline"
                onPress={() => void allowNew()}
                loading={saveSource.isPending}
                disabled={busy}
              />
            </View>
          ) : null}
          <Button
            label="Gérer les autorisations"
            variant="outline"
            onPress={() => {
              healthConnect?.openSettings();
            }}
          />
          <Button label="Actualiser l’état" variant="outline" onPress={refresh} />
          {confirming ? (
            <View className="gap-s8" accessibilityLiveRegion="polite">
              <Text variant="body">
                Tandem arrête de lire Health Connect et d’y écrire. Tu peux garder les données déjà
                importées ou les supprimer (les séances saisies à la main que Health Connect avait
                complétées retrouvent leurs valeurs).
              </Text>
              <Button
                label="Déconnecter et garder les données"
                variant="outline"
                onPress={() => void disconnect(false)}
              />
              <Button
                label="Déconnecter et supprimer les données"
                variant="destructive"
                loading={purge.isPending}
                onPress={() => void disconnect(true)}
              />
              <Button label="Annuler" variant="outline" onPress={() => setConfirming(false)} />
            </View>
          ) : (
            <Button label="Déconnecter" variant="outline" onPress={() => setConfirming(true)} />
          )}
        </>
      )}
      {error ? (
        <Text variant="caption" className="text-error" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </Section>
  );
}

function AppleHealthCard() {
  return (
    <Section title={IMPORT_SOURCE_LABELS.healthkit} hint="iPhone.">
      <Chip label="En préparation" />
      <Text variant="secondary">
        La lecture d’Apple Santé est prête côté Tandem, mais elle demande une application iPhone
        signée avec un compte Apple Developer, qui n’existe pas encore. En attendant, importe tes
        fichiers FIT ou TCX.
      </Text>
    </Section>
  );
}

function DeleteSourceData({ source, disabled }: { source: ImportSource; disabled: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const purge = useIntegrationMutation((s) => s.deleteImportedData(source));
  if (!confirming) {
    return (
      <Button
        label="Supprimer les données importées"
        variant="outline"
        disabled={disabled}
        onPress={() => setConfirming(true)}
      />
    );
  }
  return (
    <View className="gap-s8" accessibilityLiveRegion="polite">
      <Text variant="body" className="text-error">
        Les séances créées par ces imports sont supprimées (avec ton effort perçu et tes notes
        éventuels) ; les séances saisies à la main qu’un import avait complétées retrouvent leurs
        valeurs.
      </Text>
      <Button
        label="Supprimer"
        variant="destructive"
        loading={purge.isPending}
        onPress={() => purge.mutate(undefined, { onSuccess: () => setConfirming(false) })}
      />
      <Button label="Annuler" variant="outline" onPress={() => setConfirming(false)} />
      {purge.isError ? (
        <Text variant="caption" className="text-error" accessibilityRole="alert">
          La suppression a échoué. Réessaie.
        </Text>
      ) : null}
    </View>
  );
}

/** État de la synchronisation automatique, en une phrase. */
function autoSyncText(auto: HcAutoSyncState): string {
  if (auto.status === 'running') return 'Synchronisation automatique en cours…';
  if (auto.status === 'error') {
    return `Dernière synchronisation automatique échouée (${auto.error ?? 'erreur inconnue'}). Nouvel essai au prochain retour dans l’app.`;
  }
  if (auto.at) {
    const time = new Date(auto.at).toLocaleTimeString('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
    });
    return `Synchronisé automatiquement à ${time} : ${auto.summary ?? 'rien de nouveau'}.`;
  }
  return 'Synchronisation automatique dans les deux sens à chaque ouverture de l’app.';
}
