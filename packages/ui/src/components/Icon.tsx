import Svg, { Circle, Path } from 'react-native-svg';

/** Pictogrammes de navigation des maquettes (trait 1,9, coins arrondis, grille 24). */
const paths = {
  accueil: ['M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z'],
  sport: ['M6 20l3.5-5 3 2.5V22M9.5 15 11 9l4 2 3 3M11 9l-3 1-2 3'],
  nutrition: ['M7 3v8M4 3v5a3 3 0 0 0 6 0V3M7 11v10M17 21V3c-2.5 1.5-3.5 4-3.5 7.5H17'],
  recuperation: ['M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z'],
  progression: ['M3 17l5-5 4 4 8-9M15 7h5v5'],
  coach: ['M4 5h16v11H9l-5 4z', 'M8 10h.01M12 10h.01M16 10h.01'],
  profil: ['M4 21c1-4 4.5-6 8-6s7 2 8 6'],
  plus: ['M12 5v14M5 12h14'],
  check: ['M5 12.5l4.5 4.5L19 7.5'],
  trash: ['M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5'],
  close: ['M6 6l12 12M18 6 6 18'],
  chevron: ['M9 6l6 6-6 6'],
  /** Roue crantée (paramètres). */
  settings: [
    'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1.08-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1.08 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z',
  ],
  search: ['M20 20l-4.2-4.2'],
  barcode: [
    'M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2',
    'M7 8v8M10 8v8M13.5 8v8M17 8v8',
  ],
  camera: [
    'M3 8.5A2 2 0 0 1 5 6.5h2.5L9 4.5h6l1.5 2H19a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  ],
  sparkles: [
    'M11 3.5l1.7 4.8 4.8 1.7-4.8 1.7L11 16.5l-1.7-4.8L4.5 10l4.8-1.7z',
    'M18.5 14.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z',
  ],
  star: ['M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z'],
  book: [
    'M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5z',
    'M5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3',
  ],
  apple: [
    'M12 7.5c-1.5-1-4.5-1.2-6 .8-1.7 2.3-1 6.3 1 9 1.2 1.7 2.6 2.8 3.8 2.2.8-.4 1.6-.4 2.4 0 1.2.6 2.6-.5 3.8-2.2 2-2.7 2.7-6.7 1-9-1.5-2-4.5-1.8-6-.8z',
    'M12 7.5c0-2 1-3.5 3-4',
  ],
  meal: ['M4 13h16a8 8 0 0 1-16 0z', 'M3 13h18M9 4c0 1.5 1 1.5 1 3M13 4c0 1.5 1 1.5 1 3'],
  /** Envoi d'un message (flèche vers le haut). */
  send: ['M12 19V5M6 11l6-6 6 6'],
  /** Conversations précédentes (horloge). */
  history: ['M12 7.5V12l3 2'],
  /** Pèse-personne (suivi du poids). */
  balance: [
    'M6 3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3z',
    'M7.5 10a4.5 4.5 0 0 1 9 0z',
    'M12 10l1.6-2.2',
  ],
  /** Joindre un document (trombone). */
  attach: [
    'M20 11.5l-7.8 7.8a5 5 0 0 1-7-7l8.3-8.3a3.3 3.3 0 0 1 4.7 4.7l-8.2 8.2a1.7 1.7 0 0 1-2.4-2.4l7.4-7.4',
  ],
} as const;

/** Cercles complémentaires (tête du coureur, tête du profil). */
const circles: Partial<Record<IconName, { cx: number; cy: number; r: number }>> = {
  sport: { cx: 15, cy: 4.5, r: 2 },
  profil: { cx: 12, cy: 8, r: 4 },
  settings: { cx: 12, cy: 12, r: 3 },
  search: { cx: 11, cy: 11, r: 6.5 },
  camera: { cx: 12, cy: 13, r: 3.5 },
  history: { cx: 12, cy: 12, r: 8.5 },
};

export type IconName = keyof typeof paths;

export function Icon({
  name,
  size = 22,
  color,
  strokeWidth = 1.9,
  fill = 'none',
}: {
  name: IconName;
  size?: number;
  /** Couleur résolue depuis les jetons (semantic.x[schéma]). */
  color: string;
  strokeWidth?: number;
  /** Remplissage (ex. étoile des favoris pleine) ; aucun par défaut. */
  fill?: string;
}) {
  const c = circles[name];
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={fill}
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {c ? <Circle cx={c.cx} cy={c.cy} r={c.r} /> : null}
      {paths[name].map((d) => (
        <Path key={d} d={d} />
      ))}
    </Svg>
  );
}

/** Logo Tandem : deux anneaux entrelacés, sport et nutrition (ou Balle sur fond Piste). */
export function TandemMark({
  width = 34,
  left,
  right,
}: {
  width?: number;
  left: string;
  right: string;
}) {
  return (
    <Svg
      width={width}
      height={(width * 22) / 34}
      viewBox="0 0 34 22"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Circle cx={11} cy={11} r={8.5} fill="none" stroke={left} strokeWidth={3.5} />
      <Circle cx={23} cy={11} r={8.5} fill="none" stroke={right} strokeWidth={3.5} />
    </Svg>
  );
}
