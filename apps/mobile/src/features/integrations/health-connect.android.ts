import {
  HC_OWN_PREFIX,
  HC_READ_RECORD_TYPES,
  HC_SESSION_RECORD_TYPES,
  HC_WRITE_RECORD_TYPES,
  sessionWindows,
  type HcDailySteps,
  type HcOwnRecord,
  type HcRecords,
  type HcRecordType,
  type HcWriteRecordType,
} from '@tandem/integrations';
import {
  aggregateGroupByPeriod,
  deleteRecordsByUuids,
  getGrantedPermissions,
  insertRecords,
  getSdkStatus,
  initialize,
  openHealthConnectSettings,
  readRecords,
  requestPermission,
  revokeAllPermissions,
  SdkAvailabilityStatus,
  type HealthConnectRecord,
  type RecordType,
} from 'react-native-health-connect';

import type { HealthConnectAdapter, HealthConnectStatus } from './health-connect-types';

type Perm = { accessType: string; recordType: string };
const KNOWN = new Set<string>(HC_READ_RECORD_TYPES);
const KNOWN_WRITE = new Set<string>(HC_WRITE_RECORD_TYPES);
const toTypes = (perms: Perm[]): HcRecordType[] =>
  perms
    .filter((p) => p.accessType === 'read' && KNOWN.has(p.recordType))
    .map((p) => p.recordType as HcRecordType);
const toWriteTypes = (perms: Perm[]): HcWriteRecordType[] =>
  perms
    .filter((p) => p.accessType === 'write' && KNOWN_WRITE.has(p.recordType))
    .map((p) => p.recordType as HcWriteRecordType);
/** Lectures des mesures des appareils, écritures des saisies Tandem. */
const ALL_PERMISSIONS = [
  ...HC_READ_RECORD_TYPES.map((recordType) => ({ accessType: 'read' as const, recordType })),
  ...HC_WRITE_RECORD_TYPES.map((recordType) => ({ accessType: 'write' as const, recordType })),
];

/** Pas par jour local (agrégat : Health Connect retire les doublons entre appareils). */
async function readDailySteps(fromIso: string, toIso: string): Promise<HcDailySteps[]> {
  const groups = await aggregateGroupByPeriod({
    recordType: 'Steps',
    timeRangeFilter: { operator: 'between', startTime: fromIso, endTime: toIso },
    timeRangeSlicer: { period: 'DAYS', length: 1 },
  });
  return groups.map((g) => ({
    date: g.startTime,
    count: (g.result as { COUNT_TOTAL?: number }).COUNT_TOTAL ?? 0,
  }));
}

let ready: Promise<boolean> | null = null;
/** Initialise le client Health Connect ; réessaie au prochain appel si l'initialisation échoue. */
async function ensureInit(): Promise<void> {
  ready ??= initialize();
  let ok = false;
  try {
    ok = await ready;
  } finally {
    if (!ok) ready = null;
  }
  if (!ok) throw new Error('Health Connect n’a pas pu être initialisé.');
}

/** Lit toutes les pages d'un type d'enregistrement entre deux instants. */
async function readAll(type: HcRecordType, fromIso: string, toIso: string): Promise<unknown[]> {
  const out: unknown[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < 50; page++) {
    const res = await readRecords(type as RecordType, {
      timeRangeFilter: { operator: 'between', startTime: fromIso, endTime: toIso },
      pageSize: 1000,
      ...(pageToken ? { pageToken } : {}),
    });
    out.push(...res.records);
    if (!res.pageToken) break;
    pageToken = res.pageToken;
  }
  return out;
}

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 200);

