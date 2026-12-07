import type { CoachMessageRow } from '@tandem/api-client';
import { briefMaxPerDay, MEAL_BRIEF_QUIET_MS, mealBriefDue } from '@tandem/domain';
import { Button, Card, CardHeader, Chip, ProvenanceBadge, Text } from '@tandem/ui';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { TextField } from '@/components/TextField';
import { CoachShortcut } from '@/features/coach/CoachShortcut';
import {
  useBriefRun,
  useBriefsAllowed,
  useDailyBriefs,
  useGenerateBrief,
} from '@/features/coach/dailyBriefs';
import { useCoachChat, useMessages, useProposals } from '@/features/coach/hooks';
import { ProposalCard } from '@/features/coach/ProposalCard';
import { useEntries } from '@/features/nutrition/hooks';
import { useSportContext } from '@/features/sport/hooks';

/**
 * Coach IA de l'écran Nutrition, sous les repas (demande de Remi du 07/12/2026) : analyse en direct
 * des repas du jour, fondée sur le plan alimentaire, avec des aliments précis et leurs
 * quantités pour le repas suivant. Relancée automatiquement après chaque saisie (après une
 * courte pause, le temps de noter tout le repas) ; on peut aussi poser une question au coach
 * ici même, la réponse s'affiche sous l'analyse. Pour un autre jour que aujourd'hui, l'accès
 * simple au coach reste affiché.
 */
export function MealCoachCard({ date }: { date: string }) {
  const { today } = useSportContext();
  if (date !== today) return <CoachShortcut coach="nutrition" />;
  return <TodayMealCoach today={today} />;
}

const QUICK_QUESTIONS = [
  'Que manger à mon prochain repas ?',
  'Propose-moi une variante de mon prochain repas.',
] as const;

/** Texte du coach pour la carte : sans gras ni titres ; « - » devient une ligne à puce. */
export function mealBriefLines(text: string): { bullet: boolean; text: string }[] {
  return text
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/^#+\s*/gm, '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const m = /^[-*•]\s+(.*)$/.exec(l);
      return m ? { bullet: true, text: m[1] as string } : { bullet: false, text: l };
    });
}

