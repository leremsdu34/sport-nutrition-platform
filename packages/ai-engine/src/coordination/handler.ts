import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  createNutritionService,
  type DayTypeRow,
  type PlanDayRow,
  type TandemClient,
} from '@tandem/api-client';
import {
  CROSS_CHECK_RULES,
  crossCheck,
  trainingStatus,
  type CoordinationAlertDraft,
  type CoordinationDay,
} from '@tandem/coach-coordination';
import {
  addDays,
  COORDINATION_TRIGGER_EVENTS,
  type Database,
  type LoadSensitivity,
} from '@tandem/domain';
import { mergeMetricsByDay } from '@tandem/recovery-engine';
import { allowOriginHeader, parseAllowedOrigins } from '../nutrition-coach/origins';
import { createSupabaseSportData, type SportCoachData } from '../sport-coach/data';

/**
 * Moteur de coordination côté serveur (Edge Function « coordination », Phase 0 § 12.2).
 *
 * À chaque appel de l'app (ouverture de l'Accueil, retour sur l'app, changement de programme ou
 * de plan) : les événements du journal (domain_events) de l'utilisateur sont lus et marqués
 * traités, les moteurs recalculent le contexte partagé (7 jours), le contrôle croisé produit ses
 * alertes, et le journal coordination_alerts est mis à jour (nouvelles alertes, contradictions
 * disparues « résolues », dates passées « expirées »). Aucun modèle d'IA n'est appelé.
 * Lectures avec le jeton de l'utilisateur (RLS) ; écritures du journal avec la clé serveur.
 */
export interface CoordinationEnv {
  supabaseUrl: string;
  anonKey: string;
  serviceRoleKey: string;
  allowedOrigins: readonly string[];
  disabled: boolean;
}

export function coordinationEnvFrom(get: (k: string) => string | undefined): CoordinationEnv {
  return {
    supabaseUrl: get('SUPABASE_URL') ?? '',
    anonKey: get('SUPABASE_ANON_KEY') ?? '',
    serviceRoleKey: get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    allowedOrigins: parseAllowedOrigins(get('ALLOWED_ORIGINS')),
    disabled: get('COORDINATION_DISABLED') === 'true',
  };
}

export type AlertRow = Database['public']['Tables']['coordination_alerts']['Row'];

export interface CoordinationData {
  sport: SportCoachData;
  planDays(from: string, to: string): Promise<PlanDayRow[]>;
  dayTypes(): Promise<DayTypeRow[]>;
}

/** Écritures du journal (clé serveur), remplaçables en test. */
export interface CoordinationStore {
  /** Marque traités les événements en attente de l'utilisateur et renvoie leurs types. */
  claimEvents(userId: string): Promise<string[]>;
  listAlerts(userId: string, from: string, to: string): Promise<AlertRow[]>;
  expireBefore(userId: string, date: string): Promise<void>;
  insertAlerts(userId: string, drafts: readonly CoordinationAlertDraft[]): Promise<void>;
  resolveAlerts(userId: string, ids: readonly string[]): Promise<void>;
  /** Événement recovery.flag_raised (une fois par jour au plus). */
  raiseRecoveryFlag(userId: string, today: string, signals: readonly string[]): Promise<boolean>;
}

/** Fenêtre de lecture de l'état du jour : 90 jours (lignes de base, charge chronique). */
const STATUS_WINDOW_DAYS = 90;

export interface CoordinationRun {
  today: string;
  events: string[];
  alerts: AlertRow[];
  created: number;
  resolved: number;
}

const keyOf = (a: { local_date: string; rule: string; inputs_hash: string }) =>
  `${a.local_date}|${a.rule}|${a.inputs_hash}`;

