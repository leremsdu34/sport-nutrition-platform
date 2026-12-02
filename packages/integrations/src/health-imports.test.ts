import { describe, expect, it } from 'vitest';
import { decodeFit, FitDecodeError, fitCrc } from './fit/decoder';
import { fitSportToTandem, parseFitFile } from './fit/activity';
import { elevationGain, parseTcxFile, TcxParseError } from './tcx';
import { detectFileFormat, parseActivityFile } from './files';
import {
  HC_READ_RECORD_TYPES,
  HC_RECORD_LABELS,
  normalizeHealthConnect,
  type HcRecords,
} from './health-connect';
import { toImportPayload } from './payload';
import { normalizeHealthKit, type HkRecords } from './healthkit';
import { parsePriorities, sanitizeActivity, sourceRank } from './normalize';
import {
  mergeChanges,
  overlapRatio,
  planActivityImport,
  summarizePlan,
  type ExistingActivity,
} from './dedupe';
import { FitBuilder, fitTime, sampleActivityFit } from './test-utils/fit-builder';
import type { NormalizedActivity } from '@tandem/domain';

describe('décodeur FIT', () => {
  it('CRC du protocole (vecteur connu)', () => {
    // CRC-16/ARC de "123456789" = 0xBB3D, identique au CRC FIT.
    expect(fitCrc(Uint8Array.from('123456789', (c) => c.charCodeAt(0)))).toBe(0xbb3d);
  });

  it('lit file_id, session (gros-boutiste), champs développeur et horodatage compressé', () => {
    const bytes = sampleActivityFit({
      start: '2026-11-28T08:00:00Z',
      sport: 1,
      timerS: 3000,
      distanceM: 10000,
      avgHr: 152,
      maxHr: 178,
      cadence: 85,
      name: 'Run',
    });
    const { messages, files } = decodeFit(bytes);
    expect(files).toBe(1);
    expect(messages.map((m) => m.num)).toEqual([0, 18, 34]);
    const session = messages[1]!;
    expect(session.fields.get(9)).toBe(1_000_000);
    expect(session.fields.get(110)).toBe('Run');
  });

  it('valeurs invalides → null, jamais 0', () => {
    const bytes = sampleActivityFit({
      start: '2026-11-28T08:00:00Z',
      sport: 10,
      subSport: 20,
      timerS: 1800,
    });
    const batch = parseFitFile(bytes, { fileHash: 'f'.repeat(64) });
    const a = batch.activities[0]!;
    expect(a.sport).toBe('strength_training');
    expect(a.distanceM).toBeNull();
    expect(a.avgHr).toBeNull();
    expect(a.avgCadenceSpm).toBeNull();
  });

  it('normalise une course : durée chronométrée, cadence en pas/min, identifiant stable', () => {
    const bytes = sampleActivityFit({
      start: '2026-11-28T08:00:00Z',
      sport: 1,
      timerS: 3000,
      distanceM: 10000,
      avgHr: 152,
      maxHr: 178,
      cadence: 85,
      serial: 3400123456,
    });
    const a = parseFitFile(bytes, { fileHash: 'a'.repeat(64) }).activities[0]!;
    expect(a).toMatchObject({
      source: 'file_import',
      sport: 'running',
      startedAt: '2026-11-28T08:00:00.000Z',
      durationS: 3000,
      distanceM: 10000,
      elevationGainM: 42,
      avgCadenceSpm: 170,
      energyKcal: 450,
      avgHr: 152,
      maxHr: 178,
      origin: 'Garmin #4440',
    });
    expect(a.externalId).toBe(`fit:3400123456-${fitTime('2026-11-28T08:00:00Z')}:0`);
    // Même fichier, autre empreinte (renommé) : même identifiant.
    expect(parseFitFile(bytes, { fileHash: 'b'.repeat(64) }).activities[0]!.externalId).toBe(
      a.externalId,
    );
  });

  it('sans numéro de série : identifiant fondé sur l’empreinte du fichier', () => {
    const bytes = sampleActivityFit({
      start: '2026-11-28T08:00:00Z',
      sport: 2,
      timerS: 600,
      serial: null,
    });
    expect(parseFitFile(bytes, { fileHash: 'c'.repeat(64) }).activities[0]!.externalId).toBe(
      `fit:${'c'.repeat(32)}:0`,
    );
  });

  it('refuse un fichier corrompu, tronqué ou étranger', () => {
    const bytes = sampleActivityFit({ start: '2026-11-28T08:00:00Z', sport: 1, timerS: 600 });
    const corrupted = bytes.slice();
    corrupted[40] = (corrupted[40]! + 1) & 0xff;
    expect(() => decodeFit(corrupted)).toThrow(FitDecodeError);
    expect(() => decodeFit(bytes.slice(0, bytes.length - 10))).toThrow(/tronqué/);
    expect(() => decodeFit(Uint8Array.from([1, 2, 3]))).toThrow(FitDecodeError);
  });

  it('lit les fichiers FIT chaînés', () => {
    const a = sampleActivityFit({ start: '2026-11-28T08:00:00Z', sport: 1, timerS: 600 });
    const b = sampleActivityFit({ start: '2026-11-29T08:00:00Z', sport: 2, timerS: 900 });
    const both = new Uint8Array(a.length + b.length);
    both.set(a);
    both.set(b, a.length);
    expect(decodeFit(both).files).toBe(2);
  });

  it('séance de moins d’une minute rejetée avec sa raison', () => {
    const bytes = sampleActivityFit({ start: '2026-11-28T08:00:00Z', sport: 1, timerS: 30 });
    const batch = parseFitFile(bytes, { fileHash: 'd'.repeat(64) });
    expect(batch.activities).toHaveLength(0);
    expect(batch.rejected[0]!.reason).toMatch(/moins d’une minute/);
  });

  it('pesée d’une balance (weight_scale)', () => {
    const t = fitTime('2026-11-28T07:00:00Z');
    const bytes = new FitBuilder()
      .define(0, 0, [
        { num: 0, type: 'enum' },
        { num: 1, type: 'uint16' },
      ])
      .data(0, [9, 1])
      .define(1, 30, [
        { num: 253, type: 'uint32' },
        { num: 0, type: 'uint16' },
      ])
      .data(1, [t, 7245])
      .build();
    const batch = parseFitFile(bytes, { fileHash: 'e'.repeat(64) });
    expect(batch.weights).toEqual([
      expect.objectContaining({
        weightKg: 72.45,
        bodyFatPct: null,
        measuredAt: '2026-11-28T07:00:00.000Z',
      }),
    ]);
  });

  it('pesée avec masse grasse (percent_fat), valeur invalide ignorée', () => {
    const t = fitTime('2026-11-28T07:00:00Z');
    const bytes = new FitBuilder()
      .define(0, 0, [
        { num: 0, type: 'enum' },
        { num: 1, type: 'uint16' },
      ])
      .data(0, [9, 1])
      .define(1, 30, [
        { num: 253, type: 'uint32' },
        { num: 0, type: 'uint16' },
        { num: 1, type: 'uint16' },
      ])
      .data(1, [t, 7245, 1834])
      .data(1, [t + 86400, 7230, 0xffff])
      .build();
    const batch = parseFitFile(bytes, { fileHash: 'f'.repeat(64) });
    expect(batch.weights.map((w) => w.bodyFatPct)).toEqual([18.3, null]);
  });

  it('sports FIT', () => {
    expect(fitSportToTandem(8, 0)).toBe('tennis');
    expect(fitSportToTandem(4, 1)).toBe('running');
    expect(fitSportToTandem(10, 43)).toBe('yoga_mobility');
    expect(fitSportToTandem(11, 0)).toBe('other');
    expect(fitSportToTandem(null, null)).toBe('other');
  });
});

