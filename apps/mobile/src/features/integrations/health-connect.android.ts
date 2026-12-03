import {
  HC_READ_RECORD_TYPES,
  HC_SESSION_RECORD_TYPES,
  sessionWindows,
  type HcRecords,
  type HcRecordType,
} from '@tandem/integrations';
import {
  getGrantedPermissions,
  getSdkStatus,
  initialize,
  openHealthConnectSettings,
  readRecords,
  requestPermission,
  revokeAllPermissions,
  SdkAvailabilityStatus,
  type RecordType,
} from 'react-native-health-connect';

import type { HealthConnectAdapter, HealthConnectStatus } from './health-connect-types';

const KNOWN = new Set<string>(HC_READ_RECORD_TYPES);
const toTypes = (perms: { accessType: string; recordType: string }[]): HcRecordType[] =>
  perms
    .filter((p) => p.accessType === 'read' && KNOWN.has(p.recordType))
    .map((p) => p.recordType as HcRecordType);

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
    const granted = await requestPermission(
      HC_READ_RECORD_TYPES.map((recordType) => ({ accessType: 'read' as const, recordType })),
    );
    return toTypes(granted as { accessType: string; recordType: string }[]);
  },

  async grantedPermissions() {
    await ensureInit();
    const granted = await getGrantedPermissions();
    return toTypes(granted as { accessType: string; recordType: string }[]);
  },

  async read(fromIso, toIso, granted, options) {
    await ensureInit();
    const has = new Set(granted);
    const failures: string[] = [];
    // Lectures une par une (Health Connect limite les lectures simultanées). Une erreur
    // sur les séances arrête tout ; sur un autre type, on continue sans ce type.
    const get = async (t: HcRecordType, from = fromIso, to = toIso, required = false) => {
      if (!has.has(t)) return [];
      try {
        return await readAll(t, from, to);
      } catch (e) {
        if (required) throw new Error(`${t} : ${errorText(e)}`);
        failures.push(`${t} : ${errorText(e)}`);
        return [];
      }
    };
    const sessions = await get('ExerciseSession', fromIso, toIso, true);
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
