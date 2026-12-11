import { CoachRequestError, sendCoachMessage, type DailyBrief } from '@tandem/api-client';
import {
  COACH_BRIEF_COACH,
  briefMaxPerDay,
  splitDayBrief,
  type CoachBrief,
  type DayBriefSection,
} from '@tandem/domain';
import {
  Button,
  Card,
  Chip,
  ProvenanceBadge,
  Text,
  type GradientName,
  type IconName,
} from '@tandem/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { fetch as expoFetch } from 'expo/fetch';
import { router } from 'expo-router';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { create } from 'zustand';

import { GradientBadge } from '@/components/Gradient';
import { CoachText } from '@/features/coach/CoachInlineChat';
import { useAiConsent, useCoachService, coachKeys } from '@/features/coach/hooks';
import { healthConnect } from '@/features/integrations/health-connect';
import { useSources } from '@/features/integrations/hooks';
import { useProfile } from '@/features/profile/hooks';
import { useSportContext } from '@/features/sport/hooks';
import { useSessionStore } from '@/lib/session';

/**
 * Bilan du jour (Accueil), demande de Remi du 11/12/2026 : UN seul bilan par jour (forme,
 * entraînement, alimentation), fait par le coach unique à la première ouverture du jour,
 * une fois la nuit importée de Health Connect. Les trois cartes de l'Accueil en affichent
 * chacune une partie : aucune nouvelle demande au coach, ni à l'ouverture ni quand des
 * données arrivent. « Refaire le bilan » en demande une nouvelle version (deux au plus par
 * jour, contrôlé aussi par le serveur). Les demandes partent avec le jeton de l'utilisateur :
 * RLS, consentement IA et limites du coach s'appliquent.
 */

const MESSAGES: Record<CoachBrief, string> = {
  day: 'Fais-moi le bilan du jour : forme, entraînement et alimentation.',
  form: 'Fais-moi la synthèse de mon état de forme du jour.',
  training: 'Fais-moi le bilan de mon entraînement.',
  nutrition: 'Fais-moi le bilan de mon alimentation.',
  meal: 'Analyse mon dernier repas et dis-moi quoi manger au prochain.',
};

/** Titre des cartes de l'Accueil, une par partie du bilan du jour. */
export const sectionLabels: Record<DayBriefSection, string> = {
  form: 'État de forme',
  training: 'Bilan entraînement',
  nutrition: 'Bilan alimentation',
};

/** Attente maximale de la synchronisation Health Connect avant le bilan du jour. */
const SYNC_WAIT_MS = 45_000;
/** Une synchronisation récente (moins de 30 min) suffit pour le bilan du jour. */
const FRESH_SYNC_MS = 30 * 60_000;

