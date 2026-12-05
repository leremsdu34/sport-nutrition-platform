import {
  createIntegrationService,
  type ImportResult,
  type IntegrationService,
} from '@tandem/api-client';
import type { ImportAction, ImportSource, NormalizedBatch, SourceType } from '@tandem/domain';
import {
  batchSize,
  parsePriorities,
  planActivityImport,
  toImportPayload,
  type ActivityPlanItem,
} from '@tandem/integrations';
import type { ImportPayload } from '@tandem/validation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';

import { useSessionStore } from '@/lib/session';
import { supabase } from '@/lib/supabase';

export const integrationKeys = {
  all: ['integrations'] as const,
  sources: ['integrations', 'sources'] as const,
  batches: ['integrations', 'batches'] as const,
  links: (activityId: string) => ['integrations', 'links', activityId] as const,
  sleep: (from: string, to: string) => ['integrations', 'sleep', from, to] as const,
};

export function useIntegrationService(): IntegrationService | null {
  const userId = useSessionStore((s) => s.session?.user.id);
  return useMemo(() => (supabase && userId ? createIntegrationService(supabase) : null), [userId]);
}

export function useSources() {
  const s = useIntegrationService();
  return useQuery({
    queryKey: integrationKeys.sources,
    queryFn: () => s!.listSources(),
    enabled: s !== null,
  });
}

export function useBatches() {
  const s = useIntegrationService();
  return useQuery({
    queryKey: integrationKeys.batches,
    queryFn: () => s!.listBatches(),
    enabled: s !== null,
  });
}

export function useActivityImports(activityId: string) {
  const s = useIntegrationService();
  return useQuery({
    queryKey: integrationKeys.links(activityId),
    queryFn: () => s!.listActivityImports(activityId),
    enabled: s !== null,
  });
}

/** Nuits mesurées (vide sans consentement santé). */
export function useSleepRecords(from: string, to: string, enabled: boolean) {
  const s = useIntegrationService();
  return useQuery({
    queryKey: integrationKeys.sleep(from, to),
    queryFn: () => s!.listSleep(from, to),
    enabled: s !== null && enabled,
  });
}

/** Mutation d'intégration : invalide aussi le sport, la récupération et le profil (poids). */
export function useIntegrationMutation<TInput, TOut = unknown>(
  run: (s: IntegrationService, input: TInput) => Promise<TOut>,
) {
  const service = useIntegrationService();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: TInput) => {
      if (!service) throw new Error('Session absente');
      return run(service, input);
    },
    onSettled: () => invalidateImported(qc),
  });
}

function invalidateImported(qc: ReturnType<typeof useQueryClient>) {
  for (const key of [['integrations'], ['sport'], ['recovery'], ['profile'], ['body']]) {
    void qc.invalidateQueries({ queryKey: key });
  }
}

/** Découpe un lot pour respecter les limites de la RPC (500 activités, 400 nuits…). */
export function chunkPayload(p: ImportPayload, size = 300): ImportPayload[] {
  const n = Math.max(
    1,
    Math.ceil(
      Math.max(p.activities.length, p.sleep.length, p.daily.length, p.weights.length) / size,
    ),
  );
  return Array.from({ length: n }, (_, i) => ({
    activities: p.activities.slice(i * size, (i + 1) * size),
    sleep: p.sleep.slice(i * size, (i + 1) * size),
    daily: p.daily.slice(i * size, (i + 1) * size),
    weights: p.weights.slice(i * size, (i + 1) * size),
  }));
}

export type ImportFlowState =
  | { step: 'idle' }
  | { step: 'working'; message: string }
  | {
      step: 'preview';
      source: ImportSource;
      label: string | null;
      batch: NormalizedBatch;
      plan: ActivityPlanItem[];
    }
  | {
      step: 'done';
      source: ImportSource;
      result: ImportResult;
      rejected: NormalizedBatch['rejected'];
    }
  | { step: 'error'; message: string };

const DAY_MS = 86_400_000;
const KNOWN_SOURCES: SourceType[] = ['file_import', 'health_connect', 'healthkit', 'manual'];

