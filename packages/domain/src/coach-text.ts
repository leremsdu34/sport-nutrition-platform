/**
 * Mise en forme des réponses du coach (demande de Remi du 16/12/2026 : un compte rendu
 * hiérarchisé et plus visuel, avec titres, gras et émoticônes). Le modèle écrit un Markdown
 * léger ; l'application le découpe ici en blocs que l'écran met en forme :
 * - intertitre : ligne seule terminée par deux-points (« 📊 Données et intensité : »), titre
 *   Markdown (« ## Données ») ou ligne entièrement en gras ;
 * - puce (« - », « * », « • »), avec un niveau de retrait pour les sous-puces ;
 * - liste numérotée (« 1. ») ;
 * - encadré : ligne qui commence par « 👉 » (la recommandation à retenir) ;
 * - paragraphe.
 * Dans chaque bloc, le gras (« **…** ») est conservé en segments.
 */

export interface CoachSpan {
  text: string;
  bold: boolean;
}

export type CoachBlock =
  | { kind: 'heading'; text: string }
  | { kind: 'bullet'; depth: 0 | 1; spans: CoachSpan[] }
  | { kind: 'numbered'; n: number; spans: CoachSpan[] }
  | { kind: 'callout'; spans: CoachSpan[] }
  | { kind: 'paragraph'; spans: CoachSpan[] };

/** Segments gras / normal d'une ligne ; les « ** » orphelins sont retirés. */
export function coachSpans(line: string): CoachSpan[] {
  const out: CoachSpan[] = [];
  const re = /\*\*(.+?)\*\*/g;
  let last = 0;
  for (const m of line.matchAll(re)) {
    if (m.index > last) out.push({ text: line.slice(last, m.index), bold: false });
    out.push({ text: m[1] as string, bold: true });
    last = m.index + m[0].length;
  }
  if (last < line.length) out.push({ text: line.slice(last), bold: false });
  return out
    .map((s) => ({ ...s, text: s.text.replace(/\*\*/g, '') }))
    .filter((s) => s.text.length > 0);
}

/** Texte sans marque de gras. */
export function plainSpans(spans: readonly CoachSpan[]): string {
  return spans.map((s) => s.text).join('');
}

/** Intertitre court : pas de phrase (ni point, ni « ! », ni « ? »), terminé par deux-points. */
const HEADING = /^[^.!?]{2,48}?\s?:$/;

/** Ligne d'intertitre, nettoyée (sans « # » ni gras), ou null. */
function headingOf(line: string): string | null {
  const md = /^#{1,6}\s+(.*)$/.exec(line);
  if (md) return (md[1] as string).replace(/\*\*/g, '').trim() || null;
  const whole = /^\*\*([^*]+)\*\*\s*:?$/.exec(line);
  if (whole) {
    const t = (whole[1] as string).trim();
    if (t.length <= 60 && !/[.!?]$/.test(t)) return t;
  }
  const plain = line.replace(/\*\*/g, '').trim();
  return HEADING.test(plain) ? plain : null;
}

/** Découpe une réponse du coach en blocs mis en forme par l'écran. */
export function parseCoachText(text: string): CoachBlock[] {
  const blocks: CoachBlock[] = [];
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    if (!raw.trim()) continue;
    const indent = /^(\s*)/.exec(raw)?.[1]?.replace(/\t/g, '  ').length ?? 0;
    const line = raw.trim();
    if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(line)) continue;
    const bullet = /^[-*•]\s+(.*)$/.exec(line);
    if (bullet) {
      blocks.push({
        kind: 'bullet',
        depth: indent >= 2 ? 1 : 0,
        spans: coachSpans(bullet[1] as string),
      });
      continue;
    }
    const numbered = /^(\d{1,2})[.)]\s+(.*)$/.exec(line);
    if (numbered) {
      const rest = numbered[2] as string;
      const h = headingOf(rest);
      if (h) blocks.push({ kind: 'heading', text: h });
      else blocks.push({ kind: 'numbered', n: Number(numbered[1]), spans: coachSpans(rest) });
      continue;
    }
    const h = headingOf(line);
    if (h) {
      blocks.push({ kind: 'heading', text: h });
      continue;
    }
    if (line.startsWith('👉')) {
      blocks.push({ kind: 'callout', spans: coachSpans(line) });
      continue;
    }
    blocks.push({ kind: 'paragraph', spans: coachSpans(line) });
  }
  return blocks;
}

/** Première phrase utile d'une réponse (hors intertitres), en texte simple. */
export function coachSummaryLine(text: string): string {
  for (const b of parseCoachText(text)) if (b.kind !== 'heading') return plainSpans(b.spans);
  return '';
}
