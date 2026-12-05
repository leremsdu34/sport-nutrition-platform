import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { addDays, type CheckinLike, type LoadEntry, type RecoveryMetricLike } from '@tandem/domain';
import { describe, expect, it } from 'vitest';
import {
  ALGORITHMS,
  assessReadiness,
  dailySeries,
  ewma,
  loadMetrics,
  personalBaseline,
  personalRatioThreshold,
  quantile,
  SENSITIVITY_PARAMS,
  applyMeasuredSleep,
  stdDev,
  weeklyLoads,
  weeklyReview,
  type LoadMetrics,
  type ReadinessInput,
} from './index';

const dir = fileURLToPath(new URL('../../../supabase/migrations', import.meta.url));
const sql = readdirSync(dir)
  .map((f) => readFileSync(join(dir, f), 'utf8'))
  .join('\n');

describe('versions d’algorithmes ↔ migration', () => {
  it('chaque algorithme est déclaré dans algorithm_versions', () => {
    for (const a of ALGORITHMS) expect(sql).toContain(`('${a.id}', '${a.version}'`);
  });
});

const entry = (date: string, value: number, method: LoadEntry['method'] = 'srpe'): LoadEntry => ({
  activity_id: `${date}-${method}-${value}`,
  local_date: date,
  sport: 'running',
  method,
  value,
  quality: 'declared',
});

/** Une séance tous les jours de `from` pendant `days` jours, à charge `load`. */
function regular(from: string, days: number, load: number, every = 1): LoadEntry[] {
  return Array.from({ length: days }, (_, i) => i)
    .filter((i) => i % every === 0)
    .map((i) => entry(addDays(from, i), load));
}

describe('séries de charge', () => {
  it('série quotidienne d’une seule méthode, jours vides à 0', () => {
    const e = [
      entry('2026-11-01', 300),
      entry('2026-11-01', 100),
      entry('2026-11-03', 50, 'trimp'),
    ];
    expect(dailySeries(e, 'srpe', '2026-11-01', '2026-11-03')).toEqual([
      { date: '2026-11-01', load: 400 },
      { date: '2026-11-02', load: 0 },
      { date: '2026-11-03', load: 0 },
    ]);
  });
  it('EWMA : λ = 2/(N+1), départ à 0', () => {
    expect(ewma([100], 7)[0]).toBeCloseTo(25, 9);
    expect(ewma([100, 100], 7)[1]).toBeCloseTo(25 + 0.75 * 25, 9);
    const steady = ewma(Array(400).fill(100), 28);
    expect(steady[399]).toBeCloseTo(100, 3);
    expect(() => ewma([1], 0)).toThrow(RangeError);
  });
  it('écart-type et quantile', () => {
    expect(stdDev([2, 4, 4, 4, 5, 5, 7, 9])).toBe(2);
    expect(quantile([1, 2, 3, 4, 5], 0.5)).toBe(3);
    expect(quantile([], 0.9)).toBeNull();
  });
  it('charges hebdomadaires', () => {
    const e = regular('2026-11-02', 14, 100);
    expect(weeklyLoads(e, 'srpe', ['2026-11-02', '2026-11-09'])).toEqual([
      { weekStart: '2026-11-02', load: 700, sessions: 7 },
      { weekStart: '2026-11-09', load: 700, sessions: 7 },
    ]);
  });
});

