import { CoachRequestError, sendCoachMessage, type DailyBrief } from '@tandem/api-client';
import {
  briefRefreshDue,
  COACH_BRIEF_COACH,
  briefMaxPerDay,
  HOME_BRIEFS,
  type CoachBrief,
} from '@tandem/domain';
import { Button, Card, Chip, ProvenanceBadge, Text } from '@tandem/ui';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetch as expoFetch } from 'expo/fetch';
import { router } from 'expo-router';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { create } from 'zustand';

import { GradientBadge } from '@/components/Gradient';
import { useAiConsent, useCoachService, coachKeys } from '@/features/coach/hooks';
import { healthConnect } from '@/features/integrations/health-connect';
import { useSources } from '@/features/integrations/hooks';
import { useProfile } from '@/features/profile/hooks';
import { useSportContext } from '@/features/sport/hooks';
import { useSessionStore } from '@/lib/session';

/**
 * Synthèses du jour préparées par les coachs (Accueil) : état de forme et bilan entraînement
 * (coach sportif), bilan alimentation (coach alimentaire). À la première ouverture du jour,
 * l'app les demande une à une ; elle les actualise quand de nouvelles données arrivent
 * (nuit importée de Health Connect, séance, aliment noté), au plus toutes les 2 heures et
 * COACH_BRIEF_MAX_PER_DAY fois par jour (contrôlé aussi par le serveur). Les demandes partent
 * avec le jeton de l'utilisateur : RLS, consentement IA et limites du coach s'appliquent.
 */

const MESSAGES: Record<CoachBrief, string> = {
  form: 'Fais-moi la synthèse de mon état de forme du jour.',
  training: 'Fais-moi le bilan de mon entraînement.',
  nutrition: 'Fais-moi le bilan de mon alimentation.',
  meal: 'Analyse mon dernier repas et dis-moi quoi manger au prochain.',
  session: 'Analyse ma séance.',
};

export const briefLabels: Record<CoachBrief, string> = {
  form: 'État de forme',
  training: 'Bilan entraînement',
  nutrition: 'Bilan alimentation',
  meal: 'Ton coach IA',
  session: 'Bilan de ta séance',
};

/** Attente maximale de la synchronisation Health Connect avant l'état de forme. */
const SYNC_WAIT_MS = 45_000;
/** Une synchronisation récente (moins de 30 min) suffit pour l'état de forme. */
const FRESH_SYNC_MS = 30 * 60_000;
/** Relecture de la dernière donnée arrivée, pour actualiser une synthèse. */
const DATA_POLL_MS = 5 * 60_000;

const briefKeys = {
  day: (date: string) => [...coachKeys.all, 'daily-briefs', date] as const,
  data: (brief: CoachBrief, date: string) => ['brief-data', brief, date] as const,
};

type RunState = { running: CoachBrief | null; failed: Partial<Record<CoachBrief, string>> };
/** Synthèse en cours de préparation (une à la fois) et derniers échecs. */
export const useBriefRun = create<RunState>(() => ({ running: null, failed: {} }));

export function useDailyBriefs() {
  const s = useCoachService();
  const { today, ready } = useSportContext();
  return useQuery({
    queryKey: briefKeys.day(today),
    queryFn: () => s!.listDailyBriefs(today),
    enabled: s !== null && ready,
  });
}

/** Réglage « Synthèses préparées par les coachs » et consentement IA. */
export function useBriefsAllowed() {
  const consent = useAiConsent();
  const profile = useProfile();
  return {
    pending: consent.isPending || profile.isPending,
    consent: consent.granted,
    enabled: profile.data?.preferences.coach_auto_review !== false,
  };
}

