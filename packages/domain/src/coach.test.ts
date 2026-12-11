import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  autoReviewWeek,
  briefRefreshDue,
  COACH_BRIEF_MAX_PER_DAY,
  MEAL_BRIEF_MAX_PER_DAY,
  mealBriefDue,
  sessionAnalysisDue,
  COACH_BRIEFS,
  COACH_BRIEF_COACH,
  COACH_LIMITS,
  HOME_BRIEFS,
  briefMaxPerDay,
  coachUsageSummary,
  renewalLabel,
  splitDayBrief,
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
// Puis par celle du coach unique de l'onglet Coach (coach 'global').
const globalSql = readFileSync(
  fileURLToPath(
    new URL('../../../supabase/migrations/20261220203000_coach_global.sql', import.meta.url),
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
  it('coachs', () => {
    expect(checkValues('coach')).toEqual(['nutrition', 'sport']);
    const m = /coach_conversations_coach_check\s+check \(coach in \(([^)]*)/i.exec(globalSql);
    expect(quoted(m?.[1] ?? '')).toEqual([...COACH_KINDS]);
  });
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
    new URL('../../../supabase/migrations/20261223090000_coach_day_brief.sql', import.meta.url),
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
    expect(coachBriefTitle('meal', '2026-12-05')).toBe('Coach repas du 5 décembre');
    expect(coachBriefTitle('session', '2026-12-05')).toBe('Analyse des séances du 5 décembre');
    expect(coachBriefTitle('day', '2026-12-11')).toBe('Bilan du jour du 11 décembre');
  });
  it('bilan du jour : une seule demande, coach unique, deux relances', () => {
    expect(HOME_BRIEFS).toEqual(['day']);
    expect(COACH_BRIEF_COACH.day).toBe('global');
    expect(briefMaxPerDay('day')).toBe(3);
    expect(briefMaxPerDay('meal')).toBe(12);
  });
  it('bilan du jour : découpage en trois parties', () => {
    const text = [
      'Journée favorable : récupération bonne et séance adaptée.',
      '',
      '**Forme :** VFC à 62 ms, au-dessus de ta référence de 55 ms.',
      'Sommeil de 7 h 40.',
      '## Entraînement :',
      'Fractionné 6 × 800 m à 18 h 30 : garde-le.',
      'Alimentation : 1 450 kcal sur 2 600.',
      '- Au dîner, 120 g de riz cuit.',
    ].join('\n');
    const s = splitDayBrief(text);
    expect(s.intro).toBe('Journée favorable : récupération bonne et séance adaptée.');
    expect(s.form).toBe('VFC à 62 ms, au-dessus de ta référence de 55 ms.\nSommeil de 7 h 40.');
    expect(s.training).toBe('Fractionné 6 × 800 m à 18 h 30 : garde-le.');
    expect(s.nutrition).toBe('1 450 kcal sur 2 600.\n- Au dîner, 120 g de riz cuit.');
    expect(splitDayBrief('Rien à signaler.').intro).toBe('Rien à signaler.');
  });
  it('usage : part de la limite et renouvellement', () => {
    const now = new Date('2026-12-11T09:00:00Z');
    const u = {
      monthTokens: 3_000_000,
      monthlyLimit: COACH_LIMITS.monthlyTokens,
      todayMessages: 3,
      dailyLimit: 40,
    };
    expect(coachUsageSummary(u, now)).toEqual({
      ratio: 0.2,
      remaining: 12_000_000,
      renewsOn: '2027-01-01',
      reached: false,
    });
    expect(coachUsageSummary({ ...u, monthTokens: 16_000_000 }, now).reached).toBe(true);
    expect(renewalLabel(now)).toBe('1er janvier');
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

describe('analyse des repas du soir (20 h 30)', () => {
  const at = (h: number, m: number) => new Date(2026, 11, 5, h, m).getTime();
  const base = { versions: 1, analyzedAt: null, entries: 3 };
  it('jamais avant 20 h 30, ni sans repas noté', () => {
    expect(mealBriefDue({ ...base, now: at(20, 29) })).toBe(false);
    expect(mealBriefDue({ ...base, entries: 0, now: at(21, 0) })).toBe(false);
  });
  it('une fois après 20 h 30', () => {
    expect(mealBriefDue({ ...base, now: at(20, 30) })).toBe(true);
    const morning = new Date(at(9, 0)).toISOString();
    expect(mealBriefDue({ ...base, analyzedAt: morning, now: at(21, 0) })).toBe(true);
    const evening = new Date(at(20, 31)).toISOString();
    expect(mealBriefDue({ ...base, analyzedAt: evening, now: at(22, 0) })).toBe(false);
    expect(mealBriefDue({ ...base, versions: MEAL_BRIEF_MAX_PER_DAY, now: at(21, 0) })).toBe(false);
  });
});

describe('bilan après une séance', () => {
  const now = Date.parse('2026-12-11T10:00:00.000Z');
  const activity = {
    local_date: '2026-12-11',
    duration_s: 3780,
    created_at: '2026-12-11T09:55:00.000Z',
    updated_at: '2026-12-11T09:55:00.000Z',
  };
  const base = { activity, attempts: 0, today: '2026-12-11', now };
  it('séance récente, jamais analysée, après la pause', () => {
    expect(sessionAnalysisDue(base)).toBe(true);
  });
  it('pas pendant la pause qui suit une modification', () => {
    expect(
      sessionAnalysisDue({
        ...base,
        activity: { ...activity, updated_at: '2026-12-11T09:59:30.000Z' },
      }),
    ).toBe(false);
  });
  it('une seule analyse automatique, séances courtes et anciennes ignorées', () => {
    expect(sessionAnalysisDue({ ...base, attempts: 1 })).toBe(false);
    expect(sessionAnalysisDue({ ...base, activity: { ...activity, duration_s: 300 } })).toBe(false);
    // Historique importé d'un coup : séance d'avant-hier, ou enregistrée il y a 2 jours.
    expect(
      sessionAnalysisDue({ ...base, activity: { ...activity, local_date: '2026-12-09' } }),
    ).toBe(false);
    expect(
      sessionAnalysisDue({
        ...base,
        activity: { ...activity, created_at: '2026-12-09T08:00:00.000Z' },
      }),
    ).toBe(false);
    // Séance d'hier importée ce matin : analysée.
    expect(
      sessionAnalysisDue({ ...base, activity: { ...activity, local_date: '2026-12-10' } }),
    ).toBe(true);
  });
});