describe('indicateurs de charge', () => {
  it('pas de rapport aigu/chronique avant 28 jours', () => {
    const m = loadMetrics(regular('2026-11-01', 20, 300), 'srpe', '2026-11-01', '2026-11-20');
    expect(m.daysOfHistory).toBe(20);
    expect(m.ratio).toBeNull();
    expect(m.weeklyChange).toBeNull();
  });
  it('charge stable : rapport proche de 1', () => {
    const e = regular('2026-08-01', 120, 300, 2);
    const m = loadMetrics(e, 'srpe', '2026-08-01', addDays('2026-08-01', 119));
    expect(m.ratio).toBeGreaterThan(0.85);
    expect(m.ratio).toBeLessThan(1.15);
    expect(m.weeklyChange).toBeGreaterThan(0.75);
    expect(m.weeklyChange).toBeLessThan(1.35);
  });
  it('hausse brutale : rapport et variation hebdomadaire élevés', () => {
    const start = '2026-08-01';
    const e = [...regular(start, 90, 200, 2), ...regular(addDays(start, 90), 7, 600)];
    const m = loadMetrics(e, 'srpe', start, addDays(start, 96));
    expect(m.ratio).toBeGreaterThan(1.5);
    expect(m.weeklyChange).toBeGreaterThan(2);
  });
  it('monotonie : null si journées identiques, calculée sinon', () => {
    const same = loadMetrics(regular('2026-11-01', 7, 100), 'srpe', '2026-11-01', '2026-11-07');
    expect(same.monotony).toBeNull();
    const alt = loadMetrics(regular('2026-11-01', 7, 100, 2), 'srpe', '2026-11-01', '2026-11-07');
    // 4 jours à 100, 3 à 0 : moyenne 57,14, écart-type 49,49
    expect(alt.monotony).toBeCloseTo(1.15, 2);
    expect(alt.strain).toBe(462);
  });
  it('les méthodes ne se mélangent pas', () => {
    const e = [
      ...regular('2026-11-01', 7, 100),
      ...regular('2026-11-01', 7, 9999).map((x) => ({ ...x, method: 'tonnage' as const })),
    ];
    expect(loadMetrics(e, 'srpe', '2026-11-01', '2026-11-07').weekLoad).toBe(700);
  });
  it('déterministe', () => {
    const e = regular('2026-08-01', 60, 250, 3);
    expect(loadMetrics(e, 'srpe', '2026-08-01', '2026-09-29')).toEqual(
      loadMetrics([...e].reverse(), 'srpe', '2026-08-01', '2026-09-29'),
    );
  });
});

describe('lignes de base personnelles', () => {
  const pts = (from: string, n: number, f: (i: number) => number) =>
    Array.from({ length: n }, (_, i) => ({ date: addDays(from, i), value: f(i) }));
  it('7 derniers jours comparés aux 60 jours précédents', () => {
    const p = [
      ...pts('2026-09-01', 60, (i) => (i % 2 ? 50 : 54)),
      ...pts('2026-10-31', 7, () => 60),
    ];
    const b = personalBaseline(p, '2026-11-06', 14);
    expect(b).toMatchObject({ recent: 60, today: 60, mean: 52, sd: 2, n: 60 });
  });
  it('null sous le minimum de jours', () => {
    expect(
      personalBaseline(
        pts('2026-10-01', 10, () => 50),
        '2026-11-06',
        14,
      ),
    ).toBeNull();
  });
});

const checkin = (date: string, c: Partial<CheckinLike> = {}): CheckinLike => ({
  local_date: date,
  sleep_duration_min: 450,
  sleep_quality: 4,
  fatigue: 2,
  stress: 2,
  soreness: 2,
  ...c,
});
const metric = (date: string, m: Partial<RecoveryMetricLike> = {}): RecoveryMetricLike => ({
  local_date: date,
  resting_hr: 52,
  hrv_rmssd_ms: 60,
  pain_level: null,
  data_quality: 'declared',
  ...m,
});
const TODAY = '2026-11-30';
const history = <T>(n: number, f: (date: string, i: number) => T) =>
  Array.from({ length: n }, (_, i) => f(addDays(TODAY, i - n + 1), i));
const base = (over: Partial<ReadinessInput> = {}): ReadinessInput => ({
  date: TODAY,
  checkins: history(70, (d) => checkin(d)),
  metrics: history(70, (d, i) =>
    metric(d, { resting_hr: 50 + (i % 3), hrv_rmssd_ms: 55 + (i % 5) }),
  ),
  srpe: null,
  missingRpe: 0,
  sensitivity: 'standard',
  ...over,
});
const srpe = (o: Partial<LoadMetrics>): LoadMetrics => ({
  method: 'srpe',
  date: TODAY,
  daysOfHistory: 120,
  acute: 300,
  chronic: 300,
  ratio: 1,
  weekLoad: 2100,
  monotony: 1.2,
  strain: 2520,
  weeklyChange: 1,
  ratioHistory: [],
  ...o,
});
const codes = (i: ReadinessInput) => assessReadiness(i).value.signals.map((s) => s.code);