const TCX = `<?xml version="1.0" encoding="UTF-8"?>
<TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2" xmlns:ns3="http://www.garmin.com/xmlschemas/ActivityExtension/v2">
 <Activities>
  <Activity Sport="Running">
   <Id>2026-11-27T17:30:00.000Z</Id>
   <Lap StartTime="2026-11-27T17:30:00.000Z">
    <TotalTimeSeconds>600</TotalTimeSeconds><DistanceMeters>2000</DistanceMeters><Calories>150</Calories>
    <AverageHeartRateBpm><Value>140</Value></AverageHeartRateBpm>
    <MaximumHeartRateBpm><Value>160</Value></MaximumHeartRateBpm>
    <Track>
     <Trackpoint><Time>2026-11-27T17:30:00Z</Time><AltitudeMeters>100</AltitudeMeters><DistanceMeters>0</DistanceMeters></Trackpoint>
     <Trackpoint><Time>2026-11-27T17:31:00Z</Time><AltitudeMeters>101</AltitudeMeters><DistanceMeters>200</DistanceMeters></Trackpoint>
     <Trackpoint><Time>2026-11-27T17:32:00Z</Time><AltitudeMeters>110</AltitudeMeters><DistanceMeters>400</DistanceMeters></Trackpoint>
    </Track>
    <Extensions><ns3:LX><ns3:AvgRunCadence>84</ns3:AvgRunCadence></ns3:LX></Extensions>
   </Lap>
   <Lap StartTime="2026-11-27T17:40:00.000Z">
    <TotalTimeSeconds>1200</TotalTimeSeconds><DistanceMeters>4000</DistanceMeters><Calories>300</Calories>
    <AverageHeartRateBpm><Value>155</Value></AverageHeartRateBpm>
    <MaximumHeartRateBpm><Value>172</Value></MaximumHeartRateBpm>
    <Track>
     <Trackpoint><Time>2026-11-27T17:40:00Z</Time><AltitudeMeters>109</AltitudeMeters></Trackpoint>
     <Trackpoint><Time>2026-11-27T17:50:00Z</Time><AltitudeMeters>115</AltitudeMeters></Trackpoint>
    </Track>
    <Extensions><ns3:LX><ns3:AvgRunCadence>88</ns3:AvgRunCadence></ns3:LX></Extensions>
   </Lap>
   <Creator xsi:type="Device_t"><Name>Forerunner 265</Name><UnitId>3412345678</UnitId></Creator>
  </Activity>
 </Activities>
</TrainingCenterDatabase>`;

