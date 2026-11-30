import type { IconName } from '@tandem/ui';
import { usePathname } from 'expo-router';

import { useSessionStore } from '@/lib/session';

/** Les 7 rubriques (spec Phase 1) : nom de route des onglets, chemin, titre, pictogramme. */
export const sections = [
  { name: 'index', path: '/', title: 'Accueil', short: 'Accueil', icon: 'accueil' },
  { name: 'sport', path: '/sport', title: 'Sport', short: 'Sport', icon: 'sport' },
  {
    name: 'nutrition',
    path: '/nutrition',
    title: 'Nutrition',
    short: 'Nutrition',
    icon: 'nutrition',
  },
  {
    name: 'recuperation',
    path: '/recuperation',
    title: 'Récupération',
    short: 'Récup.',
    icon: 'recuperation',
  },
  {
    name: 'progression',
    path: '/progression',
    title: 'Progression',
    short: 'Progrès',
    icon: 'progression',
  },
  { name: 'coach', path: '/coach', title: 'Coach IA', short: 'Coach', icon: 'coach' },
  { name: 'profil', path: '/profil', title: 'Profil', short: 'Profil', icon: 'profil' },
] as const satisfies readonly {
  name: string;
  path: string;
  title: string;
  short: string;
  icon: IconName;
}[];

export type Section = (typeof sections)[number];

/** Sur mobile : 5 onglets en bas ; Coach (bouton flottant) et Profil (avatar) à part. */
export const mobileTabs: readonly Section['name'][] = [
  'index',
  'sport',
  'nutrition',
  'recuperation',
  'progression',
];

/** Rubrique dont l'écran racine est affiché, sinon null (sous-écran, connexion). */
export function useRootSection(): Section | null {
  const pathname = usePathname();
  const signedIn = useSessionStore((s) => s.session !== null);
  if (!signedIn) return null;
  return sections.find((s) => s.path === pathname) ?? null;
}