describe('état du jour', () => {
  it('favorable quand tout est dans l’habitude, avec explication', () => {
    const r = assessReadiness(base());
    expect(r.value.level).toBe('favorable');
    expect(r.value.signals[0]?.code).toBe('checkin_ok');
    expect(r.algorithm).toEqual({ id: 'recovery.readiness', version: '1.1.0' });
    expect(r.inputsHash).toMatch(/^[0-9a-f]{64}$/);
  });
  it('sans donnée du jour : pas d’état inventé', () => {
    const i = base({
      checkins: history(70, (d) => checkin(d)).slice(0, -1),
      metrics: history(70, (d) => metric(d)).slice(0, -1),
    });
    const r = assessReadiness(i);
    expect(r.value.level).toBeNull();
    expect(codes(i)).toContain('checkin_missing');
    // Sans questionnaire de ressenti : on ne réclame pas de check-in.
    expect(codes({ ...i, measuredOnly: true })).not.toContain('checkin_missing');
  });
  it('fatigue 4 → à surveiller, 5 → à ménager', () => {
    const with4 = base({
      checkins: [...base().checkins.slice(0, -1), checkin(TODAY, { fatigue: 4 })],
    });
    expect(assessReadiness(with4).value.level).toBe('watch');
    const with5 = base({
      checkins: [...base().checkins.slice(0, -1), checkin(TODAY, { fatigue: 5 })],
    });
    expect(assessReadiness(with5).value.level).toBe('ease');
  });
  it('douleur : 4-6 surveiller, ≥ 7 ménager avec invitation à consulter', () => {
    const m = base().metrics.slice(0, -1);
    const mid = assessReadiness(base({ metrics: [...m, metric(TODAY, { pain_level: 5 })] }));
    expect(mid.value.level).toBe('watch');
    const high = assessReadiness(base({ metrics: [...m, metric(TODAY, { pain_level: 8 })] }));
    expect(high.value.level).toBe('ease');
    expect(high.value.signals.find((s) => s.code === 'pain')?.message).toMatch(/professionnel/);
  });
  it('FC de repos au-dessus de la référence personnelle', () => {
    const metrics = [...base().metrics.slice(0, -1), metric(TODAY, { resting_hr: 62 })];
    const r = assessReadiness(base({ metrics }));
    expect(r.value.signals.map((s) => s.code)).toContain('resting_hr_up');
    expect(r.value.level).toBe('watch');
    // même valeur pour quelqu'un dont la référence est plus haute : rien à signaler
    const high = history(70, (d) => metric(d, { resting_hr: 60 + (d.endsWith('0') ? 2 : 0) }));
    expect(
      codes(base({ metrics: [...high.slice(0, -1), metric(TODAY, { resting_hr: 62 })] })),
    ).not.toContain('resting_hr_up');
  });
  it('FC haute et VFC basse ensemble → à ménager ; mesuré si la source est une montre', () => {
    const metrics = [
      ...history(63, (d, i) =>
        metric(d, { resting_hr: 50 + (i % 3), hrv_rmssd_ms: 55 + (i % 5) }),
      ).map((m) => ({ ...m, local_date: addDays(m.local_date, -7) })),
      ...history(7, (d) =>
        metric(d, { resting_hr: 60, hrv_rmssd_ms: 35, data_quality: 'measured' }),
      ),
    ];
    const r = assessReadiness(base({ metrics }));
    expect(r.value.level).toBe('ease');
    expect(r.value.signals.find((s) => s.code === 'hrv_down')?.source).toBe('measured');
    expect(r.dataQuality).toBe('mixed');
  });
  it('sommeil court par rapport à l’habitude', () => {
    const c = [...base().checkins.slice(0, -1), checkin(TODAY, { sleep_duration_min: 360 })];
    expect(codes(base({ checkins: c }))).toContain('sleep_short');
  });
  it('hausse de charge : seuil selon la sensibilité choisie', () => {
    const s = srpe({ ratio: 1.4 });
    expect(codes(base({ srpe: s, sensitivity: 'standard' }))).toContain('load_spike');
    expect(codes(base({ srpe: s, sensitivity: 'relaxed' }))).not.toContain('load_spike');
    expect(codes(base({ srpe: srpe({ ratio: 1.25 }), sensitivity: 'conservative' }))).toContain(
      'load_spike',
    );
  });
  it('seuil individualisé par l’historique, plafonné', () => {
    const p = SENSITIVITY_PARAMS.standard;
    expect(personalRatioThreshold([], p)).toBe(1.3);
    expect(personalRatioThreshold(Array(40).fill(1.4), p)).toBe(1.4);
    expect(personalRatioThreshold(Array(40).fill(3), p)).toBe(1.63);
    expect(personalRatioThreshold(Array(40).fill(0.9), p)).toBe(1.3);
  });
  it('rapport en attente avant 28 jours', () => {
    expect(codes(base({ srpe: srpe({ ratio: null, daysOfHistory: 12 }) }))).toContain(
      'ratio_pending',
    );
  });
  it('variation hebdomadaire et monotonie', () => {
    const c = codes(base({ srpe: srpe({ weeklyChange: 1.6, monotony: 2.4 }) }));
    expect(c).toEqual(expect.arrayContaining(['weekly_jump', 'monotony_high']));
  });
  it('incohérence : charge qui monte et fatigue qui augmente 3 jours de suite', () => {
    const c = [
      ...base().checkins.slice(0, -3),
      checkin(addDays(TODAY, -2), { fatigue: 2 }),
      checkin(addDays(TODAY, -1), { fatigue: 3 }),
      checkin(TODAY, { fatigue: 4 }),
    ];
    const r = assessReadiness(base({ checkins: c, srpe: srpe({ ratio: 1.2 }) }));
    expect(r.value.signals.map((s) => s.code)).toContain('load_recovery_mismatch');
    expect(r.value.level).toBe('ease');
    // sans hausse de charge : pas d'incohérence
    expect(codes(base({ checkins: c, srpe: srpe({ ratio: 1, weeklyChange: 1 }) }))).not.toContain(
      'load_recovery_mismatch',
    );
  });
  it('fatigue durable sans charge : autre cause possible', () => {
    const c = [
      ...base().checkins.slice(0, -3),
      ...[2, 1, 0].map((k) => checkin(addDays(TODAY, -k), { fatigue: 4 })),
    ];
    expect(codes(base({ checkins: c, srpe: srpe({ ratio: 0.7 }) }))).toContain(
      'fatigue_without_load',
    );
  });
  it('séances sans RPE signalées sans changer le niveau', () => {
    const r = assessReadiness(base({ missingRpe: 2 }));
    expect(r.value.level).toBe('favorable');
    expect(r.value.signals.find((s) => s.code === 'missing_rpe')?.level).toBe('info');
  });
  it('déterministe : mêmes entrées, même résultat', () => {
    expect(assessReadiness(base())).toEqual(assessReadiness(base()));
  });
});

