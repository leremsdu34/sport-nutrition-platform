import {
  CoachRequestError,
  sendCoachMessage,
  type ActivityRow,
  type SessionAnalysis,
} from '@tandem/api-client';
import { addDays, SESSION_ANALYSIS_MAX_PER_SESSION, sessionAnalysisDue } from '@tandem/domain';
import { Button, Card, Chip, ProvenanceBadge, Text } from '@tandem/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { fetch as expoFetch } from 'expo/fetch';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { create } from 'zustand';

import { GradientBadge } from '@/components/Gradient';
import { CoachInlineChat, CoachText, coachTextLines } from '@/features/coach/CoachInlineChat';
import { useBriefsAllowed } from '@/features/coach/dailyBriefs';
import { coachKeys, useCoachChat, useCoachService } from '@/features/coach/hooks';
import { sportKeys, useSportContext, useTrainingService } from '@/features/sport/hooks';
import { sportLabels } from '@/features/sport/labels';
import { useSessionStore } from '@/lib/session';

/**
 * Bilan après chaque séance enregistrée (demande de Remi du 11/12/2026) : dès qu'une séance est
 * saisie ou importée de la montre, l'app demande au coach entraînement son analyse
 * « d'entraîneur » (comparaison datée avec la séance semblable, fait marquant, point à
 * surveiller, suite et repas de récupération). Une analyse par séance, après une courte pause
 * (le temps de noter l'effort ou que la fréquence cardiaque arrive), plus une relance à la main ;
 * 6 au plus par jour (contrôlé aussi par le serveur). Elle s'affiche sur la fiche de la séance,
 * où l'on échange avec le coach, et en tête de l'écran Sport pour la dernière séance.
 */

const MESSAGE = 'Analyse ma séance.';
/** Relecture des séances récentes (séance importée par la montre en arrière-plan). */
const POLL_MS = 5 * 60_000;

export const sessionAnalysisKeys = {
  of: (ids: readonly string[]) => [...coachKeys.all, 'session-analyses', ...ids] as const,
};

type RunState = { running: string | null; failed: Record<string, string | undefined> };
/** Séance en cours d'analyse (une à la fois) et derniers échecs, par séance. */
export const useSessionRun = create<RunState>(() => ({ running: null, failed: {} }));

export function useSessionAnalyses(activityIds: readonly string[]) {
  const s = useCoachService();
  const ids = useMemo(() => [...activityIds].sort(), [activityIds]);
  return useQuery({
    queryKey: sessionAnalysisKeys.of(ids),
    queryFn: () => s!.listSessionAnalyses(ids),
    enabled: s !== null && ids.length > 0,
  });
}

/** Demande l'analyse d'une séance au coach entraînement, puis relit les analyses. */
export function useGenerateSessionAnalysis() {
  const qc = useQueryClient();
  const session = useSessionStore((st) => st.session);
  return useCallback(
    async (activityId: string) => {
      if (!session || useSessionRun.getState().running) return;
      useSessionRun.setState((st) => ({
        running: activityId,
        failed: { ...st.failed, [activityId]: undefined },
      }));
      let failure: string | undefined;
      try {
        await sendCoachMessage({
          supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL as string,
          anonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY as string,
          accessToken: session.access_token,
          request: {
            message: MESSAGE,
            screen: 'sport',
            automatic: true,
            brief: 'session',
            activity_id: activityId,
          },
          coach: 'sport',
          onEvent: (e) => {
            if (e.type === 'error') failure = e.message;
          },
          fetch: ((url: string, init: RequestInit) =>
            Platform.OS === 'web'
              ? globalThis.fetch(url, init)
              : expoFetch(url, init as never)) as never,
        });
      } catch (e) {
        // Déjà analysée (autre appareil) ou limite atteinte : rien à montrer.
        if (!(e instanceof CoachRequestError && e.code === 'ALREADY_DONE')) {
          failure = e instanceof Error ? e.message : 'Le coach n’a pas pu répondre.';
        } else {
          failure = 'Analyses du jour épuisées : nouvelle analyse possible demain.';
        }
      } finally {
        useSessionRun.setState((st) => ({
          running: null,
          failed: { ...st.failed, [activityId]: failure },
        }));
        await qc.invalidateQueries({ queryKey: [...coachKeys.all, 'session-analyses'] });
        void qc.invalidateQueries({ queryKey: ['coach', 'messages'] });
      }
    },
    [session, qc],
  );
}

/**
 * Analyse automatique des séances récentes (layout de l'app) : séance d'hier ou d'aujourd'hui,
 * enregistrée depuis moins de 36 heures, jamais analysée, après la pause qui suit son
 * enregistrement. Respecte le réglage des bilans automatiques et le consentement IA.
 */
