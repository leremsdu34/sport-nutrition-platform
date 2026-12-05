import {
  batchSize,
  buildHealthConnectExport,
  hcCanSync,
  HC_EXPORT_DAYS,
  normalizeHealthConnect,
  planHealthConnectExport,
  type HcWriteRecordType,
} from '@tandem/integrations';
import type { IntegrationService } from '@tandem/api-client';
import { utcToZoned } from '@tandem/domain';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { create } from 'zustand';

import { useConsents, useProfile } from '@/features/profile/hooks';

import { healthConnect } from './health-connect';
import { planBatch, sendBatch, useIntegrationService, useSources } from './hooks';

/** Première synchronisation : 30 jours ; ensuite depuis la dernière, moins 2 jours de recouvrement. */
export const FIRST_SYNC_DAYS = 30;
export const OVERLAP_DAYS = 2;
/**
 * Écart minimal entre deux synchronisations automatiques : à chaque ouverture et à chaque
 * retour au premier plan, sauf si la précédente date de moins de 2 minutes (bascule rapide
 * entre applications).
 */
export const MIN_INTERVAL_MS = 2 * 60_000;
const DAY_MS = 86_400_000;

/** Début de la lecture : dernière synchronisation moins le recouvrement, sinon 30 jours. */
export function syncSinceIso(lastSyncedAt: string | null | undefined, now = Date.now()): string {
  return lastSyncedAt
    ? new Date(Date.parse(lastSyncedAt) - OVERLAP_DAYS * DAY_MS).toISOString()
    : new Date(now - FIRST_SYNC_DAYS * DAY_MS).toISOString();
}

/** Synchronisation automatique due : aucune tentative depuis 2 minutes. */
export function autoSyncDue(lastAttempt: number, now = Date.now()) {
  return now - lastAttempt >= MIN_INTERVAL_MS;
}

/** État de la dernière synchronisation automatique, affiché dans Sources de données. */
export interface HcAutoSyncState {
  status: 'idle' | 'running' | 'done' | 'error';
  /** Fin de la dernière synchronisation réussie (instant ISO). */
  at: string | null;
  /** Ce qui a été lu et écrit, en clair. */
  summary: string | null;
  error: string | null;
}
export const useHcAutoSyncStore = create<HcAutoSyncState>(() => ({
  status: 'idle',
  at: null,
  summary: null,
  error: null,
}));

/**
 * Tandem → Health Connect : écrit les repas, l'eau, les pesées et les séances saisis dans
 * Tandem sur les 30 derniers jours (jamais ce qui vient de Health Connect), remplace ce qui
 * a changé et retire ce qui a été supprimé dans Tandem. Seuls les types autorisés en écriture.
 * Renvoie le nombre d'enregistrements écrits et supprimés.
 */
export async function exportToHealthConnect(
  service: IntegrationService,
  timeZone: string,
  now = Date.now(),
): Promise<{ written: number; removed: number }> {
  if (!healthConnect) return { written: 0, removed: 0 };
  const allowed = new Set<HcWriteRecordType>(await healthConnect.grantedWritePermissions());
  if (!allowed.size) return { written: 0, removed: 0 };
  const fromIso = new Date(now - HC_EXPORT_DAYS * DAY_MS).toISOString();
  const fromDate = utcToZoned(fromIso, timeZone).date;
  const ctx = await service.exportContext(fromIso, fromDate);
  const wanted = buildHealthConnectExport({ ...ctx, timeZone, now }).filter((r) =>
    allowed.has(r.recordType),
  );
  // Ce que Tandem a déjà écrit : on ne réécrit que le nouveau ou le modifié. Si la relecture
  // échoue, on réécrit tout (même identifiant client : remplacement, jamais de doublon).
  let existing: Awaited<ReturnType<typeof healthConnect.readOwn>> | null = null;
  try {
    // Les repas sont placés à l'heure du repas : on relit jusqu'à la fin de la journée.
    existing = await healthConnect.readOwn(
      [...allowed],
      fromIso,
      new Date(now + DAY_MS).toISOString(),
    );
  } catch (e) {
    console.warn(
      'Health Connect, relecture des écritures Tandem',
      e instanceof Error ? e.message : e,
    );
  }
  const plan = existing
    ? planHealthConnectExport(wanted, existing)
    : { write: wanted, remove: new Map<HcWriteRecordType, string[]>() };
  await healthConnect.write(plan.write);
  let removed = 0;
  for (const [type, ids] of plan.remove) {
    await healthConnect.remove(type, ids);
    removed += ids.length;
  }
  return { written: plan.write.length, removed };
}

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

