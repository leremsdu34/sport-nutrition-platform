import { describe, expect, it } from 'vitest';
import {
  planReminders,
  zonedTimeToEpoch,
  type ReminderInput,
  type ReminderSettings,
} from './reminders';

// 2026-12-02 est un mercredi ; semaine du lundi 30 novembre au dimanche 6 décembre.
const settings: ReminderSettings = {
  notify_checkin: true,
  notify_training: true,
  notify_nutrition: true,
  notify_weekly_review: true,
  reminder_morning: '08:00:00',
  reminder_evening: '20:30:00',
  week_starts_on: 1,
};
const base: ReminderInput = {
  settings,
  today: '2026-12-02',
  nowTime: '07:00',
  healthConsent: true,
  checkinDone: false,
  foodLoggedToday: false,
  planned: [],
  activities: [],
  alerts: [],
};
const plan = (over: Partial<ReminderInput> = {}) => planReminders({ ...base, ...over });
const ids = (over: Partial<ReminderInput> = {}) => plan(over).map((r) => r.id);

describe('planReminders', () => {
  it('sans séance : check-in le matin, journal le soir, bilan le dimanche, sur 7 jours', () => {
    const r = plan();
    expect(r.filter((x) => x.kind === 'morning')).toHaveLength(7);
    expect(r.filter((x) => x.kind === 'food_log')).toHaveLength(7);
    expect(r.filter((x) => x.kind === 'weekly_review').map((x) => x.date)).toEqual(['2026-12-06']);
    expect(r[0]).toMatchObject({
      id: 'morning:2026-12-02',
      time: '08:00',
      title: 'Ton check-in du matin',
      url: '/recuperation/checkin',
    });
    expect(r.every((x, i) => i === 0 || r[i - 1]!.date + r[i - 1]!.time <= x.date + x.time)).toBe(
      true,
    );
  });

  it('semaine commençant le dimanche : bilan le samedi', () => {
    const r = plan({ settings: { ...settings, week_starts_on: 7 } });
    expect(r.filter((x) => x.kind === 'weekly_review').map((x) => x.date)).toEqual(['2026-12-05']);
  });

  it('ne programme rien de passé, et rien de ce qui est déjà fait aujourd’hui', () => {
    expect(ids({ nowTime: '09:00' })).not.toContain('morning:2026-12-02');
    expect(ids({ checkinDone: true })).not.toContain('morning:2026-12-02');
    expect(ids({ checkinDone: true })).toContain('morning:2026-12-03');
    expect(ids({ foodLoggedToday: true })).not.toContain('food_log:2026-12-02');
    expect(ids({ foodLoggedToday: true })).toContain('food_log:2026-12-03');
    expect(ids({ nowTime: '21:00' })[0]).toBe('morning:2026-12-03');
  });

  it('séance du jour : un seul rappel le matin, avec l’heure et le check-in', () => {
    const r = plan({
      planned: [
        {
          id: 's2',
          scheduled_on: '2026-12-02',
          start_time: null,
          label: 'Gainage',
          status: 'planned',
        },
        {
          id: 's1',
          scheduled_on: '2026-12-02',
          start_time: '18:30:00',
          label: 'Fractionné 6 × 800 m',
          status: 'planned',
        },
        {
          id: 's3',
          scheduled_on: '2026-12-03',
          start_time: '07:00',
          label: 'Annulée',
          status: 'cancelled',
        },
      ],
    });
    const morning = r.filter((x) => x.date === '2026-12-02' && x.kind === 'morning');
    expect(morning).toEqual([
      expect.objectContaining({
        title: 'Au programme : Fractionné 6 × 800 m (+1)',
        body: 'Séance prévue à 18 h 30. Commence par ton check-in : 30 secondes pour l’adapter à ta forme.',
        url: '/recuperation/checkin',
      }),
    ]);
    expect(r.find((x) => x.id === 'morning:2026-12-03')?.title).toBe('Ton check-in du matin');
    expect(r.find((x) => x.id === 'session_feedback:2026-12-02')).toMatchObject({
      title: 'Séance faite ?',
      url: '/sport/prevue/s1',
    });
  });

  it('séance déjà enregistrée sans ressenti : rappel du RPE sur l’activité', () => {
    const r = plan({
      planned: [
        {
          id: 's1',
          scheduled_on: '2026-12-02',
          start_time: '07:00',
          label: 'Footing',
          status: 'planned',
        },
      ],
      activities: [
        {
          id: 'a1',
          local_date: '2026-12-02',
          label: 'Footing',
          rpe: null,
          planned_session_id: 's1',
        },
      ],
    });
    expect(r.find((x) => x.id === 'session_feedback:2026-12-02')).toMatchObject({
      title: 'Comment s’est passée ta séance ?',
      url: '/sport/activite/a1',
    });
    const rated = plan({
      planned: [
        {
          id: 's1',
          scheduled_on: '2026-12-02',
          start_time: null,
          label: 'Footing',
          status: 'planned',
        },
      ],
      activities: [
        { id: 'a1', local_date: '2026-12-02', label: 'Footing', rpe: 4, planned_session_id: 's1' },
      ],
    });
    expect(rated.map((x) => x.id)).not.toContain('session_feedback:2026-12-02');
  });

  it('sans consentement santé : pas de check-in, la séance reste annoncée', () => {
    const r = plan({
      healthConsent: false,
      planned: [
        {
          id: 's1',
          scheduled_on: '2026-12-02',
          start_time: null,
          label: 'Tennis',
          status: 'planned',
        },
      ],
    });
    expect(r.filter((x) => x.kind === 'morning').map((x) => x.date)).toEqual(['2026-12-02']);
    expect(r[0]).toMatchObject({ body: 'Séance prévue. Bonne séance !', url: '/sport' });
  });

  it('point de coordination ouvert : rappel le matin du jour concerné', () => {
    const r = plan({
      alerts: [
        {
          local_date: '2026-12-04',
          severity: 'warning',
          title: 'Séance intense un jour bas en glucides',
          status: 'open',
        },
        { local_date: '2026-12-05', severity: 'info', title: 'Info', status: 'open' },
        { local_date: '2026-12-06', severity: 'warning', title: 'Refusée', status: 'dismissed' },
      ],
    });
    expect(r.filter((x) => x.kind === 'coordination')).toEqual([
      expect.objectContaining({
        date: '2026-12-04',
        body: 'Séance intense un jour bas en glucides',
        url: '/',
      }),
    ]);
  });

  it('tout désactivé : aucun rappel', () => {
    expect(
      plan({
        settings: {
          ...settings,
          notify_checkin: false,
          notify_training: false,
          notify_nutrition: false,
          notify_weekly_review: false,
        },
        planned: [
          {
            id: 's1',
            scheduled_on: '2026-12-02',
            start_time: null,
            label: 'Tennis',
            status: 'planned',
          },
        ],
        alerts: [{ local_date: '2026-12-02', severity: 'warning', title: 'x', status: 'open' }],
      }),
    ).toEqual([]);
  });
});

describe('zonedTimeToEpoch', () => {
  it('heure locale de Paris en hiver et en été', () => {
    expect(new Date(zonedTimeToEpoch('2026-12-02', '08:00', 'Europe/Paris')).toISOString()).toBe(
      '2026-12-02T07:00:00.000Z',
    );
    expect(new Date(zonedTimeToEpoch('2026-07-01', '20:30:00', 'Europe/Paris')).toISOString()).toBe(
      '2026-07-01T18:30:00.000Z',
    );
  });
  it('autres fuseaux', () => {
    expect(
      new Date(zonedTimeToEpoch('2026-12-02', '08:00', 'America/New_York')).toISOString(),
    ).toBe('2026-12-02T13:00:00.000Z');
    expect(new Date(zonedTimeToEpoch('2026-12-02', '08:00', 'UTC')).toISOString()).toBe(
      '2026-12-02T08:00:00.000Z',
    );
  });
  it('heure inexistante au passage à l’heure d’été : décalée d’une heure', () => {
    expect(new Date(zonedTimeToEpoch('2026-03-29', '02:30', 'Europe/Paris')).toISOString()).toBe(
      '2026-03-29T01:30:00.000Z',
    );
  });
});
