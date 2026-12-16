import { describe, expect, it } from 'vitest';

import { coachSpans, coachSummaryLine, parseCoachText } from './coach-text';
import { splitDayBrief } from './coach';

describe('mise en forme du coach', () => {
  it('gras en segments', () => {
    expect(coachSpans('FC moyenne **152 bpm**, max **171 bpm**.')).toEqual([
      { text: 'FC moyenne ', bold: false },
      { text: '152 bpm', bold: true },
      { text: ', max ', bold: false },
      { text: '171 bpm', bold: true },
      { text: '.', bold: false },
    ]);
    expect(coachSpans('reste ** orphelin')).toEqual([{ text: 'reste  orphelin', bold: false }]);
  });

  it('analyse de séance : intertitres, puces, encadré', () => {
    const blocks = parseCoachText(
      [
        '📋 Résumé de la séance :',
        'Footing de **1 h 03** sur 11,2 km.',
        '',
        '**📊 Données et intensité :**',
        '- Échauffement : FC **128 bpm**',
        '  - sous le garde-fou',
        '## ✅ Points positifs',
        '1. Départ lent tenu.',
        '2. Prochaine séance :',
        '---',
        '👉 Garde le fractionné de jeudi.',
      ].join('\n'),
    );
    expect(blocks.map((b) => b.kind)).toEqual([
      'heading',
      'paragraph',
      'heading',
      'bullet',
      'bullet',
      'heading',
      'numbered',
      'heading',
      'callout',
    ]);
    expect(blocks[0]).toEqual({ kind: 'heading', text: '📋 Résumé de la séance :' });
    expect(blocks[2]).toEqual({ kind: 'heading', text: '📊 Données et intensité :' });
    expect(blocks[4]).toMatchObject({ kind: 'bullet', depth: 1 });
    expect(blocks[5]).toEqual({ kind: 'heading', text: '✅ Points positifs' });
  });

  it('une phrase avec deux-points n’est pas un intertitre', () => {
    const [b] = parseCoachText('Bonne séance. Ton allure moyenne était régulière :');
    expect(b?.kind).toBe('paragraph');
    const [c] = parseCoachText(
      'Pour ton dîner (cible : 650 kcal, 45 g de protéines, 70 g de glucides, 20 g de lipides) :',
    );
    expect(c?.kind).toBe('paragraph');
  });

  it('résumé : première ligne hors intertitre, sans gras', () => {
    expect(coachSummaryLine('📋 Résumé de la séance :\nFooting de **1 h 03**.')).toBe(
      'Footing de 1 h 03.',
    );
  });

  it('bilan du jour : émoticône devant le titre tolérée', () => {
    const s = splitDayBrief(
      'Belle journée.\n💪 Forme : VFC stable.\n🏃 **Entraînement :** footing.',
    );
    expect(s.form).toBe('VFC stable.');
    expect(s.training).toBe('footing.');
  });
});