export const healthConnect: HealthConnectAdapter = {
  async status(): Promise<HealthConnectStatus> {
    const s = await getSdkStatus();
    if (s === SdkAvailabilityStatus.SDK_AVAILABLE) return 'available';
    if (s === SdkAvailabilityStatus.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED)
      return 'update_required';
    return 'not_installed';
  },

  async requestPermissions() {
    await ensureInit();
    const granted = await requestPermission(ALL_PERMISSIONS);
    return toTypes(granted as Perm[]);
  },

  async grantedPermissions() {
    await ensureInit();
    const granted = await getGrantedPermissions();
    return toTypes(granted as Perm[]);
  },

  async grantedWritePermissions() {
    await ensureInit();
    const granted = await getGrantedPermissions();
    return toWriteTypes(granted as Perm[]);
  },

  async readOwn(types, fromIso, toIso) {
    await ensureInit();
    const out: HcOwnRecord[] = [];
    for (const t of types) {
      // Une application relit toujours ce qu'elle a écrit, même sans autorisation de lecture.
      const records = (await readAll(t as HcRecordType, fromIso, toIso)) as {
        metadata?: { clientRecordId?: string; clientRecordVersion?: number };
      }[];
      for (const r of records) {
        const id = r.metadata?.clientRecordId;
        if (!id?.startsWith(HC_OWN_PREFIX)) continue;
        out.push({
          recordType: t,
          clientRecordId: id,
          clientRecordVersion: r.metadata?.clientRecordVersion ?? 0,
        });
      }
    }
    return out;
  },

  async write(records) {
    if (!records.length) return;
    await ensureInit();
    // La bibliothèque native lit le type du premier élément : un appel par type.
    const byType = new Map<string, HealthConnectRecord[]>();
    for (const r of records) {
      const list = byType.get(r.recordType) ?? [];
      list.push(r as unknown as HealthConnectRecord);
      byType.set(r.recordType, list);
    }
    for (const list of byType.values()) {
      for (let i = 0; i < list.length; i += 100) await insertRecords(list.slice(i, i + 100));
    }
  },

  async remove(type, clientRecordIds) {
    if (!clientRecordIds.length) return;
    await ensureInit();
    for (let i = 0; i < clientRecordIds.length; i += 100) {
      await deleteRecordsByUuids(type as RecordType, [], clientRecordIds.slice(i, i + 100));
    }
  },

  async read(fromIso, toIso, granted, options) {
    await ensureInit();
    const has = new Set(granted);
    const failures: string[] = [];
    let attempts = 0;
    // Lectures une par une (Health Connect limite les lectures simultanées). Une erreur sur
    // un type n'empêche pas les autres (séances, sommeil, poids, pas) ; si tout échoue, erreur.
    const get = async (t: HcRecordType, from = fromIso, to = toIso) => {
      if (!has.has(t)) return [];
      attempts++;
      try {
        return await readAll(t, from, to);
      } catch (e) {
        failures.push(`${t} : ${errorText(e)}`);
        return [];
      }
    };
    const sessions = await get('ExerciseSession');
    // FC, distance, énergie et dénivelé ne servent que pendant les séances : on ne lit
    // que ces fenêtres (lire la FC de 30 jours d'une montre dépasse le quota).
    const windows = sessionWindows(sessions as { startTime: string; endTime: string }[]);
    const perSession: Record<string, unknown[]> = {};
    for (const t of HC_SESSION_RECORD_TYPES) {
      perSession[t] = [];
      for (const w of windows) perSession[t].push(...(await get(t, w.startTime, w.endTime)));
    }
    const restingHeartRate = await get('RestingHeartRate');
    const hrv = await get('HeartRateVariabilityRmssd');
    const sleep = await get('SleepSession');
    // Poids et masse grasse : éventuellement sur une période plus longue (autorisation
    // masse grasse accordée après coup), pour rattraper l'historique de la balance.
    const bodyFrom = options?.bodyFromIso ?? fromIso;
    const weight = await get('Weight', bodyFrom);
    const bodyFat = await get('BodyFat', bodyFrom);
    let steps: HcDailySteps[] = [];
    if (has.has('Steps')) {
      attempts++;
      try {
        steps = await readDailySteps(fromIso, toIso);
      } catch (e) {
        failures.push(`Steps : ${errorText(e)}`);
      }
    }
    if (attempts > 0 && failures.length >= attempts) throw new Error(failures[0]);
    if (failures.length) console.warn('Health Connect, lectures partielles :', failures);
    // Les résultats de la bibliothèque ont la forme décrite par les types Hc* de
    // @tandem/integrations (champs utiles uniquement) ; la normalisation les revalide.
    return {
      sessions,
      heartRate: perSession.HeartRate,
      distance: perSession.Distance,
      totalCalories: perSession.TotalCaloriesBurned,
      activeCalories: perSession.ActiveCaloriesBurned,
      elevation: perSession.ElevationGained,
      restingHeartRate,
      hrv,
      sleep,
      weight,
      bodyFat,
      steps,
    } as unknown as HcRecords;
  },

  openSettings() {
    openHealthConnectSettings();
  },

  async revokeAll() {
    await ensureInit();
    await revokeAllPermissions();
  },
};