describe('TCX', () => {
  it('additionne les tours et pondère FC et cadence par la durée', () => {
    const a = parseTcxFile(TCX).activities[0]!;
    expect(a).toMatchObject({
      sport: 'running',
      startedAt: '2026-11-27T17:30:00.000Z',
      durationS: 1800,
      distanceM: 6000,
      energyKcal: 450,
      avgHr: 150, // (140×600 + 155×1200) / 1800
      maxHr: 172,
      avgCadenceSpm: 173, // (84×600 + 88×1200) / 1800 × 2
      origin: 'Forerunner 265',
      externalId: 'tcx:3412345678:2026-11-27T17:30:00.000Z',
    });
    // 100 → 101 (bruit < 2 m) → 110 → 109 (bruit) → 115 : +10 puis +5.
    expect(a.elevationGainM).toBe(15);
  });

  it('dénivelé avec hystérésis', () => {
    expect(elevationGain([100, 101, 100, 101, 100])).toBe(0);
    expect(elevationGain([100, 105, 103, 108])).toBe(10);
    expect(elevationGain([100])).toBeNull();
  });

  it('refuse un XML qui n’est pas un TCX', () => {
    expect(() => parseTcxFile('<gpx></gpx>')).toThrow(TcxParseError);
  });
});

describe('fichiers', () => {
  it('reconnaît le format au contenu, et rejette proprement l’inconnu', () => {
    const fit = sampleActivityFit({ start: '2026-11-28T08:00:00Z', sport: 1, timerS: 600 });
    expect(detectFileFormat(fit)).toBe('fit');
    const tcx = Uint8Array.from(TCX, (c) => c.charCodeAt(0) & 0xff);
    expect(detectFileFormat(tcx)).toBe('tcx');
    const unknown = parseActivityFile('photo.jpg', Uint8Array.from([0xff, 0xd8, 0xff]));
    expect(unknown.format).toBeNull();
    expect(unknown.batch.rejected[0]!.reason).toMatch(/photo\.jpg : format non reconnu/);
    const broken = fit.slice(0, 30);
    expect(parseActivityFile('cassé.fit', broken).batch.rejected[0]!.reason).toMatch(/cassé\.fit/);
    expect(parseActivityFile('ok.fit', fit).batch.activities).toHaveLength(1);
    const zip = parseActivityFile('export.zip', Uint8Array.from([0x50, 0x4b, 3, 4, 0, 0]));
    expect(zip.batch.rejected[0]!.reason).toMatch(/décompresse/);
  });
});

