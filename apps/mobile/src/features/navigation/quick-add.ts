import { create } from 'zustand';

/** Ouverture de la feuille « Ajouter » (bouton + de la barre du haut). */
export const useQuickAdd = create<{ open: boolean }>(() => ({ open: false }));
export const openQuickAdd = () => useQuickAdd.setState({ open: true });
export const closeQuickAdd = () => useQuickAdd.setState({ open: false });
