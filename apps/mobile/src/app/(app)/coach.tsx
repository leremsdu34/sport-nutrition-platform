import type { CoachMessageRow, CoachProposalRow } from '@tandem/api-client';
import { COACH_KINDS, type CoachKind } from '@tandem/domain';
import { Button, Card, CardHeader, ChoiceChip, EmptyState, Text } from '@tandem/ui';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, TextInput, View } from 'react-native';

import { ProposalCard } from '@/features/coach/ProposalCard';
import {
  useAiConsent,
  useAttachments,
  useCoachChat,
  useConversationDocuments,
  useConversations,
  useMessages,
  useProposals,
  type Attachment,
  type PendingTurn,
} from '@/features/coach/hooks';
import { COACH_AI_PROVIDER, coachIntros, SUGGESTED_PROMPTS } from '@/features/coach/labels';
import { SportScreen } from '@/features/sport/components';
import { useRevealFocusedInput } from '@/components/keyboard';

/**
 * Onglet Coach : un seul coach pour l'alimentation et l'entraînement (demande de Remi du
 * 08/12/2026), sans avoir à choisir. Conversation, bilans en un geste, propositions à valider.
 * Une conversation ouverte depuis l'Accueil reste avec le coach qui l'a commencée (coach
 * nutrition ou entraînement) ; une nouvelle conversation va au coach unique. Les chiffres
 * viennent des moteurs de l'app ; le coach interprète et propose.
 */
export default function CoachScreen() {
  const consent = useAiConsent();
  const params = useLocalSearchParams<{
    coach?: string;
    question?: string;
    conversation?: string;
    screen?: string;
  }>();
  // Conversation à ouvrir (synthèse de l'Accueil, bilan de la semaine, historique).
  const conversation =
    typeof params.conversation === 'string' && /^[0-9a-f-]{36}$/i.test(params.conversation)
      ? params.conversation
      : null;
  // Coach d'une conversation existante ; toute nouvelle conversation va au coach unique.
  const coach: CoachKind =
    conversation && (COACH_KINDS as readonly string[]).includes(params.coach ?? '')
      ? (params.coach as CoachKind)
      : 'global';
  // Question préparée par une autre rubrique (ex. alerte de coordination) : pré-remplie, jamais envoyée seule.
  const question = typeof params.question === 'string' ? params.question.slice(0, 500) : '';
  // Rubrique d'où l'on vient (Nutrition, Sport) : le coach en tient compte.
  const screen =
    typeof params.screen === 'string' && /^[a-z0-9/_-]{1,60}$/.test(params.screen)
      ? params.screen
      : 'coach';
  return (
    <SportScreen title="Coach IA" intro={coachIntros.global}>
      {coach !== 'global' ? (
        <Text variant="caption">
          Conversation avec ton coach {coach === 'sport' ? 'entraînement' : 'nutrition'}. Une
          nouvelle conversation va à ton coach qui réunit alimentation et entraînement.
        </Text>
      ) : null}
      {consent.isPending ? (
        <ActivityIndicator accessibilityLabel="Chargement" />
      ) : consent.granted ? (
        <Chat
          key={`${coach}-${question}-${conversation ?? ''}`}
          coach={coach}
          initialDraft={question}
          initialConversation={conversation}
          screen={screen}
        />
      ) : (
        <Card className="gap-s12">
          <CardHeader title="Activer le coach IA" />
          <Text variant="body">
            Les coachs envoient au modèle d’IA {COACH_AI_PROVIDER}, depuis nos serveurs uniquement,
            ce dont ils ont besoin pour te répondre : ton profil, tes objectifs, ton journal, tes
            séances, ta charge et ta récupération, ainsi que les documents que tu choisis de leur
            joindre. Tes messages et le texte de tes documents sont conservés 12 mois au plus ; tu
            peux tout effacer en retirant ton accord dans Profil › Paramètres.
          </Text>
          <Button
            label="J’active le coach IA"
            variant="nutrition"
            loading={consent.granting}
            onPress={consent.grant}
          />
        </Card>
      )}
    </SportScreen>
  );
}