const hcMeta = (id: string, origin = 'com.garmin.android.apps.connectmobile') => ({
  id,
  dataOrigin: origin,
  device: { manufacturer: 'Garmin', model: 'Forerunner 265' },
});
const emptyHc = (): HcRecords => ({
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
});

describe('Health Connect', () => {
  it('séance : mesures de la même application d’origine, FC des échantillons', () => {
    const r = emptyHc();
    r.sessions.push({
      startTime: '2026-11-28T07:00:00Z',
      endTime: '2026-11-28T07:45:00Z',
      exerciseType: 56,
      metadata: hcMeta('s1'),
    });
    r.distance.push(
      {
        startTime: '2026-11-28T07:00:00Z',
        endTime: '2026-11-28T07:45:00Z',
        distance: { inMeters: 8123.4 },
        metadata: hcMeta('d1'),
      },
      // Une autre application (téléphone) a aussi compté la distance : pas de double comptage.
      {
        startTime: '2026-11-28T07:00:00Z',
        endTime: '2026-11-28T07:45:00Z',
        distance: { inMeters: 7900 },
        metadata: hcMeta('d2', 'com.sec.android.app.shealth'),
      },
    );
    r.activeCalories.push({
      startTime: '2026-11-28T07:00:00Z',
      endTime: '2026-11-28T07:45:00Z',
      energy: { inKilocalories: 512.6 },
      metadata: hcMeta('c1'),
    });
    r.heartRate.push({
      startTime: '2026-11-28T07:00:00Z',
      endTime: '2026-11-28T07:45:00Z',
      metadata: hcMeta('h1'),
      samples: [
        { time: '2026-11-28T07:05:00Z', beatsPerMinute: 140 },
        { time: '2026-11-28T07:20:00Z', beatsPerMinute: 160 },
        { time: '2026-11-28T07:40:00Z', beatsPerMinute: 171 },
        { time: '2026-11-28T08:30:00Z', beatsPerMinute: 90 }, // hors séance
      ],
    });
    const a = normalizeHealthConnect(r, 'Europe/Paris').activities[0]!;
    expect(a).toMatchObject({
      source: 'health_connect',
      externalId: 'hc:s1',
      sport: 'running',
      durationS: 2700,
      distanceM: 8123.4,
      energyKcal: 513,
      avgHr: 157,
      maxHr: 171,
      origin: 'com.garmin.android.apps.connectmobile · Garmin Forerunner 265',
    });
  });

  it('sommeil : temps endormi par phases, jour du réveil dans le fuseau', () => {
    const r = emptyHc();
    r.sleep.push({
      startTime: '2026-11-27T22:30:00Z',
      endTime: '2026-11-28T06:00:00Z',
      metadata: hcMeta('n1'),
      stages: [
        { startTime: '2026-11-27T22:30:00Z', endTime: '2026-11-27T22:45:00Z', stage: 1 },
        { startTime: '2026-11-27T22:45:00Z', endTime: '2026-11-28T01:00:00Z', stage: 4 },
        { startTime: '2026-11-28T01:00:00Z', endTime: '2026-11-28T03:00:00Z', stage: 5 },
        { startTime: '2026-11-28T03:00:00Z', endTime: '2026-11-28T05:00:00Z', stage: 6 },
        { startTime: '2026-11-28T05:00:00Z', endTime: '2026-11-28T06:00:00Z', stage: 4 },
      ],
    });
    expect(normalizeHealthConnect(r, 'Europe/Paris').sleep[0]).toMatchObject({
      localDate: '2026-11-28',
      asleepMin: 435,
      awakeMin: 15,
      deepMin: 120,
      lightMin: 195,
      remMin: 120,
    });
  });

  it('FC de repos et VFC : une valeur par jour (médiane), bornes respectées', () => {
    const r = emptyHc();
    r.restingHeartRate.push(
      { time: '2026-11-28T05:00:00Z', beatsPerMinute: 48, metadata: hcMeta('r1') },
      { time: '2026-11-28T12:00:00Z', beatsPerMinute: 52, metadata: hcMeta('r2') },
      { time: '2026-11-28T13:00:00Z', beatsPerMinute: 300, metadata: hcMeta('r3') },
    );
    r.hrv.push({
      time: '2026-11-28T05:00:00Z',
      heartRateVariabilityMillis: 61.24,
      metadata: hcMeta('v1'),
    });
    expect(normalizeHealthConnect(r, 'Europe/Paris').daily).toEqual([
      expect.objectContaining({ localDate: '2026-11-28', restingHr: 50, hrvRmssdMs: 61.2 }),
    ]);
  });

  it('poids hors limites rejeté, séance trop courte rejetée', () => {
    const r = emptyHc();
    r.weight.push({
      time: '2026-11-28T06:00:00Z',
      weight: { inKilograms: 5 },
      metadata: hcMeta('w1'),
    });
    r.weight.push({
      time: '2026-11-28T06:00:00Z',
      weight: { inKilograms: 71.234 },
      metadata: hcMeta('w2'),
    });
    r.sessions.push({
      startTime: '2026-11-28T07:00:00Z',
      endTime: '2026-11-28T07:00:30Z',
      exerciseType: 56,
      metadata: hcMeta('s'),
    });
    const b = normalizeHealthConnect(r, 'Europe/Paris');
    expect(b.weights).toEqual([expect.objectContaining({ weightKg: 71.23, externalId: 'hc:w2' })]);
    expect(b.rejected.map((x) => x.kind).sort()).toEqual(['activity', 'weight']);
  });

  it('masse grasse rattachée à la pesée de la même balance, sinon mesure à part', () => {
    const r = emptyHc();
    const scale = (id: string) => ({ ...hcMeta(id), dataOrigin: 'com.withings.wiscale2' });
    r.weight.push({
      time: '2026-11-28T06:00:00Z',
      weight: { inKilograms: 72 },
      metadata: scale('w1'),
    });
    r.weight.push({
      time: '2026-11-29T06:00:00Z',
      weight: { inKilograms: 71.8 },
      metadata: hcMeta('w2'),
    });
    r.bodyFat = [
      // Même balance, 30 s après la pesée : même mesure.
      { time: '2026-11-28T06:00:30Z', percentage: 18.44, metadata: scale('f1') },
      // Autre application que la pesée du jour : mesure séparée, sans poids.
      { time: '2026-11-29T06:00:00Z', percentage: 19.1, metadata: scale('f2') },
      { time: '2026-11-30T06:00:00Z', percentage: 85, metadata: scale('f3') },
    ];
    const b = normalizeHealthConnect(r, 'Europe/Paris');
    expect(b.weights).toEqual([
      expect.objectContaining({ externalId: 'hc:w1', weightKg: 72, bodyFatPct: 18.4 }),
      expect.objectContaining({ externalId: 'hc:w2', weightKg: 71.8, bodyFatPct: null }),
      expect.objectContaining({ externalId: 'hc:f2', weightKg: null, bodyFatPct: 19.1 }),
    ]);
    expect(b.rejected).toEqual([
      expect.objectContaining({ kind: 'body_fat', externalId: 'hc:f3' }),
    ]);
    const payload = toImportPayload([], b);
    expect(payload.weights[2]).toEqual(
      expect.objectContaining({ weight_kg: null, body_fat_pct: 19.1, external_id: 'hc:f2' }),
    );
  });

  it('la masse grasse fait partie des autorisations demandées', () => {
    expect(HC_READ_RECORD_TYPES).toContain('BodyFat');
    expect(HC_RECORD_LABELS.BodyFat).toBe('Masse grasse');
  });
});

