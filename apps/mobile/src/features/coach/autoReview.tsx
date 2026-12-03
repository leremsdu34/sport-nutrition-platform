import { sendCoachMessage } from '@tandem/api-client';
import { autoReviewWeek, type CoachKind } from '@tandem/domain';
import { Button, Card, CardHeader, Text } from '@tandem/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { fetch as expoFetch } from 'expo/fetch';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Platform, View } from 'react-native';

import { useAiConsent, useCoachService, coachKeys } from '@/features/coach/hooks';
import { coachLabels } from '@/features/coach/labels';
import { useProfile } from '@/features/profile/hooks';
import { useSportContext } from '@/features/sport/hooks';
import { useSessionStore } from '@/lib/session';

const COACHES: readonly CoachKind[] = ['nutrition', 'sport'];
const AUTO_MESSAGE = 'Fais-moi le bilan de ma semaine.';

/** Semaine du bilan automatique et bilans déjà prêts (un par coach au plus). */
export function useAutoReviews() {
  const s = useCoachService();
  const { today, weekStartsOn, ready } = useSportContext();
  const week = autoReviewWeek(today, weekStartsOn);
  const reviews = useQuery({
    queryKey: [...coachKeys.all, 'auto-reviews', week],
    queryFn: () => s!.listAutoReviews(week),
    enabled: s !== null && ready,
  });
  return { week, reviews };
}

/**
 * Initiative des coachs : à la première ouverture de l'app après la fin de la semaine, chaque
 * coach prépare son bilan (réglage « Bilan préparé par les coachs », consentement IA). La
 * demande part avec le jeton de l'utilisateur ; le serveur garde un seul bilan par semaine.
 */
export function useAutoWeeklyReview() {
  const qc = useQueryClient();
  const session = useSessionStore((st) => st.session);
  const consent = useAiConsent();
  const profile = useProfile();
  const { week, reviews } = useAutoReviews();
  const started = useRef<string | null>(null);
  const enabled = profile.data?.preferences.coach_auto_review !== false;

  useEffect(() => {
    if (!session || !consent.granted || !enabled || !reviews.data) return;
    if (started.current === week) return;
    const missing = COACHES.filter((c) => !reviews.data.some((r) => r.coach === c));
    if (!missing.length) return;
    started.current = week;
    void (async () => {
      for (const coach of missing) {
        try {
          await sendCoachMessage({
            supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL as string,
            anonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY as string,
            accessToken: session.access_token,
            request: {
              message: AUTO_MESSAGE,
              preset: 'weekly_review',
              screen: 'auto',
              automatic: true,
            },
            coach,
            onEvent: () => undefined,
            fetch: ((url: string, init: RequestInit) =>
              Platform.OS === 'web'
                ? globalThis.fetch(url, init)
                : expoFetch(url, init as never)) as never,
          });
        } catch (e) {
          // Déjà fait sur un autre appareil, limite atteinte, hors ligne : on réessaiera.
          console.warn('bilan automatique', e instanceof Error ? e.message : e);
        }
        void qc.invalidateQueries({ queryKey: coachKeys.conversations(coach) });
      }
      void qc.invalidateQueries({ queryKey: [...coachKeys.all, 'auto-reviews', week] });
    })();
  }, [session, consent.granted, enabled, reviews.data, week, qc]);
}

/** Carte de l'Accueil : bilans de la semaine prêts chez les coachs. */
export function AutoReviewCard() {
  const { reviews } = useAutoReviews();
  const list = reviews.data ?? [];
  if (!list.length) return null;
  return (
    <Card className="gap-s12">
      <CardHeader title="Tes coachs ont fait le bilan de ta semaine" />
      <Text variant="secondary">
        Ce qui a marché, ce qui peut aller mieux et une piste pour la semaine qui vient.
      </Text>
      <View className="flex-row flex-wrap gap-s8">
        {COACHES.flatMap((coach) => {
          const r = list.find((x) => x.coach === coach);
          return r
            ? [
                <Button
                  key={coach}
                  label={coachLabels[coach]}
                  variant={coach === 'sport' ? 'sport' : 'nutrition'}
                  size={36}
                  onPress={() =>
                    router.push({ pathname: '/coach', params: { coach, conversation: r.id } })
                  }
                />,
              ]
            : [];
        })}
      </View>
    </Card>
  );
}
