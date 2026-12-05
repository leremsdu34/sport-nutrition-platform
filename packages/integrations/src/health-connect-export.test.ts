import { describe, expect, it } from 'vitest';

import {
  buildHealthConnectExport,
  planHealthConnectExport,
  type ExportInput,
} from './health-connect-export';
import { normalizeHealthConnect, type HcRecords } from './health-connect';
import { toImportPayload } from './payload';

const NOW = Date.parse('2026-12-05T18:00:00Z');
const base: ExportInput = {
  activities: [],
  hcLinkedActivityIds: [],
  measurements: [],
  foodEntries: [],
  hydration: [],
  timeZone: 'Europe/Paris',
  now: NOW,
};
const activity = (id: string, source_type = 'manual') => ({
  id,
  sport: 'running' as const,
  title: 'Footing',
  started_at: '2026-12-04T07:00:00Z',
  duration_s: 3600,
  distance_m: 10000,
  energy_kcal: 650,
  notes: null,
  source_type,
  updated_at: '2026-12-04T08:05:00Z',
});
const food = (id: string, over: Partial<ExportInput['foodEntries'][number]> = {}) => ({
  id,
  local_date: '2026-12-05',
  meal_slot: 'lunch',
  consumed_time: null,
  name: 'Riz basmati',
  energy_kcal: 180,
  protein_g: 4,
  carbs_g: 39,
  sugars_g: 0.1,
  fat_g: 0.5,
  sat_fat_g: null,
  fiber_g: 1,
  salt_g: 0.5,
  validation_status: 'validated',
  updated_at: '2026-12-05T11:00:00Z',
  ...over,
});

describe('Tandem → Health Connect', () => {
  it('séance saisie : séance, calories et distance, identifiants stables', () => {
    const out = buildHealthConnectExport({ ...base, activities: [activity('a1')] });
    expect(out.map((r) => r.recordType)).toEqual([
      'ExerciseSession',
      'TotalCaloriesBurned',
      'Distance',
    ]);
    expect(out[0]).toMatchObject({
      exerciseType: 56,
      title: 'Footing',
      startTime: '2026-12-04T07:00:00.000Z',
      endTime: '2026-12-04T08:00:00.000Z',
      metadata: { clientRecordId: 'tandem:activity:a1', recordingMethod: 3 },
    });
    expect(out[0]).not.toHaveProperty('notes');
    expect(out[1]!.metadata.clientRecordId).toBe('tandem:activity:a1:energy');
  });

  it('ce qui vient de Health Connect n’y est jamais réécrit', () => {
    const out = buildHealthConnectExport({
      ...base,
      activities: [
        activity('hc', 'health_connect'),
        activity('linked'),
        activity('fit', 'file_import'),
      ],
      hcLinkedActivityIds: ['linked'],
      measurements: [
        {
          id: 'w1',
          measured_at: '2026-12-05T06:00:00Z',
          weight_kg: 72.4,
          body_fat_pct: null,
          source_type: 'health_connect',
          created_at: '2026-12-05T06:10:00Z',
        },
        {
          id: 'w2',
          measured_at: '2026-12-05T06:30:00Z',
          weight_kg: 72.1,
          body_fat_pct: 15.2,
          source_type: 'manual',
          created_at: '2026-12-05T06:31:00Z',
        },
      ],
    });
    const ids = out.map((r) => r.metadata.clientRecordId);
    expect(ids).toContain('tandem:activity:fit');
    expect(ids.some((i) => i.includes(':hc') || i.includes('linked'))).toBe(false);
    expect(ids.filter((i) => i.startsWith('tandem:body:'))).toEqual([
      'tandem:body:w2',
      'tandem:body:w2:fat',
    ]);
  });

  it('repas : heure type du créneau dans le fuseau, macros, sel → sodium ; rien dans le futur', () => {
    const out = buildHealthConnectExport({
      ...base,
      foodEntries: [
        food('f1'),
        food('f2', { meal_slot: 'dinner' }), // 19:30 à Paris : après NOW (18:00 UTC = 19:00)
        food('f3', { validation_status: 'pending' }),
        food('f4', { meal_slot: 'breakfast', consumed_time: '07:15:00' }),
      ],
    });
    expect(out.map((r) => r.metadata.clientRecordId)).toEqual(['tandem:food:f1', 'tandem:food:f4']);
    expect(out[0]).toMatchObject({
      recordType: 'Nutrition',
      mealType: 2,
      startTime: '2026-12-05T11:30:00.000Z',
      energy: { value: 180, unit: 'kilocalories' },
      totalCarbohydrate: { value: 39, unit: 'grams' },
      sodium: { value: 0.2, unit: 'grams' },
    });
    expect(out[0]).not.toHaveProperty('saturatedFat');
    expect(out[1]).toMatchObject({ mealType: 1, startTime: '2026-12-05T06:15:00.000Z' });
  });

  it('eau : à l’heure de la saisie le jour même, sinon à midi', () => {
    const out = buildHealthConnectExport({
      ...base,
      hydration: [
        { id: 'h1', local_date: '2026-12-05', volume_ml: 250, created_at: '2026-12-05T09:00:00Z' },
        { id: 'h2', local_date: '2026-12-03', volume_ml: 500, created_at: '2026-12-05T09:00:00Z' },
      ],
    });
    expect(out.map((r) => ('startTime' in r ? r.startTime : null))).toEqual([
      '2026-12-05T09:00:00.000Z',
      '2026-12-03T11:00:00.000Z',
    ]);
  });

  it('différence : nouveau ou modifié écrit, supprimé dans Tandem retiré', () => {
    const wanted = buildHealthConnectExport({ ...base, foodEntries: [food('f1'), food('f5')] });
    const v = Date.parse('2026-12-05T11:00:00Z');
    const plan = planHealthConnectExport(wanted, [
      { recordType: 'Nutrition', clientRecordId: 'tandem:food:f1', clientRecordVersion: v },
      { recordType: 'Nutrition', clientRecordId: 'tandem:food:f5', clientRecordVersion: v - 1 },
      { recordType: 'Nutrition', clientRecordId: 'tandem:food:gone', clientRecordVersion: v },
    ]);
    expect(plan.write.map((r) => r.metadata.clientRecordId)).toEqual(['tandem:food:f5']);
    expect([...plan.remove.entries()]).toEqual([['Nutrition', ['tandem:food:gone']]]);
  });
});