export function useAutoSessionAnalyses() {
  const allowed = useBriefsAllowed();
  const active = allowed.consent && allowed.enabled;
  const { today, ready } = useSportContext();
  const training = useTrainingService();
  const filter = useMemo(() => ({ from: addDays(today, -1), to: today }), [today]);
  const recent = useQuery({
    queryKey: sportKeys.activities(filter),
    queryFn: () => training!.listActivities(filter),
    enabled: training !== null && ready && active,
    refetchInterval: POLL_MS,
  });
  const ids = useMemo(() => (recent.data ?? []).map((a) => a.id), [recent.data]);
  const analyses = useSessionAnalyses(ids);
  const generate = useGenerateSessionAnalysis();
  const running = useSessionRun((st) => st.running);
  const failed = useSessionRun((st) => st.failed);
  const [now, setNow] = useState(() => Date.now());

  // Réveil à la fin de la pause qui suit la dernière séance enregistrée ou modifiée.
  const lastUpdate = (recent.data ?? []).reduce<string | null>(
    (m, a) => (!m || a.updated_at > m ? a.updated_at : m),
    null,
  );
  useEffect(() => {
    if (!lastUpdate) return;
    const wait = Date.parse(lastUpdate) + 61_000 - Date.now();
    if (wait <= 0) return;
    const t = setTimeout(() => setNow(Date.now()), wait);
    return () => clearTimeout(t);
  }, [lastUpdate]);

  const next =
    active && !running && analyses.data
      ? (recent.data ?? [])
          .slice()
          .reverse()
          .find(
            (a) =>
              !failed[a.id] &&
              sessionAnalysisDue({
                activity: a,
                attempts: analyses.data?.[a.id]?.attempts ?? 0,
                today,
                now,
              }),
          )
      : undefined;
  useEffect(() => {
    if (next) void generate(next.id);
  }, [next, generate]);
}

