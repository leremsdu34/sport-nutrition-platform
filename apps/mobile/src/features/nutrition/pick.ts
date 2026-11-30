import type { FoodBasis, NutrientValues, QuantityUnit } from '@tandem/domain';
import { create } from 'zustand';

/**
 * Choix d'un aliment pour un éditeur (recette, modèle) : l'écran de quantité dépose la ligne
 * choisie ici, l'éditeur la reprend en revenant au premier plan.
 */
export interface PickedLine {
  foodItemId: string | null;
  recipeId: string | null;
  quantity: number;
  unit: QuantityUnit;
  portionLabel: string | null;
  grams: number;
  mealSlot: string | null;
}

interface PickState {
  picked: PickedLine[];
  push: (l: PickedLine) => void;
  take: () => PickedLine[];
}

export const usePick = create<PickState>((set, get) => ({
  picked: [],
  push: (l) => set({ picked: [...get().picked, l] }),
  take: () => {
    const out = get().picked;
    if (out.length) set({ picked: [] });
    return out;
  },
}));

/** Brouillon d'aliment issu d'un code-barres (Open Food Facts), à vérifier avant enregistrement. */
export interface FoodDraft {
  barcode: string;
  source: 'user' | 'off';
  name: string;
  brand: string | null;
  basis: FoodBasis;
  nutrients: NutrientValues | null;
  missing: string[];
  perServingOnly: boolean;
}
export const useFoodDraft = create<{ draft: FoodDraft | null }>(() => ({ draft: null }));
