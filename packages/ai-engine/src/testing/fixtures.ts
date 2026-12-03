import type {
  ActivityRow,
  BodyGoalRow,
  BodyMeasurementRow,
  CheckinRow,
  ConstraintRow,
  DayTypeRow,
  FoodEntryRow,
  FoodItemRow,
  HydrationRow,
  PlanDay,
  PlannedSessionRow,
  RecoveryMetricRow,
  ProfileBundle,
  RecipeDetail,
  TemplateDetail,
} from '@tandem/api-client';
import type { CoachData, MemoryRow } from '../nutrition-coach/data';

/**
 * Données fixes d'un utilisateur type (sportif amateur, course + musculation), pour les tests
 * et le jeu d'évaluation. Aucune donnée réelle.
 */
export const FIX = {
  today: '2026-12-01',
  ids: {
    poulet: '10000000-0000-4000-8000-000000000001',
    riz: '10000000-0000-4000-8000-000000000002',
    saumon: '10000000-0000-4000-8000-000000000003',
    skyr: '10000000-0000-4000-8000-000000000004',
    flocons: '10000000-0000-4000-8000-000000000005',
    banane: '10000000-0000-4000-8000-000000000006',
    lentilles: '10000000-0000-4000-8000-000000000007',
    amandes: '10000000-0000-4000-8000-000000000008',
    pates: '10000000-0000-4000-8000-000000000009',
    oeuf: '10000000-0000-4000-8000-00000000000a',
    pain: '10000000-0000-4000-8000-00000000000b',
    brocoli: '10000000-0000-4000-8000-00000000000c',
    recette: '20000000-0000-4000-8000-000000000001',
    muscu: '30000000-0000-4000-8000-000000000001',
    repos: '30000000-0000-4000-8000-000000000002',
    course: '30000000-0000-4000-8000-000000000003',
    memoire: '40000000-0000-4000-8000-000000000001',
  },
} as const;

const T = '2026-11-01T00:00:00Z';
const food = (
  id: string,
  name: string,
  v: [number, number, number, number, number | null],
  extra: Partial<FoodItemRow> = {},
): FoodItemRow =>
  ({
    id,
    owner_user_id: null,
    source_code: 'ciqual',
    source_version: '2020',
    external_id: null,
    barcode: null,
    name,
    brand: null,
    category: null,
    basis: 'g',
    density_g_per_ml: null,
    data_quality: 'estimated',
    confidence: null,
    imported_at: null,
    search_text: name.toLowerCase(),
    created_at: T,
    updated_at: T,
    energy_kcal: v[0],
    protein_g: v[1],
    carbs_g: v[2],
    fat_g: v[3],
    fiber_g: v[4],
    sugars_g: null,
    sat_fat_g: null,
    salt_g: null,
    alcohol_g: null,
    micros: {},
    ...extra,
  }) as unknown as FoodItemRow;

const I = FIX.ids;
export const FOODS: FoodItemRow[] = [
  food(I.poulet, 'Poulet, filet, sans peau, cuit', [121, 26.2, 0, 1.6, 0]),
  food(I.riz, 'Riz basmati, cuit', [146, 3.2, 31.6, 0.4, 0.8]),
  food(I.saumon, 'Saumon, cuit au four', [206, 25.5, 0, 11.6, 0]),
  food(I.skyr, 'Skyr nature', [62, 10.8, 3.8, 0.2, 0], { source_code: 'off', brand: 'Marque X' }),
  food(I.flocons, 'Flocons d’avoine', [366, 12.1, 58.7, 6.8, 9.6]),
  food(I.banane, 'Banane, pulpe, crue', [90, 1.1, 19.7, 0.3, 2.7]),
  food(I.lentilles, 'Lentilles vertes, cuites', [118, 9.2, 16.4, 0.6, 8.5]),
  food(I.amandes, 'Amande, grillée', [622, 22.8, 7.8, 53.4, 12.5]),
  food(I.pates, 'Pâtes alimentaires, cuites', [157, 5.5, 30.3, 0.9, null]),
  food(I.oeuf, 'Œuf, dur', [134, 12.5, 0.3, 9.2, 0]),
  food(I.pain, 'Pain complet', [235, 9.1, 41.1, 2.2, 7.3]),
  food(I.brocoli, 'Brocoli, cuit', [29, 2.6, 2.3, 0.4, 2.6]),
];

