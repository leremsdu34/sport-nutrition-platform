// Preset NativeWind/Tailwind généré depuis src/tokens.ts (seule source de vérité).
// Chargé par Tailwind via jiti, qui sait importer le TypeScript.
const { semantic, macros, spacing, radii, fonts } = require('./src/tokens.ts');

const cssVar = (name) => `rgb(var(--color-${name}) / <alpha-value>)`;

module.exports = {
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        ...Object.fromEntries(Object.keys(semantic).map((k) => [k, cssVar(k)])),
        macro: Object.fromEntries(Object.keys(macros).map((k) => [k, cssVar(`macro-${k}`)])),
      },
      spacing: Object.fromEntries(spacing.map((v) => [`s${v}`, `${v}px`])),
      borderRadius: Object.fromEntries(Object.entries(radii).map(([k, v]) => [k, `${v}px`])),
      fontFamily: {
        sans: [fonts.regular],
        medium: [fonts.medium],
        semibold: [fonts.semibold],
        bold: [fonts.bold],
        extrabold: [fonts.extrabold],
      },
      fontSize: {
        display: ['36px', { lineHeight: '38px' }],
        title: ['24px', { lineHeight: '26px' }],
        heading: ['16px', { lineHeight: '21px' }],
        body: ['16px', { lineHeight: '24px' }],
        caption: ['13px', { lineHeight: '18px' }],
        label: ['11.5px', { lineHeight: '14px' }],
      },
      minHeight: { touch: '44px' },
      minWidth: { touch: '44px' },
    },
  },
};
