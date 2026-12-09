import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  EXERCISE_EQUIPMENT,
  EXERCISE_MEASURES,
  MUSCLE_GROUPS,
  PLANNED_SESSION_STATUSES,
  RUNNING_SESSION_TYPES,
  STRENGTH_FORMATS,
  TENNIS_SESSION_TYPES,
  addDays,
  expandRecurrence,
  formatDuration,
  formatHoursMinutes,
  formatPace,
  isoWeekday,
  monthGrid,
  parseDuration,
  startOfWeek,
  utcToZoned,
  weekDates,
  zonedTimeToUtc,
} from './training';
import { BODY_AREAS } from './profile';
import {
  distanceFromDisplay,
  distanceToDisplay,
  elevationToDisplay,
  paceToDisplay,
  speedToDisplay,
} from './units';

const dir = fileURLToPath(new URL('../../../supabase/migrations', import.meta.url));
const sql = readdirSync(dir)
  .filter((f) => f.endsWith('.sql'))
  .map((f) => readFileSync(join(dir, f), 'utf8'))
  .join('\n');
const quoted = (s: string) => [...s.matchAll(/'([^']+)'/g)].map((x) => x[1] as string);

function enumValues(name: string): string[] {
  const m = new RegExp(`create type public\\.${name} as enum \\(([^)]*)\\)`, 'i').exec(sql);
  if (!m?.[1]) throw new Error(`type ${name} introuvable`);
  return quoted(m[1]);
}
function checkValues(column: string): string[] {
  const m = new RegExp(`check \\(${column} (?:in \\(|<@ array\\[)([^\\])]*)`, 'i').exec(sql);
  if (!m?.[1]) throw new Error(`check de ${column} introuvable`);
  return quoted(m[1]);
}

describe('énumérations sportives TypeScript ↔ PostgreSQL', () => {
  it.each([
    ['running_session_type', RUNNING_SESSION_TYPES],
    ['strength_format', STRENGTH_FORMATS],
    ['tennis_session_type', TENNIS_SESSION_TYPES],
    ['planned_session_status', PLANNED_SESSION_STATUSES],
  ] as const)('type %s identique', (name, values) => {
    expect(enumValues(name)).toEqual([...values]);
  });

  it.each([
    ['muscle_group', MUSCLE_GROUPS],
    ['secondary_muscles', MUSCLE_GROUPS],
    ['required_equipment', EXERCISE_EQUIPMENT],
    ['measure', EXERCISE_MEASURES],
    ['discomfort_area', BODY_AREAS],
  ] as const)('liste contrôlée %s identique', (column, values) => {
    expect(checkValues(column)).toEqual([...values]);
  });
});

describe('dates du calendrier', () => {
  it('jour ISO', () => {
    expect(isoWeekday('2026-11-30')).toBe(1); // lundi
    expect(isoWeekday('2026-12-06')).toBe(7); // dimanche
  });
  it('début de semaine lundi ou dimanche', () => {
    expect(startOfWeek('2026-12-03')).toBe('2026-11-30');
    expect(startOfWeek('2026-12-03', 7)).toBe('2026-11-29');
    expect(startOfWeek('2026-12-06', 7)).toBe('2026-12-06');
    expect(weekDates('2026-11-30')).toHaveLength(7);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
  it('grille du mois en semaines complètes', () => {
    const g = monthGrid('2026-12');
    expect(g[0]).toBe('2026-11-30');
    expect(g.length % 7).toBe(0);
    expect(g).toContain('2026-12-31');
    expect(g.at(-1)).toBe('2027-01-03');
  });
  it('programme récurrent', () => {
    expect(expandRecurrence([2, 4], '2026-12-01', '2026-12-14')).toEqual([
      '2026-12-01',
      '2026-12-03',
      '2026-12-08',
      '2026-12-10',
    ]);
    expect(expandRecurrence([1, 2, 3, 4, 5, 6, 7], '2026-01-01', '2027-12-31')).toHaveLength(182);
  });
});

describe('durées et allures', () => {
  it('parseDuration', () => {
    expect(parseDuration('45')).toBe(2700);
    expect(parseDuration('45:30')).toBe(2730);
    expect(parseDuration('1:05:30')).toBe(3930);
    expect(parseDuration('1:75:00')).toBeNull();
    expect(parseDuration('abc')).toBeNull();
    expect(parseDuration('4:60')).toBeNull();
  });
  it('formatDuration et formatPace', () => {
    expect(formatDuration(3930)).toBe('1:05:30');
    expect(formatDuration(2730)).toBe('45:30');
    expect(formatPace(312.4)).toBe('5:12');
  });
  it('formatHoursMinutes : heures et minutes, jamais « 63 min »', () => {
    expect(formatHoursMinutes(63)).toBe('1 h 03');
    expect(formatHoursMinutes(120)).toBe('2 h');
    expect(formatHoursMinutes(45)).toBe('45 min');
    expect(formatHoursMinutes(59.6)).toBe('1 h');
  });
});

describe('unités sportives', () => {
  it('distance aller-retour', () => {
    for (const s of ['metric', 'imperial'] as const) {
      expect(distanceFromDisplay(distanceToDisplay(10000, s), s)).toBeCloseTo(10000, 9);
    }
    expect(distanceToDisplay(1609.344, 'imperial')).toBeCloseTo(1, 12);
  });
  it('allure, vitesse, dénivelé', () => {
    expect(paceToDisplay(300, 'imperial')).toBeCloseTo(482.8032, 6);
    expect(speedToDisplay(16.09344, 'imperial')).toBeCloseTo(10, 9);
    expect(elevationToDisplay(304.8, 'imperial')).toBeCloseTo(1000, 9);
  });
});

describe('fuseaux horaires', () => {
  it('heure locale → UTC', () => {
    expect(zonedTimeToUtc('2026-12-01', '18:30', 'Europe/Paris')).toBe('2026-12-01T17:30:00.000Z');
    expect(zonedTimeToUtc('2026-07-01', '18:30', 'Europe/Paris')).toBe('2026-07-01T16:30:00.000Z');
    expect(zonedTimeToUtc('2026-12-01', '08:00', 'America/New_York')).toBe(
      '2026-12-01T13:00:00.000Z',
    );
  });
  it('UTC → heure locale', () => {
    expect(utcToZoned('2026-12-01T23:30:00Z', 'Europe/Paris')).toEqual({
      date: '2026-12-02',
      time: '00:30',
    });
  });
});