const dayType = (
  id: string,
  name: string,
  category: DayTypeRow['category'],
  t: [number, number, number, number, number],
  isDefault = false,
  carb: DayTypeRow['carb_level'] = 'moderate',
): DayTypeRow => ({
  id,
  user_id: 'u',
  name,
  category,
  carb_level: carb,
  energy_kcal: t[0],
  protein_g: t[1],
  carbs_g: t[2],
  fat_g: t[3],
  fiber_g: t[4],
  water_ml: 2000,
  meal_split: {},
  origin: 'manual',
  algorithm_version: null,
  rationale: null,
  is_default: isDefault,
  position: 1,
  created_at: T,
  updated_at: '2026-11-25T08:00:00Z',
});

export const DAY_TYPES: DayTypeRow[] = [
  dayType(I.muscu, 'Musculation', 'strength', [2500, 150, 300, 77, 30]),
  dayType(I.repos, 'Repos', 'rest', [2200, 140, 230, 79, 30], true, 'low'),
  dayType(I.course, 'Course longue', 'running', [2800, 140, 380, 80, 30], false, 'high'),
];

let entryN = 0;
const entry = (
  date: string,
  slot: FoodEntryRow['meal_slot'],
  f: FoodItemRow,
  grams: number,
): FoodEntryRow => {
  const k = grams / 100;
  const v = (x: number | null) => (x === null ? null : Math.round(x * k * 100) / 100);
  entryN += 1;
  return {
    id: `50000000-0000-4000-8000-${String(entryN).padStart(12, '0')}`,
    user_id: 'u',
    local_date: date,
    meal_slot: slot,
    meal_label: null,
    consumed_time: null,
    food_item_id: f.id,
    recipe_id: null,
    plan_item_id: null,
    quantity: grams,
    unit: 'g',
    portion_label: null,
    grams,
    name: f.name,
    brand: f.brand,
    source_code: f.source_code,
    algorithm_version: 'nutrition.portion@1.0.0',
    source_type: 'manual',
    validation_status: 'validated',
    created_at: T,
    updated_at: T,
    energy_kcal: v(f.energy_kcal),
    protein_g: v(f.protein_g),
    carbs_g: v(f.carbs_g),
    sugars_g: null,
    fat_g: v(f.fat_g),
    sat_fat_g: null,
    fiber_g: v(f.fiber_g),
    salt_g: null,
    alcohol_g: null,
    micros: {},
  } as unknown as FoodEntryRow;
};
const F = (id: string) => FOODS.find((f) => f.id === id) as FoodItemRow;

/** Une semaine de journal (25/11 → 01/12, le 28 non saisi) ; aujourd'hui : petit-déjeuner seul. */
export function weekEntries(): FoodEntryRow[] {
  entryN = 0;
  const out: FoodEntryRow[] = [];
  for (const date of ['2026-11-25', '2026-11-26', '2026-11-27', '2026-11-29', '2026-11-30']) {
    out.push(
      entry(date, 'breakfast', F(I.flocons), 70),
      entry(date, 'breakfast', F(I.skyr), 150),
      entry(date, 'breakfast', F(I.banane), 120),
      entry(date, 'lunch', F(I.poulet), 150),
      entry(date, 'lunch', F(I.riz), 250),
      entry(date, 'lunch', F(I.brocoli), 200),
      entry(date, 'snack', F(I.amandes), 30),
      entry(date, 'dinner', F(I.lentilles), 250),
      entry(date, 'dinner', F(I.pain), 80),
      entry(date, 'dinner', F(I.oeuf), 100),
    );
  }
  out.push(
    entry('2026-12-01', 'breakfast', F(I.flocons), 70),
    entry('2026-12-01', 'breakfast', F(I.skyr), 150),
  );
  return out;
}

const activity = (
  date: string,
  sport: ActivityRow['sport'],
  min: number,
  rpe: number,
): ActivityRow =>
  ({
    id: `60000000-0000-4000-8000-${date.replace(/-/g, '')}0000`,
    user_id: 'u',
    sport,
    title: null,
    started_at: `${date}T17:30:00Z`,
    timezone: 'Europe/Paris',
    local_date: date,
    duration_s: min * 60,
    distance_m: sport === 'running' ? min * 170 : null,
    elevation_gain_m: null,
    avg_cadence_spm: null,
    rpe,
    fatigue_after: null,
    energy_kcal: null,
    energy_quality: null,
    running_type: null,
    strength_format: null,
    tennis_type: null,
    notes: null,
    planned_session_id: null,
    source_type: 'manual',
    data_quality: 'declared',
    external_id: null,
    imported_at: null,
    created_at: T,
    updated_at: T,
  }) as ActivityRow;

