import { Button, Card, CardHeader, Chip, Text } from '@tandem/ui';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { CoachInlineChat } from '@/features/coach/CoachInlineChat';
import { useBriefsAllowed } from '@/features/coach/dailyBriefs';
import { useCoachChat, useDayConversation } from '@/features/coach/hooks';
import { useSportContext } from '@/features/sport/hooks';

// Pas de question d'alimentation dans l'onglet Sport (demande de Remi du 11/12/2026).
const QUICK_QUESTIONS = [
  'Comment aborder ma séance du jour ?',
  'Programme mes séances de la semaine.',
  'Je ne peux pas m’entraîner un jour, réorganise ma semaine.',
] as const;

/**
 * Coach entraînement de l'écran Sport (demande de Remi du 08/12/2026) : on échange avec lui dans
 * la carte même, sans ouvrir une autre fenêtre. Spécialiste de l'entraînement, il maîtrise aussi
 * la nutrition du sport, mais l’écran Sport ne propose pas de questions repas (Remi, 11/12/2026).
 */
export function SportCoachCard({ large = false }: { large?: boolean } = {}) {
  const allowed = useBriefsAllowed();
  const header = (
    <CardHeader title="Ton coach entraînement" right={<Chip label="Sport" variant="sport" />} />
  );
  if (allowed.pending)
    return (
      <Card className="gap-s12">
        {header}
        <ActivityIndicator accessibilityLabel="Chargement du coach" />
      </Card>
    );
  if (!allowed.consent)
    return (
      <Card className="gap-s12">
        {header}
        <Text variant="secondary">
          Active le coach IA : il programme tes séances et les ajuste à ta récupération.
        </Text>
        <Button
          label="Activer le coach IA"
          variant="outline"
          size={36}
          onPress={() => router.push('/profil/donnees')}
        />
      </Card>
    );
  return <SportCoachBody header={header} large={large} />;
}

function SportCoachBody({ header, large }: { header: React.ReactNode; large: boolean }) {
  const { today } = useSportContext();
  const day = useDayConversation('sport', today);
  const conversationId = day.data?.id ?? null;
  const chat = useCoachChat('sport', conversationId);
  useEffect(() => {
    if (conversationId && chat.conversationId !== conversationId && !chat.busy)
      chat.open(conversationId);
  }, [conversationId, chat]);
  const send = (q: string, preset: 'daily_review' | null = null) =>
    chat.send(q, preset, 'sport', [], today);
  const empty = !conversationId && !chat.conversationId && !chat.pending;

  return (
    // Grande zone de conversation sur l'écran Sport (demande de Remi du 11/12/2026).
    <Card
      className={`gap-s12 ${large ? 'min-h-[560px]' : ''}`}
      accessibilityLabel="Ton coach entraînement"
    >
      {header}
      {empty ? (
        large ? (
          <View className="max-w-[92%] self-start rounded-card bg-surface-2 px-s16 py-s12">
            <Text variant="body">
              Salut ! Je programme et j’ajuste tes séances selon ta semaine et ta récupération.
              Pose-moi ta question : rien ne change sans ta validation.
            </Text>
          </View>
        ) : (
          <Text variant="caption">
            Il programme et ajuste tes séances. Rien ne change sans ta validation.
          </Text>
        )
      ) : null}
      {large ? <View className="flex-1" /> : null}
      <CoachInlineChat
        chat={chat}
        conversationId={chat.conversationId ?? conversationId}
        quickQuestions={QUICK_QUESTIONS}
        placeholder="Ma séance de demain est-elle adaptée ?"
        send={(q) => send(q)}
        variant="sport"
        footer={
          <Button
            label="Point sur ma séance du jour"
            variant="secondary"
            size={36}
            disabled={chat.busy}
            onPress={() => void send('Fais-moi le point sur ma séance du jour.', 'daily_review')}
          />
        }
      />
    </Card>
  );
}