/** Plan de doublons proposé pour les séances d'un lot (rien n'est enregistré). */
export async function planBatch(
  service: IntegrationService,
  batch: NormalizedBatch,
  metricPriorities: unknown,
): Promise<ActivityPlanItem[]> {
  if (!batch.activities.length) return [];
  const starts = batch.activities.map((a) => Date.parse(a.startedAt));
  const ends = batch.activities.map((a) => Date.parse(a.startedAt) + a.durationS * 1000);
  const ctx = await service.dedupContext(
    new Date(Math.min(...starts) - DAY_MS).toISOString(),
    new Date(Math.max(...ends) + DAY_MS).toISOString(),
  );
  return planActivityImport(
    batch.activities,
    ctx.existing,
    ctx.known,
    parsePriorities(metricPriorities, KNOWN_SOURCES),
  );
}

/** Envoie un lot par morceaux et additionne les résultats. */
export async function sendBatch(
  service: IntegrationService,
  source: ImportSource,
  plan: readonly ActivityPlanItem[],
  batch: NormalizedBatch,
  opts: { timezone: string; label: string | null },
): Promise<ImportResult> {
  const total: ImportResult = {
    batch_id: '',
    created: 0,
    merged: 0,
    ignored: 0,
    known: plan.filter((p) => p.action === 'known').length,
    sleep: 0,
    daily: 0,
    weights: 0,
    skipped_health: 0,
  };
  for (const part of chunkPayload(toImportPayload([...plan], batch))) {
    const r = await service.importBatch(source, part, opts);
    total.batch_id ||= r.batch_id;
    for (const k of [
      'created',
      'merged',
      'ignored',
      'known',
      'sleep',
      'daily',
      'weights',
      'skipped_health',
    ] as const) {
      total[k] += r[k];
    }
  }
  return total;
}

/**
 * Parcours d'import commun (fichiers, Health Connect, plus tard Apple Santé) :
 * lot normalisé → plan de doublons proposé → choix de l'utilisateur → envoi.
 * Rien n'est enregistré avant la confirmation.
 */
export function useImportFlow(timezone: string, metricPriorities: unknown) {
  const service = useIntegrationService();
  const qc = useQueryClient();
  const [state, setState] = useState<ImportFlowState>({ step: 'idle' });

  const prepare = useCallback(
    async (source: ImportSource, batch: NormalizedBatch, label: string | null) => {
      if (!service) return;
      try {
        if (batch.activities.length)
          setState({ step: 'working', message: 'Recherche des doublons…' });
        const plan = await planBatch(service, batch, metricPriorities);
        if (!batchSize(batch) && !batch.rejected.length) {
          setState({ step: 'error', message: 'Rien à importer pour cette période.' });
          return;
        }
        setState({ step: 'preview', source, label, batch, plan });
      } catch {
        setState({ step: 'error', message: 'La préparation de l’import a échoué. Réessaie.' });
      }
    },
    [service, metricPriorities],
  );

  const setAction = useCallback((index: number, action: ImportAction) => {
    setState((s) => {
      if (s.step !== 'preview') return s;
      const plan = s.plan.map((p, i) => (i === index ? { ...p, action } : p));
      return { ...s, plan };
    });
  }, []);

  const confirm = useCallback(async () => {
    if (!service || state.step !== 'preview') return;
    const { source, label, batch, plan } = state;
    setState({ step: 'working', message: 'Import en cours…' });
    try {
      const total = await sendBatch(service, source, plan, batch, { timezone, label });
      invalidateImported(qc);
      setState({ step: 'done', source, result: total, rejected: batch.rejected });
      return total;
    } catch (e) {
      const msg = (e as { message?: string }).message ?? '';
      setState({
        step: 'error',
        message: /consentement/.test(msg)
          ? 'Import refusé : ton accord pour cette source ou pour les données de santé est nécessaire.'
          : 'L’import a échoué. Réessaie : ce qui a déjà été enregistré ne sera pas importé deux fois.',
      });
    }
  }, [service, state, timezone, qc]);

  const reset = useCallback(() => setState({ step: 'idle' }), []);
  const fail = useCallback((message: string) => setState({ step: 'error', message }), []);
  const working = useCallback((message: string) => setState({ step: 'working', message }), []);

  return { state, prepare, setAction, confirm, reset, fail, working };
}
