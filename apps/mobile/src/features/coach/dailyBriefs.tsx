import { CoachRequestError, sendCoachMessage, type DailyBrief } from '@tandem/api-client';
import {
  COACH_BRIEF_COACH,
  addDays,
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
import { useCallback, useEffect, type ReactNode } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { create } from 'zustand';

import { GradientBadge } from '@/components/Gradient';
import { CoachText } from '@/features/coach/CoachInlineChat';
import { useAiConsent, useCoachService, coachKeys } from '@/features/coach/hooks';
import { useSleepRecords } from '@/features/integrations/hooks';
import { useProfile } from '@/features/profile/hooks';
import { useSportContext } from '@/features/sport/hooks';
import { useSessionStore } from '@/lib/session';

/**
 * Bilan du jour (Accueil), demande de Remi du 11/12/2026 : UN seul bilan par jour (forme,
 * entraînement, alimentation), fait par le coach unique une seule fois, dès que la nuit est
 * reçue de Health Connect (sinon à la demande). Les trois cartes de l'Accueil en affichent
 * chacune une partie : aucune nouvelle demande au coach, ni à l'ouverture ni quand des
 * données arrivent. « Refaire le bilan » en demande une nouvelle version (deux au plus par
 * jour, contrôlé aussi par le serveur). Depuis le 13/12/2026, chaque carte peut aussi relancer
 * sa seule partie (brief form, training ou nutrition) : la version la plus récente s'affiche.
 * Les demandes partent avec le jeton de l'utilisateur :
 * RLS, consentement IA et limites du coach s'appliquent.
 */

const MESSAGES: Record<CoachBrief, string> = {
  day: 'Fais-moi le bilan du jour : forme, entraînement et alimentation.',
  form: 'Fais-moi la synthèse de mon état de forme du jour.',
  training: 'Fais-moi le bilan de mon entraînement.',
  nutrition: 'Fais-moi le bilan de mon alimentation.',
  meal: 'Analyse mon dernier repas et dis-moi quoi manger au prochain.',
  session: 'Analyse ma séance.',
};

/** Titre des cartes de l'Accueil, une par partie du bilan du jour. */
export const sectionLabels: Record<DayBriefSection, string> = {
  form: 'État de forme',
  training: 'Bilan entraînement',
  nutrition: 'Bilan alimentation',
};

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
      }
    },
    [session, today, qc],
  );
}

/**
 * Bilan du jour automatique, une seule fois, dès que la nuit est reçue (demande de Remi du
 * 11/12/2026 : pas d'analyse automatique à l'ouverture de l'app). Nuit reçue : une nuit
 * mesurée (Health Connect) qui se termine aujourd'hui. Sans nuit, le bilan ne se fait qu'à la
 * demande (« Bilan du jour », « Refaire le bilan »).
 */
export function useAutoDailyBriefs() {
  const allowed = useBriefsAllowed();
  const briefs = useDailyBriefs();
  const { today, healthConsent } = useSportContext();
  const sleeps = useSleepRecords(addDays(today, -1), today, healthConsent);
  const nightReceived = (sleeps.data ?? []).some((n) => nightEndsOn(n.ended_at, today));
  const generate = useGenerateBrief();
  const running = useBriefRun((st) => st.running);
  const failed = useBriefRun((st) => st.failed.day);
  const b = briefs.data?.find((x) => x.brief === 'day');
  const due =
    allowed.consent &&
    allowed.enabled &&
    briefs.data !== undefined &&
    nightReceived &&
    !running &&
    !failed &&
    (!b || b.versions === 0);
  useEffect(() => {
    if (due) void generate('day');
  }, [due, generate]);
}

