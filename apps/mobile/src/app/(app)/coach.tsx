import type { CoachMessageRow, CoachProposalRow } from '@tandem/api-client';
import { COACH_KINDS, coachUsageSummary, renewalLabel, type CoachKind } from '@tandem/domain';
import { Button, Card, CardHeader, Icon, Text, semantic } from '@tandem/ui';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  TextInput,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GradientFill } from '@/components/Gradient';
import { HeroRoundButton, onHero } from '@/components/HeroParts';
import { useKeyboardAwareScroll } from '@/components/keyboard';
import {
  CoachAvatar,
  CoachBubble,
  DaySeparator,
  TypingDots,
  UserBubble,
  dayLabel,
  hhmm,
} from '@/features/coach/ChatBubbles';
import { useBriefRun, useDayBrief, useGenerateBrief } from '@/features/coach/dailyBriefs';
import { ProposalCard } from '@/features/coach/ProposalCard';
import {
  useAiConsent,
  useAttachments,
  useCoachChat,
  useCoachService,
  useCoachUsage,
  useConversationDocuments,
  useConversations,
  useMessages,
  useProposals,
  type Attachment,
  type PendingTurn,
} from '@/features/coach/hooks';
import { COACH_AI_PROVIDER, SUGGESTED_PROMPTS } from '@/features/coach/labels';
import { useThemeScheme } from '@/features/profile/use-theme-scheme';
import { SportScreen } from '@/features/sport/components';
import { useSportContext } from '@/features/sport/hooks';

/** Attend qu'aucune synthèse ne soit en préparation (bilan du jour lancé à l'ouverture). */
function briefIdle(): Promise<void> {
  return new Promise((resolve) => {
    if (!useBriefRun.getState().running) return resolve();
    const unsubscribe = useBriefRun.subscribe((st) => {
      if (!st.running) {
        unsubscribe();
        resolve();
      }
    });
  });
}

/**
 * Onglet Coach en format conversation (demande de Remi du 11/12/2026) : en-tête du coach,
 * fil de messages en bulles (coach à gauche avec son avatar, toi à droite), séparateurs de
 * jour et heures, indicateur « en train d'écrire », réponses rapides et zone de saisie fixée
 * en bas. Un seul coach pour l'alimentation et l'entraînement (08/12/2026) ; une conversation
 * ouverte depuis une carte reste avec le coach qui l'a commencée. Le bilan du jour est celui
 * de l'Accueil : un seul par jour.
 */
