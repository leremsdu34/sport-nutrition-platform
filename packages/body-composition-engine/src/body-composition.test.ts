import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { addDays } from '@tandem/domain';
import { describe, expect, it } from 'vitest';
import {
  ALGORITHMS,
  assessRate,
  bodyCompositionSummary,
  compositionChange,
  compositionSeries,
  dailyWeights,
  fieldSummaries,
  goalProjection,
  primaryBodyGoal,
  trendChange,
  weightRate,
  weightTrend,
  type BodyMeasurementLike,
} from './index';

const TZ = 'Europe/Paris';
const m = (
  date: string,
  weight: number | null,
  extra: Partial<BodyMeasurementLike> = {},
): BodyMeasurementLike => ({
  measured_at: `${date}T06:30:00Z`,
  weight_kg: weight,
  data_quality: 'declared',
  ...extra,
});

/** Pesées tous les `step` jours, perte linéaire de `perWeek` kg par semaine. */
const series = (start: string, n: number, from: number, perWeek: number, step = 1) =>
  Array.from({ length: n }, (_, i) => m(addDays(start, i * step), from + (perWeek / 7) * i * step));

describe('versions d’algorithmes ↔ migration', () => {
  it('chaque algorithme est déclaré dans algorithm_versions', () => {
    const dir = fileURLToPath(new URL('../../../supabase/migrations', import.meta.url));
    const sql = readdirSync(dir)
      .map((f) => readFileSync(join(dir, f), 'utf8'))
      .join('\n');
    for (const a of ALGORITHMS) expect(sql).toContain(`('${a.id}', '${a.version}'`);
  });
});

describe('poids du jour', () => {
  it('moyenne des pesées du jour, mesure d’appareil préférée, jour local', () => {
    const days = dailyWeights(
      [
        m('2026-11-01', 80),
        m('2026-11-01', 81),
        m('2026-11-02', 79, { data_quality: 'measured' }),
        m('2026-11-02', 85),
        // 23 h 30 UTC le 2 = 0 h 30 le 3 à Paris
        { measured_at: '2026-11-02T23:30:00Z', weight_kg: '78.5', data_quality: 'declared' },
        m('2026-11-04', null, { waist_cm: 80 }),
      ],
      TZ,
    );
    expect(days).toEqual([
      { date: '2026-11-01', weightKg: 80.5, quality: 'declared', count: 2 },
      { date: '2026-11-02', weightKg: 79, quality: 'measured', count: 1 },
      { date: '2026-11-03', weightKg: 78.5, quality: 'declared', count: 1 },
    ]);
  });
});

describe('tendance', () => {
  it('lisse les variations et rattrape après un trou', () => {
    const t = weightTrend([
      { date: '2026-11-01', weightKg: 80, quality: 'declared', count: 1 },
      { date: '2026-11-02', weightKg: 82, quality: 'declared', count: 1 },
      { date: '2026-11-12', weightKg: 78, quality: 'declared', count: 1 },
    ]);
    expect(t[0]?.trendKg).toBe(80);
    expect(t[1]?.trendKg).toBe(80.2);
    // 10 jours sans pesée : coefficient 1 - 0,9^10 ≈ 0,65
    expect(t[2]?.trendKg).toBeCloseTo(80.2 + (1 - 0.9 ** 10) * (78 - 80.2), 2);
  });

  it('variation de la tendance sur la période', () => {
    const days = dailyWeights(series('2026-10-01', 60, 85, -0.5), TZ);
    const ch = trendChange(weightTrend(days), '2026-11-29', 30);
    expect(ch?.deltaKg).toBeLessThan(-1.5);
    expect(ch?.deltaKg).toBeGreaterThan(-2.5);
    expect(trendChange(weightTrend(days), '2026-11-29', 120)).toBeNull();
  });
});

describe('rythme', () => {
  it('pente des moindres carrés en kg et en % par semaine', () => {
    const days = dailyWeights(series('2026-11-01', 28, 80, -0.6), TZ);
    const r = weightRate(days, '2026-11-28');
    expect(r?.kgPerWeek).toBeCloseTo(-0.6, 2);
    expect(r?.pctPerWeek).toBeCloseTo((-0.6 / 79.2) * 100, 1);
    expect(r?.points).toBe(28);
  });

  it('null sans assez de pesées ou sur une durée trop courte', () => {
    expect(
      weightRate(dailyWeights(series('2026-11-01', 3, 80, -1, 5), TZ), '2026-11-28'),
    ).toBeNull();
    expect(weightRate(dailyWeights(series('2026-11-20', 8, 80, -1), TZ), '2026-11-28')).toBeNull();
    expect(
      weightRate(dailyWeights(series('2026-11-10', 4, 80, -1, 4), TZ), '2026-11-28'),
    ).not.toBeNull();
  });
});