/** La nuit se termine-t-elle ce jour-là (date locale de l'appareil) ? */
function nightEndsOn(endedAt: string, day: string): boolean {
  const d = new Date(endedAt);
  const local = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return local === day;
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
  const briefs = useDailyBriefs();
  const allowed = useBriefsAllowed();
  const generate = useGenerateBrief();
  const running = useBriefRun((st) => st.running);
  const failed = useBriefRun((st) => st.failed);
  const style = SECTION_STYLE[section];
  // Bilan propre à la carte (lancé depuis la carte, demande de Remi du 13/12/2026) : il
  // remplace la partie du bilan du jour quand il est plus récent.
  const own = briefs.data?.find((x) => x.brief === section);
  const ownMessage = own?.message?.status === 'complete' ? own.message : null;
  const showOwn =
    ownMessage !== null && (!day.message || ownMessage.created_at > day.message.created_at);
  const message = showOwn ? ownMessage : day.message;
  const shown = showOwn ? own : day.brief;
  const shownCoach = showOwn ? COACH_BRIEF_COACH[section] : 'global';
  const text = showOwn ? (ownMessage?.content ?? '') : (day.sections?.[section] ?? '');
  const busy = running === section || running === 'day';
  const failure = failed[section] ?? failed.day;
  const isPending = day.isPending || briefs.isPending;

  let body: ReactNode;
  if (allowed.pending || isPending) {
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
        {verdict && !showOwn && day.sections?.intro ? (
          <Text variant="body" className="font-semibold">
            {plainBrief(day.sections.intro)}
          </Text>
        ) : null}
        {text ? (
          <CoachText text={text} />
        ) : (
          <Text variant="secondary">Rien de particulier dans ton bilan du jour sur ce point.</Text>
        )}
      </>
    );
  } else if (busy) {
    body = (
      <View className="flex-row items-center gap-s8">
        <ActivityIndicator accessibilityLabel="Bilan du jour en préparation" />
        <Text variant="secondary">Ton coach prépare ce bilan…</Text>
      </View>
    );
  } else if (failure) {
    body = <Text variant="secondary">{failure}</Text>;
  } else {
    body = (
      <Text variant="secondary">
        Ton bilan du jour se fait dès que ta nuit est reçue de ta montre. Tu peux aussi le demander
        maintenant.
      </Text>
    );
  }

  const atLimit = (own?.versions ?? 0) >= briefMaxPerDay(section);
  const othersRunning = running !== null && !busy;

  return (
    <Card variant={variant} className="gap-s12 md:flex-1">
      {/* En-tête sur le modèle des cartes Sport, Nutrition et Suivi poids de l'accueil
          (demande de Remi du 13/12/2026) : pastille, « Aujourd'hui », titre et domaine. */}
      <View className="flex-row items-center gap-s12">
        <GradientBadge name={style.gradient} icon={style.icon} size={52} />
        <View className="flex-1">
          <Text variant="caption" className="text-[13.5px]">
            Aujourd’hui
          </Text>
          <Text className="font-extrabold text-[18px] leading-[23px]" accessibilityRole="header">
            {sectionLabels[section]}
          </Text>
        </View>
        {style.chip}
      </View>
      {body}
      {message && busy ? (
        <View className="flex-row items-center gap-s8">
          <ActivityIndicator accessibilityLabel="Nouveau bilan en cours" />
          <Text variant="caption">Ton coach refait ce bilan avec tes dernières données…</Text>
        </View>
      ) : null}
      {children}
      {message ? (
        <View className="flex-row flex-wrap items-center gap-s8">
          <ProvenanceBadge
            kind="computed"
            source={`${showOwn ? 'bilan' : 'bilan du jour'} · coach IA · ${updatedAt(message.created_at)}`}
          />
        </View>
      ) : null}
      {allowed.consent ? (
        <View className="gap-s4">
          <View className="flex-row flex-wrap gap-s8">
            {shown ? (
              <Button
                label="En parler"
                variant={section === 'nutrition' ? 'nutrition' : 'sport'}
                size={36}
                onPress={() =>
                  router.push({
                    pathname: '/coach',
                    params: { coach: shownCoach, conversation: shown.conversation.id },
                  })
                }
              />
            ) : null}
            <Button
              label={
                failure && !message ? 'Réessayer' : message ? 'Refaire ce bilan' : 'Faire ce bilan'
              }
              variant="outline"
              size={36}
              disabled={atLimit || othersRunning}
              accessibilityHint={`Ton coach refait seulement la partie ${sectionLabels[section].toLowerCase()} avec tes dernières données.`}
              loading={running === section}
              onPress={() => void generate(section)}
            />
          </View>
          {atLimit ? (
            <Text variant="caption">Bilans épuisés pour aujourd’hui : nouveau bilan demain.</Text>
          ) : othersRunning ? (
            <Text variant="caption">Une autre analyse est en cours, réessaie juste après.</Text>
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}