/** Une synthèse : demande au coach (nouvelle version), puis relecture des synthèses du jour. */
export function useGenerateBrief() {
  const qc = useQueryClient();
  const session = useSessionStore((st) => st.session);
  const { today } = useSportContext();
  return useCallback(
    async (brief: CoachBrief) => {
      if (!session || useBriefRun.getState().running) return;
      useBriefRun.setState((st) => ({
        running: brief,
        failed: { ...st.failed, [brief]: undefined },
      }));
      const coach = COACH_BRIEF_COACH[brief];
      let failure: string | undefined;
      try {
        await sendCoachMessage({
          supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL as string,
          anonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY as string,
          accessToken: session.access_token,
          request: {
            message: MESSAGES[brief],
            screen: brief === 'meal' ? 'nutrition' : 'accueil',
            automatic: true,
            brief,
          },
          coach,
          onEvent: (e) => {
            if (e.type === 'error') failure = e.message;
          },
          fetch: ((url: string, init: RequestInit) =>
            Platform.OS === 'web'
              ? globalThis.fetch(url, init)
              : expoFetch(url, init as never)) as never,
        });
      } catch (e) {
        // Déjà à jour (autre appareil, limite du jour) : pas une erreur à montrer.
        if (!(e instanceof CoachRequestError && e.code === 'ALREADY_DONE')) {
          failure = e instanceof Error ? e.message : 'Le coach n’a pas pu répondre.';
        }
      } finally {
        useBriefRun.setState((st) => ({
          running: null,
          failed: { ...st.failed, [brief]: failure },
        }));
        await qc.invalidateQueries({ queryKey: briefKeys.day(today) });
        // Coach repas : l'analyse s'affiche avec les questions de la même conversation.
        void qc.invalidateQueries({ queryKey: ['coach', 'messages'] });
        void qc.invalidateQueries({ queryKey: coachKeys.conversations(coach) });
      }
    },
    [session, today, qc],
  );
}

/**
 * Synchronisation Health Connect de l'ouverture terminée (ou inutile) : l'état de forme
 * attend la nuit importée. Sans Health Connect actif sur cet appareil, rien à attendre ;
 * sinon une synchronisation de moins de 30 minutes, ou 45 secondes au plus.
 */
function useHealthSyncSettled(): boolean {
  const sources = useSources();
  const [openedAt] = useState(() => Date.now());
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setWaited(true), SYNC_WAIT_MS);
    return () => clearTimeout(t);
  }, []);
  if (!healthConnect) return true;
  if (sources.isPending) return waited;
  const row = sources.data?.find((r) => r.source_type === 'health_connect');
  if (!row?.is_active) return true;
  const last = row.last_synced_at ? Date.parse(row.last_synced_at) : 0;
  // Synchronisée depuis l'ouverture, ou peu avant.
  return waited || last > openedAt - FRESH_SYNC_MS;
}

/** Dernière donnée utile arrivée pour chaque synthèse (pour l'actualiser). */
function useBriefData(enabled: boolean) {
  const s = useCoachService();
  const { today } = useSportContext();
  const results = useQueries({
    queries: HOME_BRIEFS.map((brief) => ({
      queryKey: briefKeys.data(brief, today),
      queryFn: () => s!.briefDataAt(brief, today),
      enabled: s !== null && enabled,
      refetchInterval: DATA_POLL_MS,
    })),
  });
  return Object.fromEntries(HOME_BRIEFS.map((b, i) => [b, results[i]])) as Record<
    (typeof HOME_BRIEFS)[number],
    (typeof results)[number]
  >;
}

/** Préparation et actualisation automatiques des synthèses (layout de l'app). */
export function useAutoDailyBriefs() {
  const allowed = useBriefsAllowed();
  const briefs = useDailyBriefs();
  const settled = useHealthSyncSettled();
  const active = allowed.consent && allowed.enabled;
  const data = useBriefData(active && briefs.data !== undefined);
  const generate = useGenerateBrief();
  const running = useBriefRun((st) => st.running);
  const failed = useBriefRun((st) => st.failed);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), DATA_POLL_MS);
    return () => clearInterval(t);
  }, []);

  const next = (() => {
    if (!active || !briefs.data || running) return null;
    for (const brief of HOME_BRIEFS) {
      if (failed[brief]) continue;
      if (brief === 'form' && !settled) continue;
      const b = briefs.data.find((x) => x.brief === brief);
      // Aucune version réussie (échec la dernière fois) : nouvelle tentative.
      if (!b || b.versions === 0) return brief;
      const lastDataAt = data[brief].data ?? null;
      if (
        b.message?.status === 'complete' &&
        briefRefreshDue({
          generatedAt: b.message.created_at,
          lastDataAt,
          versions: b.versions,
          now,
        })
      )
        return brief;
    }
    return null;
  })();

  useEffect(() => {
    if (next) void generate(next);
  }, [next, generate]);
}

/** Texte simple pour une carte : sans Markdown (gras, titres, puces). */
export function plainBrief(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/^#+\s*/gm, '')
    .replace(/^\s*[-*•]\s+/gm, '')
    .trim();
}

