import type { IconName } from '@tandem/ui';
import { useEffect } from 'react';
import { create } from 'zustand';

/** Bouton supplémentaire de la barre du haut, placé à gauche du « + » (ex. réglages Nutrition). */
export interface TopBarAction {
  icon: IconName;
  label: string;
  onPress: () => void;
}

export const useTopBarActions = create<Partial<Record<string, TopBarAction>>>(() => ({}));

/** Déclare le bouton de la barre du haut d'une rubrique tant que son écran est monté. */
export function useTopBarAction(section: string, action: TopBarAction) {
  const { icon, label, onPress } = action;
  useEffect(() => {
    useTopBarActions.setState({ [section]: { icon, label, onPress } });
    return () => useTopBarActions.setState({ [section]: undefined });
  }, [section, icon, label, onPress]);
}
