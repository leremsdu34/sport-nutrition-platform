import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, type ComponentRef } from 'react';
import type { View } from 'react-native';
import { create } from 'zustand';

import { useScreenScroll } from '@/components/keyboard';

/**
 * Rester sur le repas en cours de saisie (demande de Remi du 11/12/2026) : au « + » d'un repas
 * (ou à l'appui sur un aliment), on retient la place du repas à l'écran ; au retour dans
 * Nutrition, une fois l'aliment enregistré, on fait défiler pour remettre ce repas au même
 * endroit, au lieu de revenir en haut ou sur un autre repas.
 */

/** Repas retenu : sa clé et la distance entre le haut de la zone de défilement et le repas. */
interface Anchor {
  key: string;
  top: number;
}

const useAnchorStore = create<{ anchor: Anchor | null }>(() => ({ anchor: null }));

/** Durée pendant laquelle on suit la mise en page au retour (données rechargées, repas agrandi). */
const RESTORE_MS = 1500;
/** Écart toléré avant de faire défiler, pour ne pas bouger un écran déjà en place. */
const TOLERANCE = 4;

type Node = ComponentRef<typeof View>;

export function useMealAnchor() {
  const scroll = useScreenScroll();
  const cards = useRef(new Map<string, Node>());
  const until = useRef(0);

  const restore = useCallback(
    (key?: string) => {
      const anchor = useAnchorStore.getState().anchor;
      if (!anchor || !scroll || Date.now() > until.current || (key && key !== anchor.key)) return;
      const card = cards.current.get(anchor.key);
      const frame = scroll.frameRef.current;
      if (!card || !frame) return;
      frame.measureInWindow((_fx, frameY) =>
        card.measureInWindow((_cx, cardY) => {
          const delta = cardY - frameY - anchor.top;
          if (Math.abs(delta) <= TOLERANCE) return;
          const y = Math.max(0, scroll.offset.current + delta);
          scroll.offset.current = y;
          scroll.scrollRef.current?.scrollTo({ y, animated: false });
        }),
      );
    },
    [scroll],
  );

  useFocusEffect(
    useCallback(() => {
      const anchor = useAnchorStore.getState().anchor;
      if (!anchor) return;
      until.current = Date.now() + RESTORE_MS;
      // Plusieurs essais : l'écran peut bouger après le retour (rechargement, clavier qui se ferme).
      const timers = [0, 150, 400, 800, RESTORE_MS - 100].map((ms) =>
        setTimeout(() => restore(), ms),
      );
      timers.push(
        setTimeout(() => {
          if (useAnchorStore.getState().anchor === anchor)
            useAnchorStore.setState({ anchor: null });
        }, RESTORE_MS),
      );
      return () => timers.forEach(clearTimeout);
    }, [restore]),
  );

  /** Retient la place du repas, puis lance `then` (l'ouverture de la saisie). */
  const remember = useCallback(
    (key: string, then: () => void) => {
      const card = cards.current.get(key);
      const frame = scroll?.frameRef.current;
      if (!card || !frame) {
        useAnchorStore.setState({ anchor: null });
        then();
        return;
      }
      frame.measureInWindow((_fx, frameY) =>
        card.measureInWindow((_cx, cardY) => {
          useAnchorStore.setState({ anchor: { key, top: cardY - frameY } });
          then();
        }),
      );
    },
    [scroll],
  );

  /** Propriétés à poser sur la vue qui entoure la carte du repas. */
  const register = useCallback(
    (key: string) => ({
      ref: (node: Node | null) => {
        if (node) cards.current.set(key, node);
        else cards.current.delete(key);
      },
      onLayout: () => restore(key),
      collapsable: false,
    }),
    [restore],
  );

  return { remember, register };
}
