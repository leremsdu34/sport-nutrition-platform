// Preset NativeWind/Tailwind généré depuis src/tokens.ts (seule source de vérité).
// Chargé par Tailwind via jiti, qui sait importer le TypeScript.
const { semantic, macros, mealScore, spacing, radii, fonts, typography } = require('./src/tokens.ts');

const cssVar = (name) => `rgb(var(--color-${name}) / <alpha-value>)`;

module.exports = {
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        ...Object.fromEntries(Object.keys(semantic).map((k) => [k, cssVar(k)])),
        macro: Object.fromEntries(Object.keys(macros).map((k) => [k, cssVar(`macro-${k}`)])),
        score: Object.fromEntries(Object.keys(mealScore).map((k) => [k, cssVar(`score-${k}`)])),
      },
      spacing: Object.fromEntries(spacing.map((v) => [`s${v}`, `${v}px`])),
      borderRadius: Object.fromEntries(Object.entries(radii).map(([k, v]) => [k, `${v}px`])),
      fontFamily: {
        sans: [fonts.regular],
        medium: [fonts.medium],
        semibold: [fonts.semibold],
        bold: [fonts.bold],
        extrabold: [fonts.extrabold],
        display: [fonts.display],
      },
      fontSize: Object.fromEntries(
        Object.entries(typography).map(([k, t]) => [
          k,
          [`${t.size}px`, { lineHeight: `${Math.round(t.size * t.lineHeight)}px` }],
        ]),
      ),
      minHeight: { touch: '44px' },
      minWidth: { touch: '44px' },
    },
  },
};