const briefKeys = {
  day: (date: string) => [...coachKeys.all, 'daily-briefs', date] as const,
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

/** Bilan du jour (dernière version réussie), découpé en ses trois parties. */
export function useDayBrief() {
  const briefs = useDailyBriefs();
  const b: DailyBrief | undefined = briefs.data?.find((x) => x.brief === 'day');
  const message = b?.message?.status === 'complete' ? b.message : null;
  return {
    isPending: briefs.isPending,
    brief: b,
    message,
    sections: message ? splitDayBrief(message.content) : null,
  };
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
        void qc.invalidateQueries({ queryKey: coachKeys.usage });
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

/** Bilan du jour fait automatiquement, une fois, à la première ouverture (layout de l'app). */
export function useAutoDailyBriefs() {
  const allowed = useBriefsAllowed();
  const briefs = useDailyBriefs();
  const settled = useHealthSyncSettled();
  const generate = useGenerateBrief();
  const running = useBriefRun((st) => st.running);
  const failed = useBriefRun((st) => st.failed.day);
  const b = briefs.data?.find((x) => x.brief === 'day');
  // Aucune version réussie aujourd'hui (ou échec la dernière fois, retenté à la prochaine
  // ouverture de l'app) : le bilan est demandé ; jamais d'actualisation automatique.
  const due =
    allowed.consent &&
    allowed.enabled &&
    briefs.data !== undefined &&
    settled &&
    !running &&
    !failed &&
    (!b || b.versions === 0);
  useEffect(() => {
    if (due) void generate('day');
  }, [due, generate]);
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

const SECTION_STYLE: Record<
  DayBriefSection,
  { gradient: GradientName; icon: IconName; chip: ReactNode }
> = {
  form: {
    gradient: 'recovery',
    icon: 'recuperation',
    chip: <Chip label="Forme" variant="recovery" />,
  },
  training: { gradient: 'sky', icon: 'sport', chip: <Chip label="Sport" variant="sport" /> },
  nutrition: {
    gradient: 'nutrition',
    icon: 'meal',
    chip: <Chip label="Nutrition" variant="nutrition" />,
  },
};

/**
 * Carte d'une partie du bilan du jour (Accueil) : le texte du coach pour cette partie, l'heure
 * du bilan, « En parler » (ouvre la conversation du bilan) et « Refaire le bilan ».
 * `children` : chiffres mesurés affichés sous le texte. `verdict` : la phrase d'ouverture du
 * bilan, montrée sur la première carte.
 */
export function DayBriefCard({
  section,
  variant = 'standard',
  verdict = false,
  children,
}: {
  section: DayBriefSection;
  variant?: 'standard' | 'recovery';
  verdict?: boolean;
  children?: ReactNode;
}) {
  const day = useDayBrief();
  const allowed = useBriefsAllowed();
  const generate = useGenerateBrief();
  const running = useBriefRun((st) => st.running);
  const failure = useBriefRun((st) => st.failed.day);
  const { message, sections, brief: b } = day;
  const busy = running === 'day';
  const style = SECTION_STYLE[section];
  const text = sections?.[section] ?? '';

  let body: ReactNode;
  if (allowed.pending || day.isPending) {
    body = <ActivityIndicator accessibilityLabel={`Chargement : ${sectionLabels[section]}`} />;
  } else if (!allowed.consent) {
    body = (
      <>
        <Text variant="secondary">
          Active le coach IA pour recevoir chaque jour ton bilan, préparé automatiquement à partir
          de tes données.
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
      <Text variant="secondary">Bilan automatique désactivé (Profil, Paramètres, Rappels).</Text>
    );
  } else if (message) {
    body = (
      <>
        {verdict && sections?.intro ? (
          <Text variant="body" className="font-semibold">
            {plainBrief(sections.intro)}
          </Text>
        ) : null}
        {text ? (
          <CoachText text={text} />
        ) : (
          <Text variant="secondary">Rien de particulier dans ton bilan du jour sur ce point.</Text>
        )}
      </>
    );
  } else if (busy || !failure) {
    body = (
      <View className="flex-row items-center gap-s8">
        <ActivityIndicator accessibilityLabel="Bilan du jour en préparation" />
        <Text variant="secondary">Ton coach prépare ton bilan du jour…</Text>
      </View>
    );
  } else {
    body = <Text variant="secondary">{failure}</Text>;
  }

  const atLimit = (b?.versions ?? 0) >= briefMaxPerDay('day');
  const othersRunning = running !== null && !busy;

  return (
    <Card variant={variant} className="gap-s12 md:flex-1">
      {/* En-tête « Immersif » : pastille en dégradé, titre et domaine (09/12/2026). */}
      <View className="flex-row items-center gap-s12">
        <GradientBadge name={style.gradient} icon={style.icon} size={44} />
        <Text variant="card-title" accessibilityRole="header" className="flex-1">
          {sectionLabels[section]}
        </Text>
        {style.chip}
      </View>
      {body}
      {message && busy ? (
        <View className="flex-row items-center gap-s8">
          <ActivityIndicator accessibilityLabel="Nouveau bilan en cours" />
          <Text variant="caption">Ton coach refait ton bilan avec tes dernières données…</Text>
        </View>
      ) : null}
      {children}
      {message ? (
        <View className="flex-row flex-wrap items-center gap-s8">
          <ProvenanceBadge
            kind="computed"
            source={`bilan du jour · coach IA · ${updatedAt(message.created_at)}`}
          />
        </View>
      ) : null}
      {allowed.consent ? (
        <View className="gap-s4">
          <View className="flex-row flex-wrap gap-s8">
            {b ? (
              <Button
                label="En parler"
                variant={section === 'nutrition' ? 'nutrition' : 'sport'}
                size={36}
                onPress={() =>
                  router.push({
                    pathname: '/coach',
                    params: { coach: 'global', conversation: b.conversation.id },
                  })
                }
              />
            ) : null}
            <Button
              label={failure && !message ? 'Réessayer' : 'Refaire le bilan'}
              variant="outline"
              size={36}
              loading={busy}
              disabled={atLimit || othersRunning}
              accessibilityHint="Ton coach refait ton bilan du jour avec tes dernières données."
              onPress={() => void generate('day')}
            />
          </View>
          {atLimit ? (
            <Text variant="caption">Bilans du jour épuisés : nouveau bilan demain.</Text>
          ) : othersRunning ? (
            <Text variant="caption">Une autre analyse est en cours, réessaie juste après.</Text>
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}