const planned = (
  date: string,
  sport: PlannedSessionRow['sport'],
  min: number,
  rpe: number,
  title: string,
): PlannedSessionRow =>
  ({
    id: `70000000-0000-4000-8000-${date.replace(/-/g, '')}0000`,
    user_id: 'u',
    sport,
    title,
    scheduled_on: date,
    start_time: '18:00',
    planned_duration_min: min,
    planned_distance_m: null,
    target_rpe: rpe,
    running_type: null,
    strength_format: null,
    tennis_type: null,
    structure: {},
    notes: null,
    status: 'planned',
    replaced_by_id: null,
    series_id: null,
    created_at: T,
    updated_at: T,
  }) as PlannedSessionRow;

export interface FixtureOptions {
  allergies?: { allergen: string | null; label: string }[];
  diet?: string | null;
  excluded?: string[];
  entries?: FoodEntryRow[];
  healthConsent?: boolean;
  dayTypes?: DayTypeRow[];
  memory?: MemoryRow[];
  plan?: PlanDay[];
  templates?: TemplateDetail[];
  /** Pesées (kg), une tous les deux jours, la dernière aujourd'hui. */
  weights?: number[];
  bodyGoal?: { weightKg: number | null; date: string | null } | null;
  /** Check-in du jour : fatigue de 1 à 5, sommeil en minutes. */
  checkinToday?: { fatigue: number; sleepMin: number } | null;
}