describe('nuit mesurée (intégrations santé)', () => {
  it('la mesure remplace la durée déclarée, le ressenti reste déclaré', () => {
    const rows = applyMeasuredSleep(
      [checkin('2026-11-28', { sleep_duration_min: 480, fatigue: 2 })],
      [
        { local_date: '2026-11-28', asleep_min: 402, source_type: 'healthkit' },
        { local_date: '2026-11-28', asleep_min: 395, source_type: 'health_connect' },
      ],
    );
    expect(rows).toEqual([
      expect.objectContaining({ sleep_duration_min: 395, fatigue: 2, sleep_source: 'measured' }),
    ]);
  });
  it('jour sans check-in : ligne « nuit mesurée seule », jamais comptée comme check-in', () => {
    const checkins = applyMeasuredSleep(base().checkins.slice(0, -1), [
      { local_date: TODAY, asleep_min: 300, source_type: 'health_connect' },
    ]);
    const r = assessReadiness(base({ checkins }));
    expect(r.value.hasCheckinToday).toBe(false);
    const short = r.value.signals.find((s) => s.code === 'sleep_short');
    expect(short?.source).toBe('measured');
    expect(r.dataQuality).not.toBe('declared');
  });
  it('nuit mesurée habituelle sans check-in : état favorable expliqué, invitation au check-in', () => {
    const usual = base().checkins.at(-1)!.sleep_duration_min as number;
    const checkins = applyMeasuredSleep(base().checkins.slice(0, -1), [
      { local_date: TODAY, asleep_min: usual, source_type: 'health_connect' },
    ]);
    const r = assessReadiness(base({ checkins }));
    expect(r.value.level).toBe('favorable');
    expect(r.value.signals[0]?.message).toMatch(/nuit mesurée/);
    expect(r.value.hasCheckinToday).toBe(false);
  });
});