describe('Apple Santé (préparé)', () => {
  it('séance, sommeil, FC de repos, poids ; pas de VFC (SDNN non comparable)', () => {
    const src = {
      sourceRevision: { source: { bundleIdentifier: 'com.apple.health', name: 'Apple Watch' } },
    };
    const r: HkRecords = {
      workouts: [
        {
          ...src,
          uuid: 'W1',
          workoutActivityType: 50,
          startDate: new Date('2026-11-28T17:00:00Z'),
          endDate: new Date('2026-11-28T18:00:00Z'),
          duration: { quantity: 55, unit: 'min' },
          totalEnergyBurned: { quantity: 1255, unit: 'kJ' },
        },
      ],
      heartRate: [
        {
          ...src,
          uuid: 'h1',
          startDate: '2026-11-28T17:10:00Z',
          endDate: '2026-11-28T17:10:00Z',
          quantity: 120,
          unit: 'count/min',
        },
        {
          ...src,
          uuid: 'h2',
          startDate: '2026-11-28T17:30:00Z',
          endDate: '2026-11-28T17:30:00Z',
          quantity: 140,
          unit: 'count/min',
        },
      ],
      restingHeartRate: [
        {
          ...src,
          uuid: 'r1',
          startDate: '2026-11-28T06:00:00Z',
          endDate: '2026-11-28T06:00:00Z',
          quantity: 51,
          unit: 'count/min',
        },
      ],
      sleep: [
        {
          ...src,
          uuid: 'z1',
          startDate: '2026-11-27T23:00:00Z',
          endDate: '2026-11-28T02:00:00Z',
          value: 3,
        },
        {
          ...src,
          uuid: 'z2',
          startDate: '2026-11-28T02:00:00Z',
          endDate: '2026-11-28T02:20:00Z',
          value: 2,
        },
        {
          ...src,
          uuid: 'z3',
          startDate: '2026-11-28T02:20:00Z',
          endDate: '2026-11-28T06:20:00Z',
          value: 4,
        },
      ],
      bodyMass: [
        {
          ...src,
          uuid: 'b1',
          startDate: '2026-11-28T06:30:00Z',
          endDate: '2026-11-28T06:30:00Z',
          quantity: 160,
          unit: 'lb',
        },
      ],
    };
    const b = normalizeHealthKit(r, 'Europe/Paris');
    expect(b.activities[0]).toMatchObject({
      sport: 'strength_training',
      durationS: 3300,
      energyKcal: 300,
      avgHr: 130,
    });
    expect(b.sleep[0]).toMatchObject({
      localDate: '2026-11-28',
      asleepMin: 420,
      awakeMin: 20,
      deepMin: 240,
    });
    expect(b.daily[0]).toMatchObject({ restingHr: 51, hrvRmssdMs: null });
    expect(b.weights[0]!.weightKg).toBe(72.57);
  });
});

