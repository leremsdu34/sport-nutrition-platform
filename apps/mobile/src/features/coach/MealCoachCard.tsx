import type { CoachMessageRow } from '@tandem/api-client';
import { briefMaxPerDay, eveningMealBriefTime, mealBriefDue } from '@tandem/domain';
import { Button, Card, CardHeader, Chip, ProvenanceBadge, Text } from '@tandem/ui';
import { router } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { CoachInlineChat, CoachText, coachTextLines } from '@/features/coach/CoachInlineChat';
import {
  useBriefRun,
  useBriefsAllowed,
  useDailyBriefs,
  useDayBrief,
  useGenerateBrief,
} from '@/features/coach/dailyBriefs';
import { useCoachChat, useDayConversation } from '@/features/coach/hooks';
import { useEntries } from '@/features/nutrition/hooks';
import { useSportContext } from '@/features/sport/hooks';

/**
 * Coach IA de l'écran Nutrition, sous les repas (demande de Remi du 07/12/2026) : analyse en direct
 * des repas du jour, fondée sur le plan alimentaire, avec des aliments précis et leurs
 * quantités pour le repas suivant. Faite automatiquement une seule fois, à 20 h 30, une fois le
 * repas du soir noté (demande de Remi du 11/12/2026), sinon à la demande. On échange avec le coach dans la carte même,
 * pour aujourd'hui comme pour un jour passé, et « Bilan de la journée » relie les aliments aux
 * objectifs et à l'entraînement du jour (demandes de Remi du 08/12/2026).
 */
export function MealCoachCard({ date }: { date: string }) {
  const { today } = useSportContext();
  return date === today ? <TodayMealCoach today={today} /> : <DayCoach key={date} date={date} />;
}

const DAY_REVIEW_MESSAGE = 'Fais-moi le bilan de ma journée.';

/** Texte du coach pour la carte (conservé pour les tests et l'Accueil). */
export const mealBriefLines = coachTextLines;

function hhmm(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function Header() {
  return <CardHeader title="Ton coach IA" right={<Chip label="Nutrition" variant="nutrition" />} />;
}

/** Consentement IA requis avant toute carte du coach. */
function ConsentGate({ children, intro }: { children: ReactNode; intro: string }) {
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
        <Text variant="secondary">{intro}</Text>
        <Button
          label="Activer le coach IA"
          variant="outline"
          size={36}
          onPress={() => router.push('/profil/donnees')}
        />
      </Card>
    );
  return <>{children}</>;
}

function TodayMealCoach({ today }: { today: string }) {
  return (
    <ConsentGate intro="Active le coach IA : chaque soir à 20 h 30, il analyse tes repas par rapport à ton plan et te propose des aliments précis, avec les quantités, pour le repas suivant.">
      <TodayMealCoachBody today={today} />
    </ConsentGate>
  );
}