/**
 * Synchronisation Health Connect sans bouton, dans les deux sens : à l'ouverture de l'app et
 * à chaque retour au premier plan, une fois Health Connect connecté dans Sources de données.
 *   1. Lecture : séances, sommeil, FC de repos, VFC, poids, masse grasse, pas (sauf ce que
 *      Tandem a lui-même écrit). Doublons résolus comme proposé par défaut ; import idempotent.
 *   2. Écriture : les saisies Tandem (repas, eau, pesées, séances) absentes de Health Connect.
 * L'état s'affiche dans Sources de données ; « Synchroniser maintenant » reste disponible.
 */
export function useHealthConnectAutoSync() {
  const service = useIntegrationService();
  const profile = useProfile();
  const consents = useConsents();
  const sources = useSources();
  const qc = useQueryClient();
  const running = useRef(false);
  const lastAttempt = useRef(0);

  const healthConsent = profile.data?.healthConsent ?? false;
  const timezone = profile.data?.profile.timezone ?? 'Europe/Paris';
  const integrationConsent =
    consents.data?.find((c) => c.consent_type === 'integration_health_connect')?.granted ?? false;
  const row = sources.data?.find((r) => r.source_type === 'health_connect') ?? null;
  const active = row?.is_active ?? true;
  const lastSyncedAt = row?.last_synced_at ?? null;
  const priorities = row?.metric_priorities ?? null;

  const run = useCallback(async () => {
    if (!healthConnect || !service || running.current) return;
    // Health Connect pas connecté (accord d'intégration) ou déconnecté : rien à faire.
    if (!integrationConsent || !active || !healthConsent) return;
    if (!autoSyncDue(lastAttempt.current)) return;
    running.current = true;
    lastAttempt.current = Date.now();
    useHcAutoSyncStore.setState({ status: 'running', error: null });
    try {
      if ((await healthConnect.status()) !== 'available') {
        useHcAutoSyncStore.setState({ status: 'idle' });
        return;
      }
      const granted = await healthConnect.grantedPermissions();
      let imported = 0;
      if (hcCanSync(granted)) {
        const records = await healthConnect.read(
          syncSinceIso(lastSyncedAt),
          new Date().toISOString(),
          granted,
        );
        const batch = normalizeHealthConnect(records, timezone);
        imported = batchSize(batch);
        if (imported) {
          const plan = await planBatch(service, batch, priorities);
          await sendBatch(service, 'health_connect', plan, batch, {
            timezone,
            label: 'Synchronisation automatique',
          });
        }
      }
      const exported = await exportToHealthConnect(service, timezone);
      const parts = [
        imported ? `${plural(imported, 'donnée lue', 'données lues')}` : null,
        exported.written ? `${plural(exported.written, 'saisie écrite', 'saisies écrites')}` : null,
      ].filter(Boolean);
      useHcAutoSyncStore.setState({
        status: 'done',
        at: new Date().toISOString(),
        summary: parts.length ? parts.join(', ') : 'Rien de nouveau',
        error: null,
      });
      // Tout ce qui dépend des données importées (accueil, synthèses, coachs, progression).
      if (imported) void qc.invalidateQueries();
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      console.warn('Synchronisation Health Connect automatique', message);
      useHcAutoSyncStore.setState({ status: 'error', error: message.slice(0, 200) });
      // Nouvelle tentative au prochain retour dans l'app, sans attendre.
      lastAttempt.current = 0;
    } finally {
      running.current = false;
    }
  }, [service, healthConsent, integrationConsent, active, lastSyncedAt, priorities, timezone, qc]);

  useEffect(() => {
    void run();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void run();
    });
    return () => sub.remove();
  }, [run]);
}