export default function CoachScreen() {
  const consent = useAiConsent();
  const params = useLocalSearchParams<{
    coach?: string;
    question?: string;
    conversation?: string;
    screen?: string;
  }>();
  // Conversation à ouvrir (bilan du jour de l'Accueil, bilan de la semaine, historique).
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

  if (consent.granted)
    return (
      <Chat
        key={`${coach}-${question}-${conversation ?? ''}`}
        coach={coach}
        initialDraft={question}
        initialConversation={conversation}
        screen={screen}
      />
    );
  return (
    <SportScreen title="Coach IA">
      {consent.isPending ? (
        <ActivityIndicator accessibilityLabel="Chargement" />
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

const COACH_SUBTITLE: Record<CoachKind, string> = {
  global: 'Alimentation et entraînement',
  nutrition: 'Ton coach nutrition',
  sport: 'Ton coach entraînement',
};

/** Distance au bas du fil en dessous de laquelle le fil suit les nouveaux messages. */
const STICK_TO_BOTTOM_PX = 120;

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
  const insets = useSafeAreaInsets();
  const scheme = useThemeScheme();
  const chat = useCoachChat(coach, initialConversation);
  const conversations = useConversations(null);
  const messages = useMessages(chat.conversationId);
  const proposals = useProposals(chat.conversationId);
  const documents = useConversationDocuments(chat.conversationId);
  const attachments = useAttachments(coach);
  const day = useDayBrief();
  const generate = useGenerateBrief();
  const [draft, setDraft] = useState(initialDraft);
  const [history, setHistory] = useState(false);
  const [waitingDay, setWaitingDay] = useState(false);
  // Le fil suit les nouveaux messages tant qu'on est en bas (pas quand on relit plus haut).
  const [stick, setStick] = useState(true);
  const service = useCoachService();
  const { today } = useSportContext();
  // Zone couverte par le clavier (Android bord à bord : la fenêtre n'est pas redimensionnée).
  const { frameRef, inset } = useKeyboardAwareScroll();
  const listRef = useRef<ComponentRef<typeof ScrollView>>(null);

  const current = conversations.data?.find((c) => c.id === chat.conversationId);
  const title =
    chat.conversationId && day.brief?.conversation.id === chat.conversationId
      ? 'Bilan du jour'
      : (current?.title ?? null);

  // « Bilan du jour » : le bilan unique de l'Accueil, ouvert ici ; demandé s'il n'existe pas.
  const openConversation = (id: string, kind: CoachKind) => {
    setStick(true);
    if (kind === coach) chat.open(id);
    else router.setParams({ coach: kind, conversation: id, question: '' });
  };
  const openDayBrief = async () => {
    setHistory(false);
    if (day.brief && day.message) return openConversation(day.brief.conversation.id, 'global');
    if (!service || waitingDay) return;
    setWaitingDay(true);
    try {
      await briefIdle();
      let b = (await service.listDailyBriefs(today)).find((x) => x.brief === 'day');
      if (!b?.versions) {
        await generate('day');
        b = (await service.listDailyBriefs(today)).find((x) => x.brief === 'day');
      }
      if (b?.versions) openConversation(b.conversation.id, 'global');
    } finally {
      setWaitingDay(false);
    }
  };

  const submit = (typed = draft) => {
    const docs = attachments.ready;
    const text =
      typed.trim() ||
      (docs.length > 1 ? 'Analyse ces documents.' : docs.length ? 'Analyse ce document.' : '');
    if (!text || chat.busy || attachments.reading) return;
    setDraft('');
    setHistory(false);
    attachments.clear();
    setStick(true);
    void chat.send(text, null, screen, docs);
  };
  const newConversation = () => {
    setHistory(false);
    setWaitingDay(false);
    if (coach === 'global') chat.open(null);
    else router.setParams({ coach: 'global', conversation: '', question: '' });
  };

  const docNames = new Map((documents.data ?? []).map((d) => [d.id, d.name]));
  const byMessage = (id: string) => (proposals.data ?? []).filter((p) => p.message_id === id);
  const unattached = (proposals.data ?? []).filter(
    (p) => !p.message_id && chat.pending?.proposals.includes(p.id),
  );
  const list = messages.data ?? [];
  const empty = !chat.conversationId && !chat.pending && !waitingDay;

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    const near =
      contentSize.height - contentOffset.y - layoutMeasurement.height < STICK_TO_BOTTOM_PX;
    if (near !== stick) setStick(near);
  };
  const follow = () => {
    if (stick && !empty && !history) listRef.current?.scrollToEnd({ animated: true });
  };
  useEffect(() => {
    if (inset) listRef.current?.scrollToEnd({ animated: true });
  }, [inset]);

  const quick = [
    { label: 'Bilan du jour', onPress: () => void openDayBrief() },
    {
      label: 'Bilan de la semaine',
      onPress: () => {
        setStick(true);
        void chat.send('Fais-moi le bilan de ma semaine.', 'weekly_review', screen);
      },
    },
    ...(empty
      ? []
      : SUGGESTED_PROMPTS[coach].slice(0, 2).map((q) => ({ label: q, onPress: () => submit(q) }))),
  ];

  return (
    <View ref={frameRef} className="flex-1 bg-bg" collapsable={false}>
      {/* En-tête du coach (direction « Immersif ») : avatar, nom, historique, nouvelle. */}
      <View className="relative overflow-hidden rounded-b-sheet" style={{ paddingTop: insets.top }}>
        <GradientFill name="hero" />
        <View className="w-full max-w-[860px] gap-s12 self-center px-s16 pb-s16 pt-s12">
          <View className="flex-row items-center gap-s12">
            <View className="rounded-pill p-[3px]" style={{ backgroundColor: `${onHero}40` }}>
              <CoachAvatar size={44} />
            </View>
            <View className="flex-1">
              <Text
                accessibilityRole="header"
                className="font-extrabold text-[22px] leading-[27px]"
                style={{ color: onHero }}
                numberOfLines={1}
              >
                Ton coach
              </Text>
              <Text
                className="font-medium text-[13.5px] leading-[18px]"
                style={{ color: onHero, opacity: 0.9 }}
                numberOfLines={1}
              >
                {title ?? COACH_SUBTITLE[coach]}
              </Text>
            </View>
            <HeroRoundButton
              label={history ? 'Revenir à la conversation' : 'Conversations précédentes'}
              onPress={() => setHistory((h) => !h)}
            >
              <Icon name={history ? 'close' : 'history'} size={20} color={onHero} />
            </HeroRoundButton>
            <HeroRoundButton label="Nouvelle conversation" onPress={newConversation}>
              <Icon name="plus" size={20} strokeWidth={2.6} color={onHero} />
            </HeroRoundButton>
          </View>
          <UsageMeter />
        </View>
      </View>

      <ScrollView
        ref={listRef}
        className="flex-1"
        contentContainerClassName="w-full max-w-[860px] grow gap-s12 self-center px-s16 py-s16"
        keyboardShouldPersistTaps="handled"
        onScroll={onScroll}
        scrollEventThrottle={64}
        onContentSizeChange={follow}
      >
        {history ? (
          <History
            conversations={conversations.data ?? []}
            dayBrief={day.brief && day.message ? day.brief.conversation.id : null}
            onOpen={(id, kind) => {
              setHistory(false);
              openConversation(id, kind);
            }}
          />
        ) : empty ? (
          <Welcome onAsk={(q) => submit(q)} coach={coach} busy={chat.busy} />
        ) : (
          <>
            {messages.isPending && chat.conversationId ? (
              <ActivityIndicator accessibilityLabel="Chargement de la conversation" />
            ) : null}
            {list.map((m, i) => {
              const prev = list[i - 1];
              const newDay = !prev || dayLabel(prev.created_at) !== dayLabel(m.created_at);
              return (
                <View key={m.id} className="gap-s12">
                  {newDay ? <DaySeparator label={dayLabel(m.created_at)} /> : null}
                  <Message
                    m={m}
                    proposals={byMessage(m.id)}
                    documents={(m.document_ids ?? []).map((id) => docNames.get(id) ?? 'Document')}
                  />
                </View>
              );
            })}
            {chat.pending ? (
              <Pending turn={chat.pending} proposals={unattached} onDismiss={chat.dismissError} />
            ) : null}
            {waitingDay && !chat.pending ? (
              <CoachBubble>
                <TypingDots />
                <Text variant="caption">Je prépare ton bilan du jour…</Text>
              </CoachBubble>
            ) : null}
          </>
        )}
      </ScrollView>

      {/* Réponses rapides et zone de saisie, fixées en bas. */}
      <View className="border-t border-line bg-surface">
        <View className="w-full max-w-[860px] gap-s8 self-center pb-s12 pt-s8">
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerClassName="gap-s8 px-s16"
          >
            {quick.map((q) => (
              <Pressable
                key={q.label}
                accessibilityRole="button"
                accessibilityState={{ disabled: chat.busy }}
                disabled={chat.busy}
                onPress={q.onPress}
                className={`min-h-[36px] justify-center rounded-pill border border-line bg-surface-2 px-s12 ${
                  chat.busy ? 'opacity-50' : 'active:opacity-80'
                }`}
              >
                <Text
                  className="font-semibold text-[13.5px] leading-[18px] text-ink"
                  numberOfLines={1}
                >
                  {q.label}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
          {attachments.items.length ? (
            <View className="gap-s8 px-s16">
              {attachments.items.map((a) => (
                <AttachmentRow key={a.key} a={a} onRemove={() => attachments.remove(a.key)} />
              ))}
            </View>
          ) : null}
          <View className="flex-row items-end gap-s8 px-s16">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Joindre un document"
              accessibilityHint="PDF, photo ou fichier texte de 5 Mo au plus. Seul son texte est conservé."
              accessibilityState={{ disabled: chat.busy || attachments.full }}
              disabled={chat.busy || attachments.full}
              onPress={() => void attachments.add()}
              className={`h-[44px] w-[44px] items-center justify-center rounded-pill bg-surface-2 ${
                chat.busy || attachments.full ? 'opacity-50' : 'active:opacity-80'
              }`}
            >
              <Icon name="attach" size={20} color={semantic['ink-2'][scheme]} />
            </Pressable>
            <TextInput
              accessibilityLabel="Message au coach"
              accessibilityHint="Entrée pour envoyer."
              placeholder="Écris à ton coach…"
              placeholderTextColor={semantic['ink-2'][scheme]}
              value={draft}
              onChangeText={setDraft}
              onFocus={() => listRef.current?.scrollToEnd({ animated: true })}
              multiline
              numberOfLines={1}
              maxLength={2000}
              returnKeyType="send"
              enterKeyHint="send"
              submitBehavior="submit"
              blurOnSubmit
              onSubmitEditing={() => submit()}
              className="max-h-[132px] min-h-[44px] flex-1 rounded-[22px] border border-line bg-bg px-s16 py-[11px] font-sans text-body text-ink"
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Envoyer"
              accessibilityState={{
                disabled: chat.busy || (!draft.trim() && !attachments.ready.length),
              }}
              disabled={chat.busy || (!draft.trim() && !attachments.ready.length)}
              onPress={() => submit()}
              className={`h-[44px] w-[44px] items-center justify-center rounded-pill bg-energy ${
                chat.busy || (!draft.trim() && !attachments.ready.length)
                  ? 'opacity-40'
                  : 'active:opacity-80'
              }`}
            >
              {chat.busy ? (
                <ActivityIndicator color={semantic['on-energy'][scheme]} />
              ) : (
                <Icon
                  name="send"
                  size={20}
                  strokeWidth={2.6}
                  color={semantic['on-energy'][scheme]}
                />
              )}
            </Pressable>
          </View>
        </View>
      </View>
      {inset ? <View style={{ height: inset }} /> : null}
    </View>
  );
}

/**
 * Usage du coach ce mois-ci (demande de Remi du 11/12/2026) : part de la limite mensuelle
 * utilisée et date de renouvellement, sur l'en-tête.
 */
function UsageMeter() {
  const usage = useCoachUsage();
  const summary = useMemo(
    () => (usage.data ? coachUsageSummary(usage.data, new Date()) : null),
    [usage.data],
  );
  if (!summary || !usage.data) return null;
  const pct = Math.round(summary.ratio * 100);
  const label = summary.reached
    ? `Limite du mois atteinte · de retour le ${renewalLabel(new Date())}`
    : `Coach ce mois-ci : ${pct} % utilisé · ${usage.data.todayMessages}/${usage.data.dailyLimit} messages aujourd’hui`;
  return (
    <View
      className="gap-[6px]"
      accessible
      accessibilityLabel={`${label}. Renouvellement le ${renewalLabel(new Date())}.`}
    >
      <View
        className="h-[6px] overflow-hidden rounded-pill"
        style={{ backgroundColor: `${onHero}40` }}
      >
        <View
          className="h-full rounded-pill"
          style={{ width: `${Math.max(2, pct)}%`, backgroundColor: onHero }}
        />
      </View>
      <Text
        className="font-medium text-[12px] leading-[16px]"
        style={{ color: onHero, opacity: 0.92 }}
        numberOfLines={1}
      >
        {label}
      </Text>
    </View>
  );
}

/** Accueil de la conversation : message du coach et questions en un geste. */
function Welcome({
  onAsk,
  coach,
  busy,
}: {
  onAsk: (q: string) => void;
  coach: CoachKind;
  busy: boolean;
}) {
  return (
    <View className="gap-s12">
      <CoachBubble text="Salut ! Je relie tes repas à tes séances, à ta charge et à ta récupération. Pose-moi ta question : je te réponds avec tes chiffres, des aliments précis et leurs quantités. Rien ne change sans ta validation." />
      <View className="gap-s8 pl-[38px]">
        {SUGGESTED_PROMPTS[coach].slice(0, 4).map((q) => (
          <Pressable
            key={q}
            accessibilityRole="button"
            disabled={busy}
            onPress={() => onAsk(q)}
            className="self-start rounded-[18px] border border-energy bg-surface px-s12 py-s8 active:opacity-80"
          >
            <Text className="font-semibold text-[14px] leading-[19px] text-energy">{q}</Text>
          </Pressable>
        ))}
      </View>
      <Text variant="caption" className="pt-s8 text-center">
        Le coach peut se tromper : écoute tes sensations et vérifie les étiquettes en cas
        d’allergie. Il ne remplace pas un avis médical.
      </Text>
    </View>
  );
}

/** Conversations précédentes, la plus récente d'abord. */
function History({
  conversations,
  dayBrief,
  onOpen,
}: {
  conversations: { id: string; coach: CoachKind; title: string | null; last_message_at: string }[];
  dayBrief: string | null;
  onOpen: (id: string, coach: CoachKind) => void;
}) {
  const chevron = semantic['ink-2'][useThemeScheme()];
  const rows = [
    ...(dayBrief
      ? [
          {
            id: dayBrief,
            coach: 'global' as CoachKind,
            title: 'Bilan du jour',
            when: 'Aujourd’hui',
          },
        ]
      : []),
    ...conversations.map((c) => ({
      id: c.id,
      coach: c.coach,
      title: c.title ?? 'Conversation',
      when: `${dayLabel(c.last_message_at)} · ${hhmm(c.last_message_at)}`,
    })),
  ];
  return (
    <View className="gap-s8">
      <Text variant="label">Conversations précédentes</Text>
      {rows.length ? null : <Text variant="secondary">Aucune conversation pour l’instant.</Text>}
      {rows.map((r) => (
        <Pressable
          key={r.id}
          accessibilityRole="button"
          onPress={() => onOpen(r.id, r.coach)}
          className="flex-row items-center gap-s12 rounded-card border border-line bg-surface px-s12 py-s12 active:opacity-80"
        >
          <CoachAvatar size={32} />
          <View className="flex-1">
            <Text variant="body" className="font-semibold" numberOfLines={1}>
              {r.title}
            </Text>
            <Text variant="caption" numberOfLines={1}>
              {r.coach === 'global' ? '' : `${COACH_SUBTITLE[r.coach]} · `}
              {r.when}
            </Text>
          </View>
          <Icon name="chevron" size={18} color={chevron} />
        </Pressable>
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
  if (m.role === 'user')
    return <UserBubble text={m.content} time={hhmm(m.created_at)} documents={documents} />;
  const sources = m.tools_used.length;
  return (
    <View className="gap-s8">
      <CoachBubble
        text={m.content}
        time={`${hhmm(m.created_at)}${sources ? ` · ${sources} source${sources > 1 ? 's' : ''} consultée${sources > 1 ? 's' : ''}` : ''}`}
      />
      {proposals.length ? (
        <View className="gap-s8 pl-[38px]">
          {proposals.map((p) => (
            <ProposalCard key={p.id} p={p} />
          ))}
        </View>
      ) : null}
    </View>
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
    <View className="gap-s12">
      <UserBubble text={turn.userText} documents={turn.documents} />
      <CoachBubble text={turn.text || undefined}>
        {turn.status || (!turn.text && !turn.error) ? (
          <View className="gap-s4" accessibilityLiveRegion="polite">
            <TypingDots />
            {turn.status ? <Text variant="caption">{turn.status}</Text> : null}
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
      </CoachBubble>
      {proposals.length ? (
        <View className="gap-s8 pl-[38px]">
          {proposals.map((p) => (
            <ProposalCard key={p.id} p={p} />
          ))}
        </View>
      ) : null}
    </View>
  );
}