function addDaysFix(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export interface FixtureData extends CoachData {
  calls: string[];
}

export function createFixtureData(opts: FixtureOptions = {}): FixtureData {
  const calls: string[] = [];
  const log = <T>(name: string, v: T) => {
    calls.push(name);
    return Promise.resolve(v);
  };
  const entries = opts.entries ?? weekEntries();
  const dayTypes = opts.dayTypes ?? DAY_TYPES;
  const constraints: ConstraintRow[] = (opts.allergies ?? []).map(
    (a, i) =>
      ({
        id: `80000000-0000-4000-8000-00000000000${i}`,
        user_id: 'u',
        category: 'allergy',
        is_health: true,
        label: a.label,
        details: null,
        allergen: a.allergen,
        body_area: null,
        severity: null,
        starts_on: null,
        ends_on: null,
        is_active: true,
        created_at: T,
        updated_at: T,
      }) as ConstraintRow,
  );
  const bundle = {
    profile: {
      user_id: 'u',
      display_name: 'Alex',
      birth_date: '1990-05-01',
      height_m: 1.78,
      biological_sex: 'male',
      timezone: 'Europe/Paris',
      onboarding_completed_at: T,
      sport_level: 'intermediate',
      created_at: T,
      updated_at: T,
    },
    preferences: {},
    goals: [
      {
        id: 'g1',
        user_id: 'u',
        goal_type: 'performance',
        priority: 1,
        created_at: T,
        updated_at: T,
      },
    ],
    sports: [
      {
        id: 's1',
        user_id: 'u',
        sport: 'running',
        level: 'intermediate',
        sessions_per_week: 3,
        usual_duration_min: 50,
        created_at: T,
        updated_at: T,
      },
      {
        id: 's2',
        user_id: 'u',
        sport: 'strength_training',
        level: 'intermediate',
        sessions_per_week: 2,
        usual_duration_min: 60,
        created_at: T,
        updated_at: T,
      },
    ],
    training: {},
    nutrition: {
      user_id: 'u',
      diet: opts.diet ?? 'omnivore',
      meals_per_day: 4,
      meal_times: [],
      cooking_time_min: 20,
      budget: 'moderate',
      habits: [],
      liked_foods: ['riz', 'skyr'],
      excluded_foods: opts.excluded ?? [],
      nutrition_focus: [],
      created_at: T,
      updated_at: T,
    },
    healthConsent: opts.healthConsent ?? true,
  } as unknown as ProfileBundle;
  const recipes: RecipeDetail[] = [
    {
      recipe: {
        id: I.recette,
        user_id: 'u',
        name: 'Bowl lentilles et œuf',
        servings: 2,
        cooked_weight_g: null,
        notes: null,
        is_favorite: true,
        created_at: T,
        updated_at: T,
      },
      ingredients: [
        {
          id: 'ri1',
          user_id: 'u',
          recipe_id: I.recette,
          food_item_id: I.lentilles,
          grams: 300,
          position: 1,
          created_at: T,
        },
        {
          id: 'ri2',
          user_id: 'u',
          recipe_id: I.recette,
          food_item_id: I.oeuf,
          grams: 120,
          position: 2,
          created_at: T,
        },
        {
          id: 'ri3',
          user_id: 'u',
          recipe_id: I.recette,
          food_item_id: I.brocoli,
          grams: 200,
          position: 3,
          created_at: T,
        },
      ],
    } as unknown as RecipeDetail,
  ];
  const activities = [
    activity('2026-11-25', 'running', 45, 5),
    activity('2026-11-27', 'strength_training', 60, 7),
    activity('2026-11-29', 'running', 95, 6),
    activity('2026-11-30', 'strength_training', 55, 6),
  ];
  const plannedSessions = [
    planned('2026-12-01', 'strength_training', 60, 7, 'Haut du corps'),
    planned('2026-12-03', 'running', 50, 8, 'Fractionné 6 × 800 m'),
    planned('2026-12-06', 'running', 100, 5, 'Sortie longue'),
  ];
  const within = (d: string, from: string, to: string) => d >= from && d <= to;
  const weights = opts.weights ?? [];
  const measurements: BodyMeasurementRow[] = weights.map(
    (w, i) =>
      ({
        id: `90000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
        user_id: 'u',
        measured_at: `${addDaysFix(FIX.today, -2 * (weights.length - 1 - i))}T06:30:00Z`,
        weight_kg: w,
        body_fat_pct: null,
        body_fat_method: null,
        muscle_mass_kg: null,
        waist_cm: null,
        hip_cm: null,
        chest_cm: null,
        arm_cm: null,
        thigh_cm: null,
        source_type: 'manual',
        data_quality: 'measured',
        external_id: null,
        origin: null,
        imported_at: null,
        created_at: T,
      }) as BodyMeasurementRow,
  );
  const goal: BodyGoalRow | null = opts.bodyGoal
    ? {
        user_id: 'u',
        target_weight_kg: opts.bodyGoal.weightKg,
        target_body_fat_pct: null,
        target_waist_cm: null,
        target_date: opts.bodyGoal.date,
        created_at: T,
        updated_at: T,
      }
    : null;
  const checkins: CheckinRow[] = opts.checkinToday
    ? [
        {
          id: '91000000-0000-4000-8000-000000000001',
          user_id: 'u',
          local_date: FIX.today,
          sleep_duration_min: opts.checkinToday.sleepMin,
          sleep_quality: 2,
          fatigue: opts.checkinToday.fatigue,
          stress: 3,
          soreness: 3,
          note: null,
          source_type: 'manual',
          data_quality: 'declared',
          created_at: T,
          updated_at: T,
        } as CheckinRow,
      ]
    : [];
  return {
    calls,
    profile: () => log('profile', bundle),
    constraints: () => log('constraints', bundle.healthConsent ? constraints : []),
    memory: () =>
      log(
        'memory',
        opts.memory ?? [
          {
            id: I.memoire,
            user_id: 'u',
            category: 'preferences',
            content: 'Préfère les déjeuners rapides (moins de 15 min).',
            source: 'coach',
            proposal_id: null,
            created_at: T,
            updated_at: T,
          },
        ],
      ),
    dayTypes: () => log('dayTypes', dayTypes),
    recipes: () => log('recipes', recipes),
    templates: () => log('templates', opts.templates ?? ([] as TemplateDetail[])),
    foods: (ids) =>
      log(
        'foods',
        FOODS.filter((f) => ids.includes(f.id)),
      ),
    searchFoods: (q, limit) => {
      const words = q.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/\s+/);
      const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
      return log(
        'searchFoods',
        FOODS.filter((f) => words.every((w) => norm(f.name).includes(w))).slice(0, limit),
      );
    },
    entries: (from, to) =>
      log(
        'entries',
        entries.filter((e) => within(e.local_date, from, to)),
      ),
    hydration: (from, to) =>
      log(
        'hydration',
        ([] as HydrationRow[]).filter((h) => within(h.local_date, from, to)),
      ),
    plan: (from, to) =>
      log('plan', opts.plan ?? ([] as PlanDay[])).then((p) =>
        p.filter((d) => within(d.day.local_date, from, to)),
      ),
    activities: (from, to) =>
      log(
        'activities',
        activities.filter((a) => within(a.local_date, from, to)),
      ),
    planned: (from, to) =>
      log(
        'planned',
        plannedSessions.filter((p) => within(p.scheduled_on, from, to)),
      ),
    bodyMeasurements: (fromIso) =>
      log(
        'bodyMeasurements',
        bundle.healthConsent ? measurements.filter((m) => m.measured_at >= fromIso) : [],
      ),
    bodyGoal: () => log('bodyGoal', bundle.healthConsent ? goal : null),
    checkins: (from, to) =>
      log(
        'checkins',
        checkins.filter((c) => within(c.local_date, from, to)),
      ),
    metrics: () => log('metrics', [] as RecoveryMetricRow[]),
  };
}
