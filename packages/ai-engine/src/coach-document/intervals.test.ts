import { describe, expect, it } from 'vitest';
import { RUN_WALK_INTERVALS } from '../testing/intervals-fixture';
import { intervalSummary, parseClock, parseIntervalTable, withIntervalAnalysis } from './intervals';

describe('tableau des intervalles (PDF de Remi du 09/12/2026)', () => {
  const rows = parseIntervalTable(RUN_WALK_INTERVALS);

  it('lit chaque ligne, sans le récapitulatif', () => {
    expect(rows).toHaveLength(26);
    expect(rows?.[0]).toMatchObject({ kind: 'warmup', duration_s: 300, hr_avg: 85 });
    expect(rows?.filter((r) => r.kind === 'run')).toHaveLength(14);
    expect(rows?.[25]).toMatchObject({ kind: 'recovery', ground_contact_ms: null });
  });

  it('calcule ce que le coach doit citer : blocs, course continue, foulée', () => {
    const s = intervalSummary(rows ?? []) ?? '';
    expect(s).toContain('108 / 116 / 124 / 129 / 128 / 134 / 137 / 138 / 139 / 136');
    expect(s).toContain('16:26 (2:00 + 6:00 + 7:43 + 0:43), 2,15 km');
    expect(s).toContain('Foulée la plus longue : 0,99 m (bloc 9)');
    expect(s).toContain('Rapport vertical le plus bas : 9,2 % (bloc 9)');
    expect(s).toContain('3 derniers blocs : FC moyenne 138 en course, 129 en récupération');
    expect(s).toContain('Durée totale 1:03:21');
  });

  it('accepte les lignes « colonne : valeur ; … »', () => {
    const text = [
      "Type d'étape : Course à pied ; Durée : 2:00 ; Fréquence cardiaque moyenne : 120",
      "Type d'étape : Récupération ; Durée : 2:00 ; Fréquence cardiaque moyenne : 110",
      "Type d'étape : Course à pied ; Durée : 2:00 ; Fréquence cardiaque moyenne : 130",
    ].join('\n');
    expect(parseIntervalTable(text)?.map((r) => r.hr_avg)).toEqual([120, 110, 130]);
  });

  it('laisse intact un document sans tableau des intervalles', () => {
    expect(withIntervalAnalysis('Plan : 3 séances par semaine.')).toBe(
      'Plan : 3 séances par semaine.',
    );
    expect(withIntervalAnalysis(RUN_WALK_INTERVALS).startsWith('Calculs de l’application')).toBe(
      true,
    );
  });

  it('parseClock', () => {
    expect(parseClock('7:43.0')).toBe(463);
    expect(parseClock('1:00:43')).toBe(3643);
    expect(parseClock('--')).toBeNull();
  });
});