export async function runCoordination(args: {
  userId: string;
  today: string;
  data: CoordinationData;
  store: CoordinationStore;
}): Promise<CoordinationRun> {
  const { userId, today, data, store } = args;
  const last = addDays(today, CROSS_CHECK_RULES.windowDays - 1);
  const events = await store.claimEvents(userId);

  const from = addDays(today, -STATUS_WINDOW_DAYS);
  const [profile, planned, plan, types, acts, checkins, metrics] = await Promise.all([
    data.sport.profile(),
    data.sport.planned(today, last),
    data.planDays(today, last),
    data.dayTypes(),
    data.sport.activities(from, today),
    data.sport.checkins(from, today),
    data.sport.metrics(from, today),
  ]);
  const status = trainingStatus({
    today,
    activities: acts,
    checkins,
    metrics: mergeMetricsByDay(metrics),
    sensitivity: (profile.training.load_sensitivity ?? 'standard') as LoadSensitivity,
  });

  const days: CoordinationDay[] = [];
  for (let d = today; d <= last; d = addDays(d, 1)) {
    const p = plan.find((x) => x.local_date === d);
    days.push({
      date: d,
      sessions: planned
        .filter((s) => s.scheduled_on === d && s.status === 'planned')
        .map((s) => ({
          id: s.id,
          sport: s.sport,
          title: s.title,
          durationMin: s.planned_duration_min,
          targetRpe: s.target_rpe,
        })),
      plan: p ? { id: p.id, updatedAt: p.updated_at, dayTypeId: p.day_type_id } : null,
    });
  }
  const signals = status.readiness.signals.map((s) => s.message);
  const drafts = crossCheck({
    today,
    days,
    dayTypes: types.map((t) => ({
      id: t.id,
      name: t.name,
      category: t.category,
      carb_level: t.carb_level,
      is_default: t.is_default,
    })),
    readiness: { level: status.readiness.level, signals },
  }).value;

  // ---------- Journal ----------
  await store.expireBefore(userId, today);
  const existing = await store.listAlerts(userId, today, last);
  const known = new Set(existing.map(keyOf));
  const fresh = drafts.filter(
    (a) => !known.has(keyOf({ local_date: a.date, rule: a.rule, inputs_hash: a.inputsHash })),
  );
  if (fresh.length) await store.insertAlerts(userId, fresh);
  const current = new Set(
    drafts.map((a) => keyOf({ local_date: a.date, rule: a.rule, inputs_hash: a.inputsHash })),
  );
  const stale = existing.filter((a) => a.status === 'open' && !current.has(keyOf(a)));
  if (stale.length)
    await store.resolveAlerts(
      userId,
      stale.map((a) => a.id),
    );
  if (status.readiness.level === 'ease') {
    await store.raiseRecoveryFlag(userId, today, signals);
  }

  const after =
    fresh.length || stale.length ? await store.listAlerts(userId, today, last) : existing;
  return {
    today,
    events,
    alerts: after.filter((a) => a.status === 'open'),
    created: fresh.length,
    resolved: stale.length,
  };
}

export function createSupabaseCoordinationStore(service: SupabaseClient): CoordinationStore {
  const check = <T>({ data, error }: { data: T; error: unknown }): T => {
    if (error) throw error;
    return data;
  };
  return {
    async claimEvents(userId) {
      const rows = check(
        await service
          .from('domain_events')
          .select('id, event_type')
          .eq('user_id', userId)
          .is('processed_at', null)
          .order('id')
          .limit(500),
      ) as { id: number; event_type: string }[];
      if (!rows.length) return [];
      check(
        await service
          .from('domain_events')
          .update({ processed_at: new Date().toISOString() })
          .in(
            'id',
            rows.map((r) => r.id),
          ),
      );
      const relevant = new Set<string>(COORDINATION_TRIGGER_EVENTS);
      return [...new Set(rows.map((r) => r.event_type))].filter((t) => relevant.has(t)).sort();
    },
    async listAlerts(userId, from, to) {
      return check(
        await service
          .from('coordination_alerts')
          .select('*')
          .eq('user_id', userId)
          .gte('local_date', from)
          .lte('local_date', to)
          .order('local_date')
          .order('created_at'),
      ) as AlertRow[];
    },
    async expireBefore(userId, date) {
      check(
        await service
          .from('coordination_alerts')
          .update({ status: 'expired', decided_at: new Date().toISOString() })
          .eq('user_id', userId)
          .eq('status', 'open')
          .lt('local_date', date),
      );
    },
    async insertAlerts(userId, drafts) {
      check(
        await service.from('coordination_alerts').upsert(
          drafts.map((a) => ({
            user_id: userId,
            local_date: a.date,
            rule: a.rule,
            severity: a.severity,
            owner: a.owner,
            title: a.title.slice(0, 160),
            reasons: a.reasons,
            suggestion: a.suggestion,
            data_used: a.dataUsed,
            algorithms: a.algorithms,
            inputs_hash: a.inputsHash,
          })),
          { onConflict: 'user_id,local_date,rule,inputs_hash', ignoreDuplicates: true },
        ),
      );
    },
    async resolveAlerts(userId, ids) {
      check(
        await service
          .from('coordination_alerts')
          .update({ status: 'resolved', decided_at: new Date().toISOString() })
          .eq('user_id', userId)
          .eq('status', 'open')
          .in('id', ids),
      );
    },
    async raiseRecoveryFlag(userId, today, signals) {
      const { count } = await service
        .from('domain_events')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .eq('event_type', 'recovery.flag_raised')
        .eq('aggregate_id', today);
      if ((count ?? 0) > 0) return false;
      check(
        await service.from('domain_events').insert({
          user_id: userId,
          event_type: 'recovery.flag_raised',
          aggregate_type: 'readiness',
          aggregate_id: today,
          // Pas de donnée de santé brute dans le journal d'événements : le niveau seulement.
          payload: { level: 'ease', signals: signals.length },
          processed_at: new Date().toISOString(),
        }),
      );
      return true;
    },
  };
}