function Chat({
  coach,
  initialDraft = '',
  initialConversation = null,
  screen = 'coach',
}: {
  coach: CoachKind;
  initialDraft?: string;
  initialConversation?: string | null;
  screen?: string;
}) {
  const chat = useCoachChat(coach, initialConversation);
  const conversations = useConversations(null);
  const messages = useMessages(chat.conversationId);
  const proposals = useProposals(chat.conversationId);
  const documents = useConversationDocuments(chat.conversationId);
  const attachments = useAttachments(coach);
  const [draft, setDraft] = useState(initialDraft);
  const reveal = useRevealFocusedInput();

  const submit = (typed = draft) => {
    const docs = attachments.ready;
    const text =
      typed.trim() ||
      (docs.length > 1 ? 'Analyse ces documents.' : docs.length ? 'Analyse ce document.' : '');
    if (!text || chat.busy || attachments.reading) return;
    setDraft('');
    attachments.clear();
    void chat.send(text, null, screen, docs);
  };
  const docNames = new Map((documents.data ?? []).map((d) => [d.id, d.name]));
  const byMessage = (id: string) => (proposals.data ?? []).filter((p) => p.message_id === id);
  const unattached = (proposals.data ?? []).filter(
    (p) => !p.message_id && chat.pending?.proposals.includes(p.id),
  );
  const empty = !chat.conversationId && !chat.pending;

  return (
    <View className="gap-s12">
      <View className="flex-row flex-wrap gap-s8">
        <Button
          label="Bilan du jour"
          variant="secondary"
          size={36}
          disabled={chat.busy}
          onPress={() =>
            void chat.send(
              coach === 'sport'
                ? 'Fais-moi le point sur ma séance du jour.'
                : coach === 'global'
                  ? 'Fais-moi le bilan de ma journée : repas et entraînement.'
                  : 'Fais-moi le bilan de ma journée.',
              'daily_review',
              screen,
            )
          }
        />
        <Button
          label="Bilan de la semaine"
          variant="secondary"
          size={36}
          disabled={chat.busy}
          onPress={() =>
            void chat.send('Fais-moi le bilan de ma semaine.', 'weekly_review', screen)
          }
        />
        {chat.conversationId ? (
          <Button
            label="Nouvelle conversation"
            variant="outline"
            size={36}
            disabled={chat.busy}
            onPress={() =>
              coach === 'global'
                ? chat.open(null)
                : router.setParams({ coach: 'global', conversation: '', question: '' })
            }
          />
        ) : null}
      </View>

      {empty && conversations.data?.length ? (
        <View className="gap-s8">
          <Text variant="label">Reprendre une conversation</Text>
          <View className="flex-row flex-wrap gap-s8">
            {conversations.data.slice(0, 6).map((c) => (
              <ChoiceChip
                key={c.id}
                label={c.title ?? 'Conversation'}
                selected={false}
                onPress={() =>
                  c.coach === coach
                    ? chat.open(c.id)
                    : router.setParams({ coach: c.coach, conversation: c.id, question: '' })
                }
              />
            ))}
          </View>
        </View>
      ) : null}

      {empty ? (
        <Card className="gap-s12">
          <EmptyState
            title="Que veux-tu savoir ?"
            body="Pose une question sur tes repas, tes séances, ta charge ou ta récupération : ton coach relie l’alimentation et l’entraînement."
          />
          <View className="gap-s8">
            {SUGGESTED_PROMPTS[coach].map((q) => (
              <Pressable
                key={q}
                accessibilityRole="button"
                onPress={() => submit(q)}
                className="min-h-touch justify-center rounded-control bg-surface-2 px-s12 py-s8 active:opacity-80"
              >
                <Text variant="body">{q}</Text>
              </Pressable>
            ))}
          </View>
        </Card>
      ) : null}

      {(messages.data ?? []).map((m) => (
        <Message
          key={m.id}
          m={m}
          proposals={byMessage(m.id)}
          documents={(m.document_ids ?? []).map((id) => docNames.get(id) ?? 'Document')}
        />
      ))}
      {chat.pending ? (
        <Pending turn={chat.pending} proposals={unattached} onDismiss={chat.dismissError} />
      ) : null}

      <View className="gap-s8">
        <View className="flex-row items-start gap-s8">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Joindre un document"
            accessibilityHint="PDF, photo ou fichier texte de 5 Mo au plus. Seul son texte est conservé."
            accessibilityState={{ disabled: chat.busy || attachments.full }}
            disabled={chat.busy || attachments.full}
            onPress={() => void attachments.add()}
            className={`min-h-touch min-w-touch items-center justify-center rounded-control border border-line ${
              chat.busy || attachments.full ? 'opacity-50' : 'active:opacity-80'
            }`}
          >
            <Text variant="title">+</Text>
          </Pressable>
          <TextInput
            accessibilityLabel="Message au coach"
            accessibilityHint="Entrée pour envoyer."
            placeholder="Écris au coach…"
            placeholderTextColor="#8A919C"
            value={draft}
            onChangeText={setDraft}
            onFocus={reveal}
            onContentSizeChange={reveal}
            multiline
            maxLength={2000}
            returnKeyType="send"
            enterKeyHint="send"
            submitBehavior="submit"
            blurOnSubmit
            onSubmitEditing={() => submit()}
            className="min-h-touch flex-1 rounded-control border border-line bg-surface px-s12 py-s8 font-sans text-body text-ink"
          />
        </View>
        {attachments.items.length ? (
          <View className="gap-s8">
            {attachments.items.map((a) => (
              <AttachmentRow key={a.key} a={a} onRemove={() => attachments.remove(a.key)} />
            ))}
          </View>
        ) : null}
        <Text variant="caption">
          Le coach peut se tromper : écoute tes sensations et vérifie les étiquettes en cas
          d’allergie. Il ne remplace pas un avis médical.
        </Text>
      </View>
    </View>
  );
}