describe('bilan hebdomadaire', () => {
  const training = {
    sessions: 4,
    durationS: 4 * 3600,
    distanceM: 30000,
    srpeLoad: 1500,
    missingRpe: 1,
    avgRpe: 5.5,
    activeDays: 4,
  };
  it('faits chiffrés, sans jugement', () => {
    const r = weeklyReview({
      weekStart: '2026-11-23',
      weekEnd: '2026-11-29',
      training,
      previousSrpe: [1200, 1300, 1250, 1250],
      plan: { plannedCount: 4, completedCount: 3, missedCount: 1, completionRate: 0.75 },
      checkins: history(5, (d) => checkin(d, { fatigue: 4 })),
      previousCheckins: history(5, (d) => checkin(d, { fatigue: 2 })),
      metrics: [metric(TODAY, { pain_level: 6 })],
    });
    expect(r.value.loadVsUsual).toBe(1.2);
    const byCode = Object.fromEntries(r.value.highlights.map((h) => [h.code, h]));
    expect(byCode.volume?.text).toBe('4 séances sur 4 jours, 4 h d’entraînement, 30 km.');
    expect(byCode.load_vs_usual?.text).toMatch(/en hausse de 20 %/);
    expect(byCode.plan?.text).toBe('3 séances réalisées sur 4 prévues (1 non faite).');
    expect(byCode.recovery?.tone).toBe('attention');
    expect(byCode.pain?.tone).toBe('attention');
    expect(byCode.missing_rpe).toBeDefined();
    expect(r.algorithm.id).toBe('recovery.weekly_review');
  });
  it('semaine en cours : pas de comparaison de charge, plan à ce jour', () => {
    const r = weeklyReview({
      weekStart: '2026-11-30',
      weekEnd: '2026-12-06',
      training,
      previousSrpe: [1200, 1300, 1250, 1250],
      plan: {
        plannedCount: 4,
        completedCount: 1,
        missedCount: 0,
        completionRate: 1,
        upcomingCount: 3,
        cancelledCount: 0,
      },
      partial: true,
      checkins: [],
      previousCheckins: [],
      metrics: [],
    });
    expect(r.value.loadVsUsual).toBeNull();
    expect(r.value.highlights.find((h) => h.code === 'plan')?.text).toBe(
      '1 séance réalisée sur 1 prévue à ce jour.',
    );
  });
  it('semaine vide et sans référence', () => {
    const r = weeklyReview({
      weekStart: '2026-11-23',
      weekEnd: '2026-11-29',
      training: {
        ...training,
        sessions: 0,
        durationS: 0,
        distanceM: 0,
        srpeLoad: 0,
        missingRpe: 0,
        avgRpe: null,
        activeDays: 0,
      },
      previousSrpe: [0, 0, 0, 0],
      plan: null,
      checkins: [],
      previousCheckins: [],
      metrics: [],
    });
    expect(r.value.loadVsUsual).toBeNull();
    expect(r.value.highlights.map((h) => h.code)).toEqual(['no_session', 'no_checkin']);
  });
});

describe('fusion des sources par jour', () => {
  it('la mesure d’un appareil l’emporte, la douleur déclarée est gardée', async () => {
    const { mergeMetricsByDay } = await import('./index');
    const rows = [
      metric('2026-11-30', {
        resting_hr: 55,
        hrv_rmssd_ms: null,
        pain_level: 3,
        data_quality: 'declared',
      }),
      metric('2026-11-30', {
        resting_hr: 51,
        hrv_rmssd_ms: 64,
        pain_level: null,
        data_quality: 'measured',
      }),
      metric('2026-11-29', { resting_hr: 50 }),
    ];
    expect(mergeMetricsByDay(rows)).toEqual([
      metric('2026-11-29', { resting_hr: 50 }),
      metric('2026-11-30', {
        resting_hr: 51,
        hrv_rmssd_ms: 64,
        pain_level: 3,
        data_quality: 'measured',
      }),
    ]);
  });
});
