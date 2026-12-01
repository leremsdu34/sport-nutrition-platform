import type { CoachMessageRow, CoachProposalRow } from '@tandem/api-client';
import { Button, Card, CardHeader, ChoiceChip, EmptyState, Text } from '@tandem/ui';
import { useState } from 'react';
import { ActivityIndicator, Pressable, TextInput, View } from 'react-native';

import { ProposalCard } from '@/features/coach/ProposalCard';
import {
  useAiConsent,
  useCoachChat,
  useConversations,
  useMessages,
  useProposals,
  type PendingTurn,
} from '@/features/coach/hooks';
import { COACH_AI_PROVIDER, SUGGESTED_PROMPTS } from '@/features/coach/labels';
import { SportScreen } from '@/features/sport/components';

/**
 * Coach IA (Phase 7, coach alimentaire) : conversation, bilans en un geste, propositions à
 * valider. Les chiffres viennent du moteur nutritionnel ; le coach interprète et propose.
 */
export default function CoachScreen() {
  const consent = useAiConsent();
  return (
    <SportScreen
      title="Coach IA"
      intro="Ton coach alimentaire lit tes données, calcule avec le moteur de l’app et te propose. Rien ne change sans ta validation."
    >
      {consent.isPending ? (
        <ActivityIndicator accessibilityLabel="Chargement" />
      ) : consent.granted ? (
        <Chat />
      ) : (
        <Card className="gap-s12">
          <CardHeader title="Activer le coach IA" />
          <Text variant="body">
            Le coach envoie au modèle d’IA {COACH_AI_PROVIDER}, depuis nos serveurs uniquement, ce
            dont il a besoin pour te répondre : ton profil alimentaire, tes objectifs, ton journal
            et tes séances. Tes messages sont conservés 12 mois au plus ; tu peux tout effacer en
            retirant ton accord dans Profil › Paramètres.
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

function Chat() {
  const chat = useCoachChat();
  const conversations = useConversations();
  const messages = useMessages(chat.conversationId);
  const proposals = useProposals(chat.conversationId);
  const [draft, setDraft] = useState('');

  const submit = (text = draft) => {
    if (!text.trim() || chat.busy) return;
    setDraft('');
    void chat.send(text);
  };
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
          onPress={() => void chat.send('Fais-moi le bilan de ma journée.', 'daily_review')}
        />
        <Button
          label="Bilan de la semaine"
          variant="secondary"
          size={36}
          disabled={chat.busy}
          onPress={() => void chat.send('Fais-moi le bilan de ma semaine.', 'weekly_review')}
        />
        {chat.conversationId ? (
          <Button
            label="Nouvelle conversation"
            variant="outline"
            size={36}
            disabled={chat.busy}
            onPress={() => chat.open(null)}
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
                onPress={() => chat.open(c.id)}
              />
            ))}
          </View>
        </View>
      ) : null}

      {empty ? (
        <Card className="gap-s12">
          <EmptyState
            title="Que veux-tu savoir ?"
            body="Pose une question sur tes repas, tes objectifs ou tes séances."
          />
          <View className="gap-s8">
            {SUGGESTED_PROMPTS.map((q) => (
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
        <Message key={m.id} m={m} proposals={byMessage(m.id)} />
      ))}
      {chat.pending ? (
        <Pending turn={chat.pending} proposals={unattached} onDismiss={chat.dismissError} />
      ) : null}

      <View className="gap-s8">
        <TextInput
          accessibilityLabel="Message au coach"
          placeholder="Écris au coach…"
          placeholderTextColor="#8A919C"
          value={draft}
          onChangeText={setDraft}
          multiline
          maxLength={2000}
          onSubmitEditing={() => submit()}
          className="min-h-[72px] rounded-control border border-line bg-surface px-s12 py-s8 font-sans text-body text-ink"
        />
        <Button
          label="Envoyer"
          variant="nutrition"
          disabled={chat.busy || !draft.trim()}
          loading={chat.busy}
          onPress={() => submit()}
        />
        <Text variant="caption">
          Le coach peut se tromper : vérifie les étiquettes en cas d’allergie. Il ne remplace pas un
          avis médical.
        </Text>
      </View>
    </View>
  );
}

function Bubble({ role, children }: { role: 'user' | 'assistant'; children: React.ReactNode }) {
  return (
    <View
      className={`max-w-[92%] gap-s4 rounded-card px-s12 py-s8 ${
        role === 'user' ? 'self-end bg-nutrition/15' : 'self-start bg-surface'
      }`}
    >
      {children}
    </View>
  );
}

function Message({ m, proposals }: { m: CoachMessageRow; proposals: CoachProposalRow[] }) {
  return (
    <>
      <Bubble role={m.role}>
        <Text variant="body">{m.content}</Text>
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
