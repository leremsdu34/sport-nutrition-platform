import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  autoReviewWeek,
  briefRefreshDue,
  COACH_BRIEF_MAX_PER_DAY,
  COACH_BRIEFS,
  COACH_KINDS,
  coachBriefTitle,
  MEMORY_CATEGORIES,
  PROPOSAL_KINDS,
  PROPOSAL_STATUSES,
  VALIDATION_LEVELS,
} from './coach';

const sql = readFileSync(
  fileURLToPath(
    new URL('../../../supabase/migrations/20261202090000_nutrition_coach.sql', import.meta.url),
  ),
  'utf8',
);
// La liste des types de proposition a été élargie par la migration du coach sportif.
const sportSql = readFileSync(
  fileURLToPath(
    new URL('../../../supabase/migrations/20261203090000_sport_coach.sql', import.meta.url),
  ),
  'utf8',
);
// Puis par la migration des plans du coach (plan alimentaire daté).
const plansSql = readFileSync(
  fileURLToPath(
    new URL('../../../supabase/migrations/20261209090000_coach_plans.sql', import.meta.url),
  ),
  'utf8',
);
const quoted = (s: string) => [...s.matchAll(/'([^']+)'/g)].map((x) => x[1] as string);
function checkValues(column: string): string[] {
  const m = new RegExp(`check \\(${column} in \\(([^)]*)`, 'i').exec(sql);
  if (!m?.[1]) throw new Error(`check de ${column} introuvable`);
  return quoted(m[1]);
}

describe('listes contrôlées ↔ migration du coach', () => {
  it('coachs', () => expect(checkValues('coach')).toEqual([...COACH_KINDS]));
  it('types de proposition', () => {
    const m = /check \(kind in \(([^)]*)/i.exec(sportSql);
    expect(quoted(m?.[1] ?? '')).toEqual(PROPOSAL_KINDS.filter((k) => k !== 'nutrition_plan'));
    const p = /check \(kind in \(([^)]*)/i.exec(plansSql);
    expect(quoted(p?.[1] ?? '')).toEqual([...PROPOSAL_KINDS]);
  });
  it('statuts', () => expect(checkValues('status')).toEqual(['complete', 'error', 'refused']));
  it('statuts de proposition', () => {
    const m = /status\s+text not null default 'pending'\s+check \(status in \(([^)]*)/i.exec(sql);
    expect(quoted(m?.[1] ?? '')).toEqual([...PROPOSAL_STATUSES]);
  });
  it('niveaux de validation', () =>
    expect(checkValues('validation_level')).toEqual([...VALIDATION_LEVELS]));
  it('catégories de mémoire', () =>
    expect(checkValues('category')).toEqual([...MEMORY_CATEGORIES]));
});

describe('bilan automatique de la semaine', () => {
  it('dernière semaine complète', () => {
    // Semaine du lundi : le dimanche 29 novembre, la semaine en cours n'est pas finie.
    expect(autoReviewWeek('2026-11-29', 1)).toBe('2026-11-16');
    expect(autoReviewWeek('2026-11-30', 1)).toBe('2026-11-23');
    expect(autoReviewWeek('2026-12-06', 1)).toBe('2026-11-23');
    // Semaine du dimanche.
    expect(autoReviewWeek('2026-11-29', 7)).toBe('2026-11-22');
    expect(autoReviewWeek('2026-12-05', 7)).toBe('2026-11-22');
  });
});

const briefsSql = readFileSync(
  fileURLToPath(
    new URL('../../../supabase/migrations/20261214090000_coach_daily_briefs.sql', import.meta.url),
  ),
  'utf8',
);

describe('synthèses du jour', () => {
  it('liste ↔ CHECK de la migration', () => {
    const m = /check \(brief in \(([^)]*)/i.exec(briefsSql);
    expect(quoted(m?.[1] ?? '')).toEqual([...COACH_BRIEFS]);
  });
  it('titre', () => {
    expect(coachBriefTitle('form', '2026-12-05')).toBe('État de forme du 5 décembre');
    expect(coachBriefTitle('nutrition', '2026-12-05')).toBe('Bilan alimentation du 5 décembre');
  });
  it('actualisation : nouvelles données, délai et limite', () => {
    const generatedAt = '2026-12-05T07:00:00.000Z';
    const now = Date.parse('2026-12-05T10:00:00.000Z');
    const base = { generatedAt, versions: 1, now };
    expect(briefRefreshDue({ ...base, lastDataAt: '2026-12-05T09:00:00.000Z' })).toBe(true);
    expect(briefRefreshDue({ ...base, lastDataAt: null })).toBe(false);
    expect(briefRefreshDue({ ...base, lastDataAt: '2026-12-05T06:00:00.000Z' })).toBe(false);
    expect(
      briefRefreshDue({
        ...base,
        now: Date.parse('2026-12-05T08:00:00.000Z'),
        lastDataAt: '2026-12-05T07:30:00.000Z',
      }),
    ).toBe(false);
    expect(
      briefRefreshDue({
        ...base,
        versions: COACH_BRIEF_MAX_PER_DAY,
        lastDataAt: '2026-12-05T09:00:00.000Z',
      }),
    ).toBe(false);
  });
});