const act = (over: Partial<NormalizedActivity> = {}): NormalizedActivity => ({
  source: 'health_connect',
  externalId: 'hc:1',
  origin: 'Garmin',
  sport: 'running',
  sourceSport: 'hc:56',
  title: null,
  startedAt: '2026-11-28T07:00:00.000Z',
  durationS: 2700,
  distanceM: 8000,
  elevationGainM: 50,
  avgCadenceSpm: null,
  energyKcal: 500,
  avgHr: 150,
  maxHr: 170,
  ...over,
});
const existing = (over: Partial<ExistingActivity> = {}): ExistingActivity => ({
  id: 'a1',
  sport: 'running',
  started_at: '2026-11-28T07:05:00.000Z',
  duration_s: 2400,
  source_type: 'manual',
  external_id: null,
  title: 'Footing',
  distance_m: 7500,
  elevation_gain_m: null,
  avg_cadence_spm: null,
  energy_kcal: null,
  avg_hr: null,
  max_hr: null,
  ...over,
});

describe('doublons et priorité des sources', () => {
  it('recouvrement relatif à la séance la plus courte', () => {
    expect(overlapRatio(act(), { startedAt: '2026-11-28T07:05:00.000Z', durationS: 2400 })).toBe(1);
    expect(overlapRatio(act(), { startedAt: '2026-11-28T08:00:00.000Z', durationS: 600 })).toBe(0);
  });

  it('nouvelle séance, séance déjà importée', () => {
    const plan = planActivityImport(
      [act(), act({ externalId: 'hc:2', startedAt: '2026-11-29T07:00:00.000Z' })],
      [],
      [{ source_type: 'health_connect', external_id: 'hc:2' }],
    );
    expect(plan.map((p) => p.action)).toEqual(['create', 'known']);
  });

  it('saisie manuelle qui recouvre : fusion proposée, champs modifiés listés', () => {
    const [p] = planActivityImport([act()], [existing()], []);
    expect(p!.action).toBe('merge');
    expect(p!.target!.id).toBe('a1');
    expect(p!.fillOnly).toBe(false);
    expect(p!.changes).toEqual([
      'duration_s',
      'distance_m',
      'elevation_gain_m',
      'energy_kcal',
      'avg_hr',
      'max_hr',
    ]);
  });

  it('sports incompatibles : pas de doublon', () => {
    const [p] = planActivityImport([act()], [existing({ sport: 'tennis' })], []);
    expect(p!.action).toBe('create');
  });

  it('source plus précise déjà importée : complément seul, ou ignorée si rien à apporter', () => {
    const fromFit = existing({
      source_type: 'file_import',
      external_id: 'fit:1',
      distance_m: 8050,
      elevation_gain_m: 48,
      energy_kcal: 510,
      avg_hr: 151,
      max_hr: 171,
    });
    expect(planActivityImport([act()], [fromFit], [])[0]!.action).toBe('ignore');
    const [fill] = planActivityImport([act({ avgCadenceSpm: 172 })], [fromFit], []);
    expect(fill).toMatchObject({ action: 'merge', fillOnly: true, changes: ['avg_cadence_spm'] });
  });

  it('source moins précise déjà importée : la nouvelle remplace ses mesures', () => {
    const fromHc = existing({
      source_type: 'health_connect',
      external_id: 'hc:9',
      distance_m: 7900,
    });
    const [p] = planActivityImport(
      [act({ source: 'file_import', externalId: 'fit:1' })],
      [fromHc],
      [],
    );
    expect(p).toMatchObject({ action: 'merge', fillOnly: false });
  });

  it('même séance écrite par deux applications : la plus complète est retenue', () => {
    const plan = planActivityImport(
      [
        act({ externalId: 'hc:phone', origin: 'Téléphone', avgHr: null, maxHr: null }),
        act({ externalId: 'hc:watch', origin: 'Garmin' }),
      ],
      [],
      [],
    );
    expect(plan.map((p) => p.action)).toEqual(['ignore', 'create']);
    expect(summarizePlan(plan)).toEqual({ create: 1, merge: 0, ignore: 1, known: 0 });
  });

  it('priorités personnalisées, valeurs hors bornes', () => {
    const custom = parsePriorities(
      { activities: ['health_connect', 'file_import', 'nope'], sleep: 'x' },
      ['health_connect', 'file_import', 'manual'],
    );
    expect(custom).toEqual({ activities: ['health_connect', 'file_import'] });
    expect(sourceRank('activities', 'health_connect', custom)).toBe(0);
    expect(sourceRank('activities', 'health_connect')).toBe(1);
    const s = sanitizeActivity(act({ avgHr: 20, maxHr: 300, avgCadenceSpm: 400, distanceM: 0 }));
    expect([s.avgHr, s.maxHr, s.avgCadenceSpm, s.distanceM]).toEqual([null, null, null, null]);
    expect(mergeChanges(act(), existing(), true)).toEqual([
      'elevation_gain_m',
      'energy_kcal',
      'avg_hr',
      'max_hr',
    ]);
  });
});

