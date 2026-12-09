/** Classes NativeWind des variantes de texte (sans dépendance à React Native, testable). */
/** Affichage, titres et grands chiffres en Archivo étendu (planche du design system). */
const variants = {
  display: { font: 'font-display', size: 'text-display', color: 'text-ink' },
  figure: { font: 'font-display', size: 'text-figure', color: 'text-ink' },
  title: { font: 'font-display', size: 'text-title', color: 'text-ink', extra: 'uppercase' },
  heading: { font: 'font-bold', size: 'text-heading', color: 'text-ink' },
  /** Titre de carte en surtitre capitales espacées (style « dossard », 09/12/2026). */
  'card-title': {
    font: 'font-extrabold',
    size: 'text-card-title',
    color: 'text-ink',
    extra: 'uppercase tracking-[1.2px]',
  },
  body: { font: 'font-sans', size: 'text-body', color: 'text-ink' },
  secondary: { font: 'font-sans', size: 'text-body', color: 'text-ink-2' },
  caption: { font: 'font-medium', size: 'text-caption', color: 'text-ink-2' },
  label: { font: 'font-semibold', size: 'text-label', color: 'text-ink-2' },
} as const satisfies Record<string, { font: string; size: string; color: string; extra?: string }>;

export type TextVariant = keyof typeof variants;

// Sur le web, deux classes concurrentes (font-sans / font-display, text-ink / text-bg) se
// départagent par l'ordre de la feuille CSS, pas par l'ordre dans className : une classe
// passée par l'appelant remplace donc celle de la variante au lieu de s'y ajouter.
const FONT = /(^|\s)font-(sans|medium|semibold|bold|extrabold|display)(\s|$)/;
const COLOR =
  /(^|\s)text-(ink|ink-2|bg|surface|sport|nutrition|recovery|accent|on-accent|ok|warn|error)(\/\d+)?(\s|$)/;
const SIZE =
  /(^|\s)text-(\[\d+(\.\d+)?px\]|display|figure|title|heading|card-title|body|caption|label)(\s|$)/;

export function textClasses(variant: TextVariant, className = ''): string {
  const v: { font: string; size: string; color: string; extra?: string } = variants[variant];
  return [
    FONT.test(className) ? '' : v.font,
    SIZE.test(className) ? '' : v.size,
    COLOR.test(className) ? '' : v.color,
    v.extra ?? '',
    className,
  ]
    .filter(Boolean)
    .join(' ');
}