function hhmm(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function Header({ subtitle }: { subtitle?: string | null }) {
  return (
    <View className="flex-row items-center gap-s12">
      <GradientBadge name="sky" icon="sport" size={44} />
      <View className="flex-1">
        <Text variant="card-title" accessibilityRole="header">
          Bilan de ta séance
        </Text>
        {subtitle ? <Text variant="caption">{subtitle}</Text> : null}
      </View>
      <Chip label="Coach" variant="sport" />
    </View>
  );
}

/** Premier paragraphe de l'analyse (le bilan en une phrase), pour l'écran Sport. */
export function analysisSummary(text: string): string {
  const first = coachTextLines(text)[0]?.text ?? '';
  return first.length > 280 ? `${first.slice(0, 277)}…` : first;
}

const QUICK_QUESTIONS = [
  'Que manger pour bien récupérer ?',
  'Qu’est-ce que je dois changer à la prochaine séance ?',
] as const;

/**
 * Fiche d'une séance : son analyse par le coach, la relance et l'échange avec le coach sur
 * cette séance (dans la carte même).
 */
export function SessionAnalysisCard({ activity }: { activity: ActivityRow }) {
  const allowed = useBriefsAllowed();
  if (allowed.pending)
    return (
      <Card className="gap-s12">
        <Header />
        <ActivityIndicator accessibilityLabel="Chargement du coach" />
      </Card>
    );
  if (!allowed.consent)
    return (
      <Card className="gap-s12">
        <Header />
        <Text variant="secondary">
          Active le coach IA : après chaque séance, il l’analyse comme un entraîneur, la compare à
          tes séances semblables et te dit quoi garder, quoi ajuster et quoi manger pour récupérer.
        </Text>
        <Button
          label="Activer le coach IA"
          variant="outline"
          size={36}
          onPress={() => router.push('/profil/donnees')}
        />
      </Card>
    );
  return <SessionAnalysisBody activity={activity} />;
}

function SessionAnalysisBody({ activity }: { activity: ActivityRow }) {
  const { today } = useSportContext();
  const analyses = useSessionAnalyses([activity.id]);
  const a: SessionAnalysis | undefined = analyses.data?.[activity.id];
  const generate = useGenerateSessionAnalysis();
  const running = useSessionRun((st) => st.running);
  const failure = useSessionRun((st) => st.failed[activity.id]);
  const busy = running === activity.id;
  const analysis = a?.message.status === 'complete' ? a.message : null;
  const conversationId = a?.conversationId ?? null;
  const chat = useCoachChat('sport', conversationId);
  useEffect(() => {
    if (conversationId && chat.conversationId !== conversationId && !chat.busy)
      chat.open(conversationId);
  }, [conversationId, chat]);

  const tooOld = activity.local_date < addDays(today, -60);
  const canRun =
    !busy &&
    running === null &&
    !chat.busy &&
    (a?.versions ?? 0) < SESSION_ANALYSIS_MAX_PER_SESSION;

  let body;
  if (analysis) {
    body = <CoachText text={analysis.content} />;
  } else if (busy) {
    body = (
      <View className="flex-row items-center gap-s8" accessibilityLiveRegion="polite">
        <ActivityIndicator accessibilityLabel="Analyse en préparation" />
        <Text variant="secondary">Ton coach analyse ta séance et la compare aux précédentes…</Text>
      </View>
    );
  } else if (analyses.isPending) {
    body = <ActivityIndicator accessibilityLabel="Chargement de l’analyse" />;
  } else if (failure || a) {
    body = (
      <Text variant="secondary">{failure ?? 'L’analyse n’a pas abouti. Tu peux la relancer.'}</Text>
    );
  } else {
    body = (
      <Text variant="secondary">
        {tooOld
          ? 'Séance trop ancienne pour être analysée par le coach.'
          : 'Ton coach peut analyser cette séance : comparaison avec tes séances semblables, point à surveiller, suite et repas de récupération.'}
      </Text>
    );
  }

  return (
    <Card className="gap-s12" accessibilityLabel="Bilan de ta séance par le coach">
      <Header />
      {body}
      {analysis && busy ? (
        <View className="flex-row items-center gap-s8" accessibilityLiveRegion="polite">
          <ActivityIndicator accessibilityLabel="Nouvelle analyse en cours" />
          <Text variant="caption">Ton coach refait son analyse avec les dernières données…</Text>
        </View>
      ) : null}
      {analysis ? (
        <View className="flex-row flex-wrap items-center gap-s8">
          <ProvenanceBadge
            kind="computed"
            source={`coach IA · ${hhmm(analysis.created_at)} · chiffres du moteur`}
          />
        </View>
      ) : null}
      {conversationId ? (
        <CoachInlineChat
          chat={chat}
          conversationId={conversationId}
          since={analysis?.created_at ?? null}
          quickQuestions={QUICK_QUESTIONS}
          placeholder="Ma FC était-elle trop haute ?"
          send={(q, docs) => chat.send(q, null, 'sport', docs)}
          variant="sport"
          footer={
            canRun && !tooOld ? (
              <Button
                label={analysis ? 'Relancer l’analyse' : 'Réessayer'}
                variant="outline"
                size={36}
                accessibilityHint="Ton coach refait l’analyse avec les données ajoutées depuis (effort, notes, fréquence cardiaque)."
                onPress={() => void generate(activity.id)}
              />
            ) : null
          }
        />
      ) : canRun && !tooOld ? (
        <Button
          label="Analyser cette séance"
          variant="sport"
          size={36}
          onPress={() => void generate(activity.id)}
        />
      ) : null}
    </Card>
  );
}

/**
 * Écran Sport : bilan de la dernière séance d'hier ou d'aujourd'hui (le bilan en une phrase),
 * avec l'accès à l'analyse complète et à l'échange sur la fiche de la séance.
 */
export function LatestSessionAnalysis() {
  const allowed = useBriefsAllowed();
  const { today, ready } = useSportContext();
  const training = useTrainingService();
  const filter = useMemo(() => ({ from: addDays(today, -1), to: today }), [today]);
  const recent = useQuery({
    queryKey: sportKeys.activities(filter),
    queryFn: () => training!.listActivities(filter),
    enabled: training !== null && ready && allowed.consent,
  });
  const ids = useMemo(() => (recent.data ?? []).map((a) => a.id), [recent.data]);
  const analyses = useSessionAnalyses(ids);
  const running = useSessionRun((st) => st.running);
  if (!allowed.consent || !recent.data || !analyses.data) return null;
  // Dernière séance analysée ou en cours d'analyse (activités triées de la plus récente).
  const activity = recent.data.find((x) => x.id === running || analyses.data[x.id]);
  if (!activity) return null;
  const a = analyses.data[activity.id];
  const analysis = a?.message.status === 'complete' ? a.message : null;
  const label = `${activity.title ?? sportLabels[activity.sport]} · ${
    activity.local_date === today ? 'aujourd’hui' : 'hier'
  }`;
  const open = () => router.push({ pathname: '/sport/activite/[id]', params: { id: activity.id } });

  return (
    <Card className="gap-s12" accessibilityLabel="Bilan de ta dernière séance">
      <Header subtitle={label} />
      {analysis ? (
        <Text variant="body">{analysisSummary(analysis.content)}</Text>
      ) : running === activity.id ? (
        <View className="flex-row items-center gap-s8" accessibilityLiveRegion="polite">
          <ActivityIndicator accessibilityLabel="Analyse en préparation" />
          <Text variant="secondary">Ton coach analyse ta séance…</Text>
        </View>
      ) : (
        <Text variant="secondary">L’analyse n’a pas abouti : relance-la depuis la séance.</Text>
      )}
      <Button
        label={analysis ? 'Lire l’analyse et en parler' : 'Ouvrir la séance'}
        variant="sport"
        size={36}
        onPress={open}
      />
    </Card>
  );
}
