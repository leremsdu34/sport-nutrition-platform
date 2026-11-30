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
  close: ['M6 6l12 12M18 6 6 18'],
  chevron: ['M9 6l6 6-6 6'],
} as const;

/** Cercles complémentaires (tête du coureur, tête du profil). */
const circles: Partial<Record<IconName, { cx: number; cy: number; r: number }>> = {
  sport: { cx: 15, cy: 4.5, r: 2 },
  profil: { cx: 12, cy: 8, r: 4 },
};

export type IconName = keyof typeof paths;

export function Icon({
  name,
  size = 22,
  color,
  strokeWidth = 1.9,
}: {
  name: IconName;
  size?: number;
  /** Couleur résolue depuis les jetons (semantic.x[schéma]). */
  color: string;
  strokeWidth?: number;
}) {
  const c = circles[name];
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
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
