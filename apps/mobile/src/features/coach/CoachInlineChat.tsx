import type { CoachMessageRow } from '@tandem/api-client';
import { Button, Text } from '@tandem/ui';
import { useMemo, useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { TextField } from '@/components/TextField';
import { CoachBubble, TypingDots, UserBubble, hhmm } from '@/features/coach/ChatBubbles';
import {
  AttachButton,
  AttachmentList,
  attachmentOnlyMessage,
} from '@/features/coach/Attachments';
import {
  pendingEchoes,
  useAttachments,
  useConversationDocuments,
  useMessages,
  useProposals,
  type useCoachChat,
} from '@/features/coach/hooks';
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
  placeholder,
  send,
  variant,
  footer,
  large = false,
}: {
  chat: ReturnType<typeof useCoachChat>;
  conversationId: string | null;
  since?: string | null;
  /** Plus affichées (demande de Remi du 11/12/2026 : pas de questions suggérées). */
  quickQuestions?: readonly string[];
  placeholder: string;
  /**
   * Envoi d'une question (écran et journée fixés par la carte), avec les documents joints
   * (trombone, comme dans l'onglet Coach : demande de Remi du 15/12/2026).
   */
  send: (
    question: string,
    documents: readonly { id: string; name: string }[],
  ) => Promise<boolean>;
  variant: 'nutrition' | 'sport';
  footer?: ReactNode;
  /**
   * Grande zone d'échange (demande de Remi du 11/12/2026, écran Sport) : champ de saisie plus
   * haut et toute la conversation affichée, sans repli des anciens messages.
   */
  large?: boolean;
}) {
  const messages = useMessages(conversationId);
  const proposals = useProposals(conversationId);
  const documents = useConversationDocuments(conversationId);
  const attachments = useAttachments(chat.coach);
  const [question, setQuestion] = useState('');
  const [all, setAll] = useState(false);

  const shown = useMemo(() => {
    const list = (messages.data ?? []).filter(
      (m: CoachMessageRow) =>
        m.status !== 'error' && !m.automatic && (!since || m.created_at > since),
    );
    return list;
  }, [messages.data, since]);
  const hidden = all || large ? 0 : Math.max(0, shown.length - VISIBLE_MESSAGES);
  const visible = shown.slice(hidden);
  const ids = new Set(shown.map((m) => m.id));
  const echo = pendingEchoes(messages.data, chat.pending);
  const shownProposals = (proposals.data ?? []).filter(
    (p) => (p.message_id && ids.has(p.message_id)) || chat.pending?.proposals.includes(p.id),
  );

  const docNames = new Map((documents.data ?? []).map((d) => [d.id, d.name]));
  const docsOf = (m: CoachMessageRow) =>
    (m.document_ids ?? []).map((id) => docNames.get(id) ?? 'Document');
  const docs = attachments.ready;
  const canSend = !chat.busy && !attachments.reading && (!!question.trim() || docs.length > 0);

  const ask = async (q: string) => {
    const text = q.trim() || attachmentOnlyMessage(docs.length);
    if (!text || chat.busy || attachments.reading) return;
    // Les documents partent avec ce message : la liste est vidée tout de suite, comme le champ.
    attachments.clear();
    setQuestion('');
    const ok = await send(text, docs);
    if (!ok) setQuestion(q);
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
          <UserBubble
            key={m.id}
            text={m.content}
            time={hhmm(m.created_at)}
            documents={docsOf(m)}
          />
        ) : (
          <CoachBubble key={m.id} text={m.content} time={hhmm(m.created_at)} />
        ),
      )}
      {chat.pending ? (
        <View className="gap-s8" accessibilityLiveRegion="polite">
          {echo.user ? null : <UserBubble text={chat.pending.userText} documents={chat.pending.documents} />}
          {!echo.reply && (chat.pending.text || chat.pending.status || !chat.pending.error) ? (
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

      <AttachmentList attachments={attachments} />
      <TextField
        label="Échange avec ton coach"
        value={question}
        onChangeText={setQuestion}
        maxLength={2000}
        multiline
        placeholder={placeholder}
        // Entrée va à la ligne (demande de Remi du 12/12/2026) ; on envoie avec le bouton.
        enterKeyHint="enter"
        editable={!chat.busy}
        style={large ? { minHeight: 120, textAlignVertical: 'top' } : undefined}
      />
      <View className="flex-row flex-wrap items-center gap-s8">
        <AttachButton attachments={attachments} disabled={chat.busy} size={36} />
        <Button
          label="Envoyer"
          variant={variant}
          size={36}
          loading={chat.busy}
          disabled={!canSend}
          onPress={() => void ask(question)}
        />
        {footer}
      </View>
    </View>
  );
}
