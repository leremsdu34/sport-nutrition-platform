import { batchSize, HC_REQUIRED_RECORD_TYPES, normalizeHealthConnect } from '@tandem/integrations';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { useConsents, useProfile } from '@/features/profile/hooks';

import { healthConnect } from './health-connect';
import { planBatch, sendBatch, useIntegrationService, useSources } from './hooks';

/** Première synchronisation : 30 jours ; ensuite depuis la dernière, moins 2 jours de recouvrement. */
export const FIRST_SYNC_DAYS = 30;
export const OVERLAP_DAYS = 2;
/** Pas plus d'une synchronisation automatique toutes les 30 minutes. */
const MIN_INTERVAL_MS = 30 * 60_000;
const DAY_MS = 86_400_000;

/** Début de la lecture : dernière synchronisation moins le recouvrement, sinon 30 jours. */
export function syncSinceIso(lastSyncedAt: string | null | undefined, now = Date.now()): string {
  return lastSyncedAt
    ? new Date(Date.parse(lastSyncedAt) - OVERLAP_DAYS * DAY_MS).toISOString()
    : new Date(now - FIRST_SYNC_DAYS * DAY_MS).toISOString();
}

/** Synchronisation automatique due : jamais faite, ou la dernière date de plus de 30 minutes. */
export function autoSyncDue(lastSyncedAt: string | null | undefined, lastAttempt: number, now = Date.now()) {
  const last = Math.max(lastSyncedAt ? Date.parse(lastSyncedAt) : 0, lastAttempt);
  return now - last >= MIN_INTERVAL_MS;
}

/**
 * Synchronisation Health Connect sans bouton : à l'ouverture de l'app et à chaque retour au
 * premier plan (au plus toutes les 30 minutes), une fois Health Connect connecté dans
 * Sources de données (accord santé, accord d'intégration, autorisation des séances).
 * Les doublons sont résolus comme proposé par défaut dans l'aperçu ; l'import est idempotent.
 * Les erreurs restent silencieuses : « Synchroniser maintenant » reste disponible.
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

  const run = useCallback(async () => {
    if (!healthConnect || !service || running.current) return;
    if (!healthConsent || !integrationConsent || !row?.is_active) return;
    if (!autoSyncDue(row.last_synced_at, lastAttempt.current)) return;
    running.current = true;
    lastAttempt.current = Date.now();
    try {
      if ((await healthConnect.status()) !== 'available') return;
      const granted = await healthConnect.grantedPermissions();
      if (!granted.some((g) => HC_REQUIRED_RECORD_TYPES.includes(g))) return;
      const records = await healthConnect.read(syncSinceIso(row.last_synced_at), new Date().toISOString(), granted);
      const batch = normalizeHealthConnect(records, timezone);
      if (!batchSize(batch)) return;
      const plan = await planBatch(service, batch, row.metric_priorities);
      await sendBatch(service, 'health_connect', plan, batch, { timezone, label: 'Synchronisation automatique' });
      for (const key of [['integrations'], ['sport'], ['recovery'], ['profile'], ['body']]) {
        void qc.invalidateQueries({ queryKey: key });
      }
    } catch (e) {
      console.warn('Synchronisation Health Connect automatique', e instanceof Error ? e.message : e);
    } finally {
      running.current = false;
    }
  }, [service, healthConsent, integrationConsent, row, timezone, qc]);

  useEffect(() => {
    void run();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void run();
    });
    return () => sub.remove();
  }, [run]);
}