function updatedAt(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/**
 * Carte d'une synthèse du jour : texte du coach, heure de mise à jour, « En parler » (ouvre la
 * conversation) et « Actualiser ». `children` : chiffres mesurés affichés sous le texte.
 */
export function BriefCard({
  brief,
  variant = 'standard',
  children,
}: {
  brief: CoachBrief;
  variant?: 'standard' | 'recovery';
  children?: ReactNode;
}) {
  const briefs = useDailyBriefs();
  const allowed = useBriefsAllowed();
  const generate = useGenerateBrief();
  const running = useBriefRun((st) => st.running);
  const failure = useBriefRun((st) => st.failed[brief]);
  const b: DailyBrief | undefined = briefs.data?.find((x) => x.brief === brief);
  const message = b?.message?.status === 'complete' ? b.message : null;
  const coach = COACH_BRIEF_COACH[brief];
  const busy = running === brief;
  const chip =
    brief === 'form' ? (
      <Chip label="Forme" variant="recovery" />
    ) : brief === 'training' ? (
      <Chip label="Sport" variant="sport" />
    ) : (
      <Chip label="Nutrition" variant="nutrition" />
    );

  let body: ReactNode;
  if (allowed.pending || briefs.isPending) {
    body = <ActivityIndicator accessibilityLabel={`Chargement : ${briefLabels[brief]}`} />;
  } else if (!allowed.consent) {
    body = (
      <>
        <Text variant="secondary">
          Active le coach IA pour recevoir chaque jour cette synthèse, préparée automatiquement à
          partir de tes données.
        </Text>
        <Button
          label="Activer le coach IA"
          variant="outline"
          size={36}
          onPress={() => router.push('/profil/donnees')}
        />
      </>
    );
  } else if (!allowed.enabled && !message) {
    body = (
      <Text variant="secondary">
        Synthèses automatiques désactivées (Profil, Paramètres, Rappels).
      </Text>
    );
  } else if (message) {
    body = <Text variant="body">{plainBrief(message.content)}</Text>;
  } else if (busy || !failure) {
    body = (
      <View className="flex-row items-center gap-s8">
        <ActivityIndicator accessibilityLabel={`${briefLabels[brief]} en préparation`} />
        <Text variant="secondary">Ton coach prépare ta synthèse…</Text>
      </View>
    );
  } else {
    body = <Text variant="secondary">{failure}</Text>;
  }

  // Relance à la main (demande de Remi du 08/12/2026) : toujours proposée à côté de « En
  // parler », jusqu'à la limite du jour (relances comprises, contrôlée aussi par le serveur).
  const atLimit = (b?.versions ?? 0) >= briefMaxPerDay(brief);
  const othersRunning = running !== null && !busy;

  return (
    <Card variant={variant} className="flex-1 gap-s12">
      {/* En-tête « Immersif » : pastille en dégradé, titre et domaine (09/12/2026). */}
      <View className="flex-row items-center gap-s12">
        <GradientBadge
          name={brief === 'form' ? 'recovery' : brief === 'training' ? 'sky' : 'nutrition'}
          icon={brief === 'form' ? 'recuperation' : brief === 'training' ? 'sport' : 'meal'}
          size={44}
        />
        <Text variant="card-title" accessibilityRole="header" className="flex-1">
          {briefLabels[brief]}
        </Text>
        {chip}
      </View>
      {body}
      {message && busy ? (
        <View className="flex-row items-center gap-s8">
          <ActivityIndicator accessibilityLabel="Actualisation en cours" />
          <Text variant="caption">Ton coach refait son analyse avec tes dernières données…</Text>
        </View>
      ) : null}
      {children}
      {message ? (
        <View className="flex-row flex-wrap items-center gap-s8">
          <ProvenanceBadge kind="computed" source={`coach IA · ${updatedAt(message.created_at)}`} />
        </View>
      ) : null}
      {allowed.consent ? (
        <View className="gap-s4">
          <View className="flex-row flex-wrap gap-s8">
            {b ? (
              <Button
                label="En parler"
                variant={coach === 'sport' ? 'sport' : 'nutrition'}
                size={36}
                onPress={() =>
                  router.push({
                    pathname: '/coach',
                    params: { coach, conversation: b.conversation.id },
                  })
                }
              />
            ) : null}
            <Button
              label={failure && !message ? 'Réessayer' : 'Relancer l’analyse'}
              variant="outline"
              size={36}
              loading={busy}
              disabled={atLimit || othersRunning}
              accessibilityHint="Ton coach refait son analyse avec tes dernières données."
              onPress={() => void generate(brief)}
            />
          </View>
          {atLimit ? (
            <Text variant="caption">Relances du jour épuisées : nouvelle analyse demain.</Text>
          ) : othersRunning ? (
            <Text variant="caption">
              Une autre analyse est en cours, relance possible juste après.
            </Text>
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}