function Bubble({ role, children }: { role: 'user' | 'assistant'; children: React.ReactNode }) {
  return (
    <View
      className={`max-w-[92%] gap-s4 rounded-card px-s12 py-s8 ${
        role === 'user' ? 'self-end bg-surface-2' : 'self-start bg-surface'
      }`}
    >
      {children}
    </View>
  );
}

function DocumentNames({ names }: { names: readonly string[] }) {
  if (!names.length) return null;
  return (
    <View className="gap-s4">
      {names.map((n, i) => (
        <Text key={`${n}-${i}`} variant="caption" numberOfLines={1}>
          Document joint : {n}
        </Text>
      ))}
    </View>
  );
}

const ATTACHMENT_STATUS: Record<Attachment['status'], string> = {
  reading: 'Lecture en cours…',
  ready: 'Prêt à envoyer',
  error: 'Non joint',
};

function AttachmentRow({ a, onRemove }: { a: Attachment; onRemove: () => void }) {
  return (
    <View className="flex-row items-center gap-s8 rounded-control bg-surface-2 px-s12 py-s8">
      {a.status === 'reading' ? <ActivityIndicator /> : null}
      <View className="flex-1 gap-s4">
        <Text variant="body" numberOfLines={1}>
          {a.name}
        </Text>
        <Text
          variant="caption"
          className={a.status === 'error' ? 'text-error' : undefined}
          accessibilityRole={a.status === 'error' ? 'alert' : undefined}
        >
          {a.status === 'error'
            ? (a.error ?? ATTACHMENT_STATUS.error)
            : ATTACHMENT_STATUS[a.status]}
        </Text>
      </View>
      <Button
        label="Retirer"
        variant="outline"
        size={36}
        accessibilityLabel={`Retirer ${a.name}`}
        disabled={a.status === 'reading'}
        onPress={onRemove}
      />
    </View>
  );
}

function Message({
  m,
  proposals,
  documents,
}: {
  m: CoachMessageRow;
  proposals: CoachProposalRow[];
  documents: string[];
}) {
  return (
    <>
      <Bubble role={m.role}>
        <Text variant="body">{m.content}</Text>
        <DocumentNames names={documents} />
        {m.role === 'assistant' && m.tools_used.length ? (
          <Text variant="caption">
            Données consultées : {m.tools_used.length} source{m.tools_used.length > 1 ? 's' : ''}
          </Text>
        ) : null}
      </Bubble>
      {proposals.map((p) => (
        <ProposalCard key={p.id} p={p} />
      ))}
    </>
  );
}

function Pending({
  turn,
  proposals,
  onDismiss,
}: {
  turn: PendingTurn;
  proposals: CoachProposalRow[];
  onDismiss: () => void;
}) {
  return (
    <>
      <Bubble role="user">
        <Text variant="body">{turn.userText}</Text>
        <DocumentNames names={turn.documents} />
      </Bubble>
      <Bubble role="assistant">
        {turn.text ? <Text variant="body">{turn.text}</Text> : null}
        {turn.status || (!turn.text && !turn.error) ? (
          <View className="flex-row items-center gap-s8" accessibilityLiveRegion="polite">
            <ActivityIndicator />
            <Text variant="caption">{turn.status ?? 'Le coach réfléchit…'}</Text>
          </View>
        ) : null}
        {turn.error ? (
          <View className="gap-s8">
            <Text variant="body" className="text-error" accessibilityRole="alert">
              {turn.error}
            </Text>
            <Button label="Fermer" variant="outline" size={36} onPress={onDismiss} />
          </View>
        ) : null}
      </Bubble>
      {proposals.map((p) => (
        <ProposalCard key={p.id} p={p} />
      ))}
    </>
  );
}
