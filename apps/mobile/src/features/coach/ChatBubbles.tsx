import { parseCoachText, type CoachSpan } from '@tandem/domain';
import { Icon, Text, semantic } from '@tandem/ui';
import { useEffect, useState, type ReactNode } from 'react';
import { Animated, View } from 'react-native';

import { GradientFill } from '@/components/Gradient';

/**
 * Bulles de conversation du coach (demande de Remi du 11/12/2026 : un coach « sous format
 * conversation »). Coach à gauche avec son avatar en dégradé, utilisateur à droite sur l'accent
 * d'action, heure sous chaque bulle, indicateur « en train d'écrire ». Communes à l'onglet
 * Coach et aux cartes du coach (Nutrition, Sport).
 */

/** Texte du coach pour une carte : sans gras ni titres ; « - » devient une ligne à puce. */
export function coachTextLines(text: string): { bullet: boolean; text: string }[] {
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

/** Segments d'une ligne : le gras du coach (chiffres clés) rendu en gras. */
function Spans({ spans }: { spans: readonly CoachSpan[] }) {
  return spans.map((s, i) =>
    s.bold ? (
      <Text key={i} variant="body" className="font-bold">
        {s.text}
      </Text>
    ) : (
      s.text
    ),
  );
}

/**
 * Texte du coach mis en forme (demande de Remi du 16/12/2026 : compte rendu hiérarchisé,
 * gras, émoticônes) : intertitres en gras avec un filet au-dessus, puces et sous-puces,
 * listes numérotées, chiffres clés en gras, recommandation « 👉 » encadrée.
 */
export function CoachText({ text }: { text: string }) {
  return (
    <View className="gap-s4">
      {parseCoachText(text).map((b, i) => {
        if (b.kind === 'heading')
          return (
            <View key={i} className={i === 0 ? '' : 'mt-s8 border-t border-line pt-s12'}>
              <Text variant="heading" accessibilityRole="header">
                {b.text}
              </Text>
            </View>
          );
        if (b.kind === 'bullet')
          return (
            <View key={i} className={`flex-row gap-s8 ${b.depth === 1 ? 'pl-[22px]' : 'pl-s4'}`}>
              <Text variant="body" className={b.depth === 1 ? 'text-ink-2' : 'text-energy'}>
                {b.depth === 1 ? '◦' : '•'}
              </Text>
              <Text variant="body" className="flex-1">
                <Spans spans={b.spans} />
              </Text>
            </View>
          );
        if (b.kind === 'numbered')
          return (
            <View key={i} className="flex-row gap-s8 pl-s4">
              <Text variant="body" className="font-bold text-energy">
                {b.n}.
              </Text>
              <Text variant="body" className="flex-1">
                <Spans spans={b.spans} />
              </Text>
            </View>
          );
        if (b.kind === 'callout')
          return (
            <View key={i} className="mt-s4 rounded-[14px] bg-energy/10 px-s12 py-s8">
              <Text variant="body" className="font-semibold">
                <Spans spans={b.spans} />
              </Text>
            </View>
          );
        return (
          <Text key={i} variant="body">
            <Spans spans={b.spans} />
          </Text>
        );
      })}
    </View>
  );
}

/** Heure locale « 08:42 » d'un message. */
export function hhmm(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** « Aujourd'hui », « Hier » ou « mardi 9 décembre » pour séparer les jours. */
export function dayLabel(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const key = (x: Date) => `${x.getFullYear()}-${x.getMonth()}-${x.getDate()}`;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (key(d) === key(now)) return 'Aujourd’hui';
  if (key(d) === key(yesterday)) return 'Hier';
  return d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
}

/** Avatar du coach : pastille ronde en dégradé bleu ciel avec la bulle du coach. */
export function CoachAvatar({ size = 30 }: { size?: number }) {
  return (
    <View
      className="items-center justify-center overflow-hidden rounded-pill"
      style={{ width: size, height: size }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <GradientFill name="sky" />
      <View>
        <Icon name="coach" size={Math.round(size * 0.55)} color={semantic.surface.light} />
      </View>
    </View>
  );
}

/** Bulle du coach : avatar, texte mis en forme (intertitres, gras, puces), heure en dessous. */
export function CoachBubble({
  text,
  time,
  compact = false,
  children,
}: {
  text?: string;
  time?: string | null;
  compact?: boolean;
  children?: ReactNode;
}) {
  return (
    <View className="flex-row items-end gap-s8 self-start" style={{ maxWidth: '94%' }}>
      {compact ? null : <CoachAvatar />}
      <View className="shrink gap-s4">
        <View
          className="gap-s8 rounded-[20px] rounded-bl-[6px] border border-line bg-surface px-[14px] py-s12"
          accessibilityLabel={text ? `Ton coach : ${text.replace(/\*\*|^#+\s*/gm, '')}` : undefined}
        >
          {text ? <CoachText text={text} /> : null}
          {children}
        </View>
        {time ? (
          <Text variant="caption" className="pl-s4 text-[11.5px]">
            Coach · {time}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** Bulle de l'utilisateur : à droite, sur l'accent d'action. */
export function UserBubble({
  text,
  time,
  documents = [],
}: {
  text: string;
  time?: string | null;
  documents?: readonly string[];
}) {
  return (
    <View className="gap-s4 self-end" style={{ maxWidth: '86%' }}>
      <View className="gap-s4 rounded-[20px] rounded-br-[6px] bg-energy px-[14px] py-s8">
        <Text variant="body" className="text-on-energy">
          {text}
        </Text>
        {documents.map((n, i) => (
          <Text
            key={`${n}-${i}`}
            variant="caption"
            className="text-on-energy opacity-90"
            numberOfLines={1}
          >
            Document joint : {n}
          </Text>
        ))}
      </View>
      {time ? (
        <Text variant="caption" className="self-end pr-s4 text-[11.5px]">
          {time}
        </Text>
      ) : null}
    </View>
  );
}

/** Trois points qui s'animent pendant que le coach prépare sa réponse. */
export function TypingDots() {
  const [values] = useState(() => [0, 1, 2].map(() => new Animated.Value(0.3)));
  useEffect(() => {
    const loops = values.map((v, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(i * 160),
          Animated.timing(v, { toValue: 1, duration: 320, useNativeDriver: true }),
          Animated.timing(v, { toValue: 0.3, duration: 320, useNativeDriver: true }),
          Animated.delay((2 - i) * 160),
        ]),
      ),
    );
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [values]);
  return (
    <View className="flex-row items-center gap-[5px] py-s4" accessibilityLabel="Ton coach écrit">
      {values.map((v, i) => (
        <Animated.View
          key={i}
          className="h-[8px] w-[8px] rounded-pill bg-ink-2"
          style={{ opacity: v }}
        />
      ))}
    </View>
  );
}

/** Séparateur de jour entre deux messages. */
export function DaySeparator({ label }: { label: string }) {
  return (
    <View className="flex-row items-center gap-s8 py-s4">
      <View className="h-px flex-1 bg-line" />
      <Text variant="caption" className="text-[12px]">
        {label}
      </Text>
      <View className="h-px flex-1 bg-line" />
    </View>
  );
}