describe('Health Connect → Tandem', () => {
  const empty: HcRecords = {
    sessions: [],
    heartRate: [],
    distance: [],
    totalCalories: [],
    activeCalories: [],
    elevation: [],
    restingHeartRate: [],
    hrv: [],
    sleep: [],
    weight: [],
  };

  it('les enregistrements écrits par Tandem ne reviennent pas à l’import', () => {
    const batch = normalizeHealthConnect(
      {
        ...empty,
        weight: [
          {
            time: '2026-12-05T06:00:00Z',
            weight: { inKilograms: 72 },
            metadata: { id: 'x', clientRecordId: 'tandem:body:w2' },
          },
          {
            time: '2026-12-05T06:05:00Z',
            weight: { inKilograms: 72.3 },
            metadata: { id: 'y', dataOrigin: 'com.withings' },
          },
        ],
        sessions: [
          {
            startTime: '2026-12-04T07:00:00Z',
            endTime: '2026-12-04T08:00:00Z',
            exerciseType: 56,
            metadata: { id: 's', clientRecordId: 'tandem:activity:a1' },
          },
        ],
      },
      'Europe/Paris',
    );
    expect(batch.weights.map((w) => w.externalId)).toEqual(['hc:y']);
    expect(batch.activities).toEqual([]);
  });

  it('pas : un total par jour, envoyé dans les mesures quotidiennes', () => {
    const batch = normalizeHealthConnect(
      {
        ...empty,
        steps: [
          { date: '2026-12-04T00:00', count: 9876 },
          { date: '2026-12-05T00:00', count: 0 },
        ],
        restingHeartRate: [
          { time: '2026-12-04T05:00:00Z', beatsPerMinute: 48, metadata: { id: 'r' } },
        ],
      },
      'Europe/Paris',
    );
    expect(batch.daily).toEqual([
      expect.objectContaining({
        localDate: '2026-12-04',
        restingHr: 48,
        steps: 9876,
        externalId: 'hc:r',
      }),
    ]);
    const payload = toImportPayload([], batch);
    expect(payload.daily[0]).toMatchObject({ local_date: '2026-12-04', steps: 9876 });
  });
});