describe('composition', () => {
  const ms = [
    m('2026-11-01', 80, { body_fat_pct: 20, body_fat_method: 'smart_scale' }),
    m('2026-11-08', 79, { body_fat_pct: 25, body_fat_method: 'skinfold' }),
    m('2026-11-15', 79, { body_fat_pct: 19, body_fat_method: 'smart_scale', muscle_mass_kg: 60 }),
    m('2026-11-20', null, { body_fat_pct: 18 }),
  ];

  it('masse grasse et masse maigre de chaque mesure avec poids', () => {
    const s = compositionSeries(ms, TZ);
    expect(s).toHaveLength(3);
    expect(s[0]).toMatchObject({ fatMassKg: 16, leanMassKg: 64 });
    expect(s[2]).toMatchObject({ fatMassKg: 15, leanMassKg: 64, muscleMassKg: 60 });
  });

  it('ne compare que des mesures de même méthode', () => {
    const c = compositionChange(compositionSeries(ms, TZ), '2026-11-30', 60);
    expect(c).toMatchObject({
      method: 'smart_scale',
      days: 14,
      fatMassDeltaKg: -1,
      leanMassDeltaKg: 0,
      bodyFatDeltaPct: -1,
    });
    expect(compositionChange(compositionSeries(ms.slice(1, 3), TZ), '2026-11-30', 60)).toBeNull();
  });

  it('mensurations : dernière valeur et variation sur la période', () => {
    const f = fieldSummaries(
      [
        m('2026-10-01', null, { waist_cm: 90 }),
        m('2026-11-01', null, { waist_cm: 88 }),
        m('2026-11-25', 78, { waist_cm: '86.5' }),
      ],
      TZ,
      '2026-11-30',
      30,
    );
    expect(f.waist_cm).toEqual({
      latest: 86.5,
      date: '2026-11-25',
      change: -1.5,
      since: '2026-11-01',
      points: 2,
    });
    expect(f.hip_cm).toBeUndefined();
  });
});

describe('objectif et cible', () => {
  it('objectif de composition prioritaire', () => {
    expect(primaryBodyGoal(['performance', 'fat_loss', 'muscle_gain'])).toBe('fat_loss');
    expect(primaryBodyGoal(['endurance'])).toBeNull();
  });

  it('rythme comparé à l’objectif', () => {
    expect(assessRate('fat_loss', -1.4).status).toBe('too_fast');
    expect(assessRate('fat_loss', -0.6).status).toBe('on_track');
    expect(assessRate('fat_loss', 0).status).toBe('too_slow');
    expect(assessRate('fat_loss', 0.3).status).toBe('opposite');
    expect(assessRate('muscle_gain', 0.8).status).toBe('too_fast');
    expect(assessRate('muscle_gain', 0.3).status).toBe('on_track');
    expect(assessRate('muscle_gain', -0.4).status).toBe('opposite');
    expect(assessRate('maintenance', 0.1).status).toBe('on_track');
    expect(assessRate('recomposition', -0.5).status).toBe('drifting');
  });

  it('projection au rythme actuel et rythme nécessaire pour la date', () => {
    const p = goalProjection({
      currentKg: 80,
      targetKg: 76,
      kgPerWeek: -0.5,
      asOf: '2026-12-01',
      targetDate: '2027-01-26',
    });
    expect(p).toMatchObject({
      remainingKg: -4,
      reached: false,
      weeksAtRate: 8,
      eta: '2027-01-26',
      requiredKgPerWeek: -0.5,
    });
    expect(p.ambitious).toBe(false);
    const fast = goalProjection({
      currentKg: 80,
      targetKg: 72,
      kgPerWeek: 0.2,
      asOf: '2026-12-01',
      targetDate: '2026-12-29',
    });
    expect(fast.weeksAtRate).toBeNull();
    expect(fast.ambitious).toBe(true);
    expect(
      goalProjection({
        currentKg: 76.1,
        targetKg: 76,
        kgPerWeek: -0.5,
        asOf: '2026-12-01',
        targetDate: null,
      }).reached,
    ).toBe(true);
    expect(
      goalProjection({
        currentKg: 80,
        targetKg: 70,
        kgPerWeek: -0.05,
        asOf: '2026-12-01',
        targetDate: null,
      }).weeksAtRate,
    ).toBeNull();
  });
});

describe('synthèse', () => {
  it('enveloppe commune, avertissements et objectif', () => {
    const input = {
      measurements: [
        ...series('2026-11-01', 15, 82, -0.7, 2),
        m('2026-11-29', 80.6, { body_fat_pct: 22, body_fat_method: 'dexa' }),
        m('2026-11-02', 81.9, { body_fat_pct: 18, body_fat_method: 'smart_scale' }),
      ],
      timeZone: TZ,
      asOf: '2026-11-30',
      goals: ['fat_loss'] as const,
      target: { weightKg: 76, bodyFatPct: null, waistCm: null, date: '2027-01-15' },
      periodDays: 30,
    };
    const r = bodyCompositionSummary({ ...input, goals: [...input.goals] });
    expect(r.algorithm).toEqual({ id: 'body.weight_trend', version: '1.0.0' });
    expect(r.inputsHash).toMatch(/^[0-9a-f]{64}$/);
    expect(r.value.rate?.kgPerWeek).toBeLessThan(0);
    expect(r.value.rateAssessment?.goal).toBe('fat_loss');
    expect(r.value.projection?.remainingKg).toBeLessThan(0);
    expect(r.value.composition.latest?.method).toBe('dexa');
    expect(r.value.composition.change).toBeNull();
    expect(r.warnings.map((w) => w.code)).toContain('mixed_body_fat_methods');
    expect(r.dataQuality).toBe('declared');
    expect(r.completeness).toBe(1);
  });

  it('sans données : rien d’inventé', () => {
    const r = bodyCompositionSummary({
      measurements: [],
      timeZone: TZ,
      asOf: '2026-11-30',
      goals: [],
      target: null,
      periodDays: 30,
    });
    expect(r.value.latest).toBeNull();
    expect(r.value.rate).toBeNull();
    expect(r.value.projection).toBeNull();
    expect(r.warnings).toEqual([]);
    expect(r.completeness).toBe(0);
  });
});
