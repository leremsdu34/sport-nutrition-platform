import { useState } from 'react';
import type { TextInputContentSizeChangeEvent } from 'react-native';

/**
 * Champ de saisie sur plusieurs lignes qui grandit avec le texte (demande de Remi du
 * 11/12/2026 : quand le message est long, on doit voir tout le texte). Hauteur entre `min` et
 * `max` (px) ; au-delà, le champ défile. Revient à `min` quand il est vidé.
 */
export function useAutoGrow(value: string | undefined, min: number, max: number) {
  const [content, setContent] = useState(min);
  const height = value ? Math.min(max, Math.max(min, Math.ceil(content))) : min;
  return {
    style: { height, textAlignVertical: 'top' as const },
    scrollEnabled: height >= max,
    onContentSizeChange: (e: TextInputContentSizeChangeEvent) =>
      // Marges intérieures du champ comprises (environ 24 px).
      setContent(e.nativeEvent.contentSize.height + 24),
  };
}