function TodayMealCoachBody({ today }: { today: string }) {
  const allowed = useBriefsAllowed();
  const briefs = useDailyBriefs();
  const entries = useEntries(today, today);
  const dayConversation = useDayConversation('nutrition', today);
  const generate = useGenerateBrief();
  const running = useBriefRun((st) => st.running);
  const failure = useBriefRun((st) => st.failed.meal);
  const b = briefs.data?.find((x) => x.brief === 'meal');
  // Conversation de la carte : celle de l'analyse du jour, sinon l'échange du jour.
  const conversationId = b?.conversation.id ?? dayConversation.data?.id ?? null;
  const chat = useCoachChat('nutrition', conversationId);
  const shownConversation = conversationId ?? chat.conversationId;
  const [now, setNow] = useState(() => Date.now());
  const busy = running === 'meal';
  // « Bilan de la journée » aujourd'hui : le bilan du jour déjà fait (un seul par jour, demande
  // de Remi du 11/12/2026), affiché ici sans nouvelle demande au coach.
  const day = useDayBrief();
  const [showReview, setShowReview] = useState(false);
  const openReview = () => {
    setShowReview((v) => !v);
    if (!day.message && !day.isPending && running === null) void generate('day');
  };

  // La conversation du jour arrive après la première analyse : les questions y vont.
  useEffect(() => {
    if (conversationId && chat.conversationId !== conversationId && !chat.busy)
      chat.open(conversationId);
  }, [conversationId, chat]);

  const entryCount = entries.data?.length ?? 0;
  const analysis: CoachMessageRow | null = b?.message?.status === 'complete' ? b.message : null;

  // Réveil à 20 h 30 si l'écran est ouvert avant.
  useEffect(() => {
    const wait = eveningMealBriefTime(Date.now()) - Date.now();
    if (wait <= 0) return;
    const t = setTimeout(() => setNow(Date.now()), wait + 500);
    return () => clearTimeout(t);
  }, []);

  const active = allowed.consent && allowed.enabled && briefs.data !== undefined;
  const due =
    active &&
    !running &&
    !failure &&
    !chat.busy &&
    entries.data !== undefined &&
    mealBriefDue({
      versions: b?.versions ?? 0,
      analyzedAt: analysis?.created_at ?? null,
      entries: entryCount,
      now,
    });
  useEffect(() => {
    if (due) void generate('meal');
  }, [due, generate]);

  const send = (
    q: string,
    preset: 'daily_review' | null = null,
    docs: readonly { id: string; name: string }[] = [],
  ) => chat.send(q, preset, 'nutrition', docs, today);

  let body;
  if (analysis) {
    body = <CoachText text={analysis.content} />;
  } else if (busy || (!failure && allowed.enabled && briefs.isPending)) {
    body = (
      <View className="flex-row items-center gap-s8">
        <ActivityIndicator accessibilityLabel="Analyse en préparation" />
        <Text variant="secondary">Ton coach analyse ta journée et ton plan…</Text>
      </View>
    );
  } else if (failure) {
    body = <Text variant="secondary">{failure}</Text>;
  } else if (allowed.enabled) {
    body = (
      <Text variant="secondary">
        Ton coach analyse tes repas du jour à 20 h 30, une fois le dîner noté. Tu peux lui demander
        l’analyse maintenant ou lui poser une question ci-dessous.
      </Text>
    );
  } else {
    body = (
      <Text variant="secondary">
        Analyses automatiques désactivées (Profil, Paramètres, Rappels). Tu peux échanger avec ton
        coach ci-dessous.
      </Text>
    );
  }

  const canRefresh =
    !busy && running === null && !chat.busy && (b?.versions ?? 0) < briefMaxPerDay('meal');

  return (
    <Card className="gap-s12" accessibilityLabel="Ton coach IA : analyse de tes repas du jour">
      <Header />
      {body}
      {analysis && busy ? (
        <View className="flex-row items-center gap-s8" accessibilityLiveRegion="polite">
          <ActivityIndicator accessibilityLabel="Nouvelle analyse en cours" />
          <Text variant="caption">Ton coach analyse ton dernier repas…</Text>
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
      {showReview ? (
        <View className="gap-s8 rounded-control bg-surface-2 px-s12 py-s12">
          <Text variant="label">
            {day.message ? `Bilan du jour · ${hhmm(day.message.created_at)}` : 'Bilan du jour'}
          </Text>
          {day.sections ? (
            <>
              {day.sections.training ? (
                <>
                  <Text variant="label">Entraînement</Text>
                  <CoachText text={day.sections.training} />
                </>
              ) : null}
              <Text variant="label">Alimentation</Text>
              <CoachText text={day.sections.nutrition || day.message?.content || ''} />
            </>
          ) : running === 'day' ? (
            <View className="flex-row items-center gap-s8">
              <ActivityIndicator accessibilityLabel="Bilan du jour en préparation" />
              <Text variant="secondary">Ton coach prépare ton bilan du jour…</Text>
            </View>
          ) : (
            <Text variant="secondary">Le bilan du jour n’est pas encore prêt.</Text>
          )}
        </View>
      ) : null}
      <CoachInlineChat
        chat={chat}
        conversationId={shownConversation}
        since={analysis?.created_at ?? null}
        placeholder="Par quoi remplacer le riz ce soir ?"
        send={(q, docs) => send(q, null, docs)}
        variant="nutrition"
        footer={
          <>
            <Button
              label={showReview ? 'Masquer le bilan' : 'Bilan de la journée'}
              variant="secondary"
              size={36}
              accessibilityHint="Affiche ton bilan du jour : repas, objectifs et séance."
              onPress={openReview}
            />
            {canRefresh ? (
              <Button
                label={
                  failure && !analysis
                    ? 'Réessayer'
                    : analysis
                      ? 'Relancer l’analyse'
                      : 'Analyser mes repas'
                }
                variant="outline"
                size={36}
                onPress={() => void generate('meal')}
              />
            ) : null}
          </>
        }
      />
    </Card>
  );
}

/** Jour passé : échange avec le coach sur cette journée-là et bilan de la journée. */
function DayCoach({ date }: { date: string }) {
  return (
    <ConsentGate intro="Active le coach IA pour échanger avec lui sur cette journée : bilan de tes repas par rapport à tes objectifs et à ta séance, et ce qu’il faudrait changer.">
      <DayCoachBody date={date} />
    </ConsentGate>
  );
}

function DayCoachBody({ date }: { date: string }) {
  const day = useDayConversation('nutrition', date);
  const conversationId = day.data?.id ?? null;
  const chat = useCoachChat('nutrition', conversationId);
  useEffect(() => {
    if (conversationId && chat.conversationId !== conversationId && !chat.busy)
      chat.open(conversationId);
  }, [conversationId, chat]);
  const send = (
    q: string,
    preset: 'daily_review' | null = null,
    docs: readonly { id: string; name: string }[] = [],
  ) => chat.send(q, preset, 'nutrition', docs, date);
  const empty = !conversationId && !chat.conversationId && !chat.pending;

  return (
    <Card className="gap-s12" accessibilityLabel="Ton coach IA : échange sur cette journée">
      <Header />
      {day.isPending ? (
        <ActivityIndicator accessibilityLabel="Chargement de l’échange" />
      ) : empty ? (
        <Text variant="secondary">
          Demande le bilan de cette journée : ton coach relie tes repas à tes objectifs et à ta
          séance du jour, puis te dit quoi améliorer, aliments et quantités à l’appui.
        </Text>
      ) : null}
      <CoachInlineChat
        chat={chat}
        conversationId={chat.conversationId ?? conversationId}
        placeholder="Mon dîner était-il assez riche en glucides ?"
        send={(q, docs) => send(q, null, docs)}
        variant="nutrition"
        footer={
          <Button
            label="Bilan de la journée"
            variant="secondary"
            size={36}
            disabled={chat.busy}
            accessibilityHint="Le coach relie tes repas à tes objectifs et à ta séance de ce jour."
            onPress={() => void send(DAY_REVIEW_MESSAGE, 'daily_review')}
          />
        }
      />
    </Card>
  );
}
