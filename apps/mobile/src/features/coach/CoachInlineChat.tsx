import type { CoachMessageRow } from '@tandem/api-client';
import { Button, Text } from '@tandem/ui';
import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { TextField } from '@/components/TextField';
import { CoachBubble, TypingDots, UserBubble, hhmm } from '@/features/coach/ChatBubbles';
import { useMessages, useProposals, type useCoachChat } from '@/features/coach/hooks';
import { ProposalCard } from '@/features/coach/ProposalCard';

export { CoachText, coachTextLines } from '@/features/coach/ChatBubbles';

/** Messages montrés repliés : les plus récents d'abord visibles, le reste à la demande. */
const VISIBLE_MESSAGES = 6;

/**
 * Échange avec le coach directement dans une carte (écrans Nutrition et Sport, demande de Remi
 * du 08/12/2026 : ne pas ouvrir une autre fenêtre). Questions et réponses s'affichent ici,
 * avec les cartes de proposition à valider ; questions rapides et champ libre en bas.
 * `since` : n'affiche que les messages postérieurs (après l'analyse automatique du coach repas).
 */
export function CoachInlineChat({
  chat,
  conversationId,
  since = null,
  quickQuestions,
  placeholder,
  send,
  variant,
  footer,
}: {
  chat: ReturnType<typeof useCoachChat>;
  conversationId: string | null;
  since?: string | null;
  quickQuestions: readonly string[];
  placeholder: string;
  /** Envoi d'une question (écran et journée fixés par la carte). */
  send: (question: string) => Promise<boolean>;
  variant: 'nutrition' | 'sport';
  footer?: ReactNode;
}) {
  const messages = useMessages(conversationId);
  const proposals = useProposals(conversationId);
  const [question, setQuestion] = useState('');
  const [all, setAll] = useState(false);

  const shown = useMemo(() => {
    const list = (messages.data ?? []).filter(
      (m: CoachMessageRow) =>
        m.status !== 'error' && !m.automatic && (!since || m.created_at > since),
    );
    return list;
  }, [messages.data, since]);
  const hidden = all ? 0 : Math.max(0, shown.length - VISIBLE_MESSAGES);
  const visible = shown.slice(hidden);
  const ids = new Set(shown.map((m) => m.id));
  const shownProposals = (proposals.data ?? []).filter(
    (p) => (p.message_id && ids.has(p.message_id)) || chat.pending?.proposals.includes(p.id),
  );

  const ask = async (q: string) => {
    if (!q.trim() || chat.busy) return;
    const ok = await send(q.trim());
    if (ok) setQuestion('');
  };

  return (
    <View className="gap-s12">
      {hidden ? (
        <Button
          label={`Afficher ${hidden} message${hidden > 1 ? 's' : ''} précédent${hidden > 1 ? 's' : ''}`}
          variant="outline"
          size={36}
          onPress={() => setAll(true)}
        />
      ) : null}
      {visible.map((m) =>
        m.role === 'user' ? (
          <UserBubble key={m.id} text={m.content} time={hhmm(m.created_at)} />
        ) : (
          <CoachBubble key={m.id} text={m.content} time={hhmm(m.created_at)} />
        ),
      )}
      {chat.pending ? (
        <View className="gap-s8" accessibilityLiveRegion="polite">
          {visible.some((m) => m.role === 'user' && m.content === chat.pending?.userText) ? null : (
            <UserBubble text={chat.pending.userText} />
          )}
          {chat.pending.text || chat.pending.status || !chat.pending.error ? (
            <CoachBubble text={chat.pending.text || undefined}>
              {chat.pending.status || (!chat.pending.text && !chat.pending.error) ? (
                <View className="gap-s4">
                  <TypingDots />
                  {chat.pending.status ? (
                    <Text variant="caption">{chat.pending.status}</Text>
                  ) : null}
                </View>
              ) : null}
            </CoachBubble>
          ) : null}
          {chat.pending.error ? (
            <View className="gap-s8">
              <Text variant="secondary" accessibilityRole="alert">
                {chat.pending.error}
              </Text>
              <Button label="Fermer" variant="outline" size={36} onPress={chat.dismissError} />
            </View>
          ) : null}
        </View>
      ) : null}
      {shownProposals.map((p) => (
        <ProposalCard key={p.id} p={p} />
      ))}

      <View className="flex-row flex-wrap gap-s8">
        {quickQuestions.map((q) => (
          <Pressable
            key={q}
            accessibilityRole="button"
            accessibilityHint="Pose cette question au coach."
            accessibilityState={{ disabled: chat.busy }}
            disabled={chat.busy}
            onPress={() => void ask(q)}
            className={`min-h-touch justify-center rounded-control bg-surface-2 px-s12 py-s8 ${
              chat.busy ? 'opacity-50' : 'active:opacity-80'
            }`}
          >
            <Text variant="caption">{q}</Text>
          </Pressable>
        ))}
      </View>
      <TextField
        label="Échange avec ton coach"
        value={question}
        onChangeText={setQuestion}
        maxLength={2000}
        multiline
        placeholder={placeholder}
        returnKeyType="send"
        enterKeyHint="send"
        submitBehavior="submit"
        onSubmitEditing={() => void ask(question)}
        editable={!chat.busy}
      />
      <View className="flex-row flex-wrap gap-s8">
        <Button
          label="Envoyer"
          variant={variant}
          size={36}
          loading={chat.busy}
          disabled={!question.trim() || chat.busy}
          onPress={() => void ask(question)}
        />
        {footer}
      </View>
    </View>
  );
}