function hhmm(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function CoachText({ text }: { text: string }) {
  return (
    <View className="gap-s4">
      {mealBriefLines(text).map((l, i) =>
        l.bullet ? (
          <View key={i} className="flex-row gap-s8 pl-s4">
            <Text variant="body">•</Text>
            <Text variant="body" className="flex-1">
              {l.text}
            </Text>
          </View>
        ) : (
          <Text key={i} variant="body">
            {l.text}
          </Text>
        ),
      )}
    </View>
  );
}

function TodayMealCoach({ today }: { today: string }) {
  const allowed = useBriefsAllowed();
  const briefs = useDailyBriefs();
  const entries = useEntries(today, today);
  const generate = useGenerateBrief();
  const running = useBriefRun((st) => st.running);
  const failure = useBriefRun((st) => st.failed.meal);
  const b = briefs.data?.find((x) => x.brief === 'meal');
  const conversationId = b?.conversation.id ?? null;
  const chat = useCoachChat('nutrition', conversationId);
  const shownConversation = conversationId ?? chat.conversationId;
  const messages = useMessages(shownConversation);
  const proposals = useProposals(shownConversation);
  const [question, setQuestion] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const busy = running === 'meal';

  // La conversation du jour arrive après la première analyse : les questions y vont.
  useEffect(() => {
    if (conversationId && chat.conversationId !== conversationId && !chat.busy)
      chat.open(conversationId);
  }, [conversationId, chat]);

  const lastEntryAt = useMemo(
    () =>
      (entries.data ?? []).reduce<string | null>(
        (m, e) => (!m || e.updated_at > m ? e.updated_at : m),
        null,
      ),
    [entries.data],
  );
  const analysis: CoachMessageRow | null =
    b?.message?.status === 'complete' ? b.message : null;

  // Réveil à la fin de la pause qui suit la dernière saisie.
  useEffect(() => {
    if (!lastEntryAt) return;
    const wait = Date.parse(lastEntryAt) + MEAL_BRIEF_QUIET_MS - Date.now();
    if (wait <= 0) return;
    const t = setTimeout(() => setNow(Date.now()), wait + 500);
    return () => clearTimeout(t);
  }, [lastEntryAt]);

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
      lastEntryAt,
      now,
    });
  useEffect(() => {
    if (due) void generate('meal');
  }, [due, generate]);

  // Questions et réponses posées ici après la dernière analyse.
  const followUps = useMemo(() => {
    const all = messages.data ?? [];
    const since = analysis?.created_at ?? '';
    return all.filter((m) => !m.automatic && m.created_at > since && m.status !== 'error');
  }, [messages.data, analysis?.created_at]);
  const followUpIds = new Set(followUps.map((m) => m.id));
  const shownProposals = (proposals.data ?? []).filter(
    (p) =>
      (p.message_id && followUpIds.has(p.message_id)) ||
      chat.pending?.proposals.includes(p.id),
  );

  const ask = async (q: string) => {
    if (!q.trim()) return;
    const ok = await chat.send(q, null, 'nutrition');
    if (ok) setQuestion('');
  };

  const header = (
    <CardHeader title="Ton coach IA" right={<Chip label="Nutrition" variant="nutrition" />} />
  );

  if (allowed.pending) {
    return (
      <Card className="gap-s12">
        {header}
        <ActivityIndicator accessibilityLabel="Chargement du coach" />
      </Card>
    );
  }
  if (!allowed.consent) {
    return (
      <Card className="gap-s12">
        {header}
        <Text variant="secondary">
          Active le coach IA : après chaque repas noté, il l’analyse par rapport à ton plan et te
          propose des aliments précis, avec les quantités, pour le repas suivant.
        </Text>
        <Button
          label="Activer le coach IA"
          variant="outline"
          size={36}
          onPress={() => router.push('/profil/donnees')}
        />
      </Card>
    );
  }

  let body;
  if (analysis) {
    body = <CoachText text={analysis.content} />;
  } else if (busy || (!failure && allowed.enabled && (briefs.isPending || !b))) {
    body = (
      <View className="flex-row items-center gap-s8">
        <ActivityIndicator accessibilityLabel="Analyse en préparation" />
        <Text variant="secondary">Ton coach analyse ta journée et ton plan…</Text>
      </View>
    );
  } else if (failure) {
    body = <Text variant="secondary">{failure}</Text>;
  } else {
    body = (
      <Text variant="secondary">
        Analyses automatiques désactivées (Profil, Paramètres, Rappels). Tu peux poser ta question
        au coach ci-dessous.
      </Text>
    );
  }

  const canRefresh =
    !busy && running === null && !chat.busy && (b?.versions ?? 0) < briefMaxPerDay('meal');

  return (
    <Card className="gap-s12" accessibilityLabel="Ton coach IA : analyse de tes repas du jour">
      {header}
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

      {followUps.map((m) =>
        m.role === 'user' ? (
          <View key={m.id} className="self-end rounded-control bg-surface-2 px-s12 py-s8">
            <Text variant="body">{m.content}</Text>
          </View>
        ) : (
          <CoachText key={m.id} text={m.content} />
        ),
      )}
      {chat.pending ? (
        <View className="gap-s8" accessibilityLiveRegion="polite">
          {followUps.some((m) => m.role === 'user' && m.content === chat.pending?.userText) ? null : (
            <View className="self-end rounded-control bg-surface-2 px-s12 py-s8">
              <Text variant="body">{chat.pending.userText}</Text>
            </View>
          )}
          {chat.pending.text ? <CoachText text={chat.pending.text} /> : null}
          {chat.pending.status || (!chat.pending.text && !chat.pending.error) ? (
            <View className="flex-row items-center gap-s8">
              <ActivityIndicator accessibilityLabel="Réponse en cours" />
              <Text variant="caption">{chat.pending.status ?? 'Ton coach réfléchit…'}</Text>
            </View>
          ) : null}
          {chat.pending.error ? (
            <Text variant="secondary" accessibilityRole="alert">
              {chat.pending.error}
            </Text>
          ) : null}
        </View>
      ) : null}
      {shownProposals.map((p) => (
        <ProposalCard key={p.id} p={p} />
      ))}

      <View className="flex-row flex-wrap gap-s8">
        {QUICK_QUESTIONS.map((q) => (
          <Pressable
            key={q}
            accessibilityRole="button"
            accessibilityHint="Pose cette question au coach."
            disabled={chat.busy}
            onPress={() => void ask(q)}
            className="min-h-touch justify-center rounded-control bg-surface-2 px-s12 py-s8 active:opacity-80"
          >
            <Text variant="caption">{q}</Text>
          </Pressable>
        ))}
      </View>
      <TextField
        label="Demande à ton coach"
        value={question}
        onChangeText={setQuestion}
        maxLength={2000}
        placeholder="Par quoi remplacer le riz ce soir ?"
        returnKeyType="send"
        onSubmitEditing={() => void ask(question)}
        editable={!chat.busy}
      />
      <View className="flex-row flex-wrap gap-s8">
        <Button
          label="Demander"
          variant="nutrition"
          size={36}
          loading={chat.busy}
          disabled={!question.trim() || chat.busy}
          onPress={() => void ask(question)}
        />
        {canRefresh && (analysis || failure) ? (
          <Button
            label={failure && !analysis ? 'Réessayer' : 'Actualiser l’analyse'}
            variant="outline"
            size={36}
            onPress={() => void generate('meal')}
          />
        ) : null}
        {shownConversation ? (
          <Button
            label="Toute la conversation"
            variant="outline"
            size={36}
            onPress={() =>
              router.push({
                pathname: '/coach',
                params: { coach: 'nutrition', conversation: shownConversation },
              })
            }
          />
        ) : null}
      </View>
    </Card>
  );
}