describe('corps de la requête d’import', () => {
  it('conforme au schéma de validation, sans les séances déjà importées', async () => {
    const { importPayloadSchema } = await import('@tandem/validation');
    const plan = planActivityImport(
      [
        act(),
        act({ externalId: 'hc:2', startedAt: '2026-11-29T07:00:00.000Z' }),
        act({ externalId: 'hc:3', startedAt: '2026-11-30T07:00:00.000Z' }),
      ],
      [
        existing({
          id: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
          started_at: '2026-11-29T07:00:00.000Z',
        }),
      ],
      [{ source_type: 'health_connect', external_id: 'hc:3' }],
    );
    const payload = toImportPayload(plan, { sleep: [], daily: [], weights: [] });
    expect(payload.activities.map((a) => [a.action, a.target_id])).toEqual([
      ['create', null],
      ['merge', '7c9e6679-7425-40de-944b-e07fc1f90ae7'],
    ]);
    expect(importPayloadSchema.safeParse(payload).success).toBe(true);
  });
});

describe('versions d’algorithmes ↔ migration', () => {
  it('chaque algorithme d’import est déclaré dans algorithm_versions', async () => {
    const { readFileSync, readdirSync } = await import('node:fs');
    const { ALGORITHMS } = await import('./index');
    const dir = new URL('../../../supabase/migrations/', import.meta.url);
    const sql = readdirSync(dir)
      .map((f) => readFileSync(new URL(f, dir), 'utf8'))
      .join('\n');
    for (const a of ALGORITHMS) expect(sql).toContain(`('${a.id}', '${a.version}'`);
  });
});

describe('Health Connect : fenêtres de lecture', () => {
  it('fusionne les séances qui se chevauchent et ajoute une marge', async () => {
    const { sessionWindows } = await import('./health-connect');
    const w = sessionWindows(
      [
        { startTime: '2026-11-02T10:00:00Z', endTime: '2026-11-02T11:00:00Z' },
        { startTime: '2026-11-01T08:00:00Z', endTime: '2026-11-01T09:00:00Z' },
        { startTime: '2026-11-02T11:04:00Z', endTime: '2026-11-02T11:30:00Z' },
        { startTime: 'invalide', endTime: '2026-11-03T00:00:00Z' },
      ],
      5 * 60 * 1000,
    );
    expect(w).toEqual([
      { startTime: '2026-11-01T07:55:00.000Z', endTime: '2026-11-01T09:05:00.000Z' },
      { startTime: '2026-11-02T09:55:00.000Z', endTime: '2026-11-02T11:35:00.000Z' },
    ]);
  });
  it('aucune séance : aucune fenêtre', async () => {
    const { sessionWindows } = await import('./health-connect');
    expect(sessionWindows([])).toEqual([]);
  });
});