function localDate(now: Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

export interface CoordinationDeps {
  env: CoordinationEnv;
  createUserClient?: (authorization: string) => TandemClient;
  createServiceClient?: () => SupabaseClient;
  createData?: (client: TandemClient, userId: string) => CoordinationData;
  createStore?: (service: SupabaseClient) => CoordinationStore;
  now?: () => Date;
}

export function createCoordinationData(client: TandemClient, userId: string): CoordinationData {
  const nutrition = createNutritionService(client);
  return {
    sport: createSupabaseSportData(client, userId),
    planDays: async (from, to) => (await nutrition.listPlan(from, to)).map((p) => p.day),
    dayTypes: () => nutrition.listDayTypes(),
  };
}

/** POST /functions/v1/coordination : contrôle croisé du jour, renvoie les alertes ouvertes. */
export function createCoordinationHandler(deps: CoordinationDeps) {
  const { env } = deps;
  const now = deps.now ?? (() => new Date());
  const userClient =
    deps.createUserClient ??
    ((authorization: string) =>
      createClient<Database>(env.supabaseUrl, env.anonKey, {
        global: { headers: { Authorization: authorization } },
        auth: { persistSession: false },
      }) as unknown as TandemClient);
  const serviceClient =
    deps.createServiceClient ??
    (() => createClient(env.supabaseUrl, env.serviceRoleKey, { auth: { persistSession: false } }));
  const cors = (req: Request): Record<string, string> => ({
    'Access-Control-Allow-Origin': allowOriginHeader(
      req.headers.get('origin') ?? '',
      env.allowedOrigins,
    ),
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  });
  const json = (req: Request, status: number, body: unknown) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...cors(req), 'Content-Type': 'application/json' },
    });
  const fail = (req: Request, status: number, code: string, message: string) =>
    json(req, status, { error: { code, message } });

  return async function handle(req: Request): Promise<Response> {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
    if (req.method !== 'POST')
      return fail(req, 405, 'VALIDATION_ERROR', 'Méthode non prise en charge.');
    const authorization = req.headers.get('Authorization');
    if (!authorization) return fail(req, 401, 'UNAUTHENTICATED', 'Authentification requise.');
    const client = userClient(authorization);
    const { data: auth, error: authError } = await client.auth.getUser();
    if (authError || !auth.user) return fail(req, 401, 'UNAUTHENTICATED', 'Session invalide.');
    if (env.disabled)
      return json(req, 200, { today: null, events: [], alerts: [], disabled: true });
    const userId = auth.user.id;
    try {
      const { data: profile } = await client
        .from('user_profiles')
        .select('timezone')
        .eq('user_id', userId)
        .maybeSingle();
      const today = localDate(
        now(),
        (profile as { timezone?: string } | null)?.timezone ?? 'Europe/Paris',
      );
      const run = await runCoordination({
        userId,
        today,
        data: (deps.createData ?? createCoordinationData)(client, userId),
        store: (deps.createStore ?? createSupabaseCoordinationStore)(serviceClient()),
      });
      return json(req, 200, run);
    } catch (e) {
      // Code Postgres/PostgREST ou message court, sans donnée personnelle.
      const err = e as { code?: string; message?: string };
      console.error('coordination failed', err?.code ?? '', err?.message ?? String(e));
      return fail(req, 500, 'INTERNAL_ERROR', 'Le contrôle de coordination a échoué.');
    }
  };
}
