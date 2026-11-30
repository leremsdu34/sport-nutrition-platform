import { HC_READ_RECORD_TYPES, type HcRecords, type HcRecordType } from '@tandem/integrations';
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
const ensureInit = () => (ready ??= initialize());

/** Lit toutes les pages d'un type d'enregistrement. */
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

  async read(fromIso, toIso, granted) {
    await ensureInit();
    const has = new Set(granted);
    const get = (t: HcRecordType) =>
      has.has(t) ? readAll(t, fromIso, toIso) : Promise.resolve([]);
    const [
      sessions,
      heartRate,
      distance,
      totalCalories,
      activeCalories,
      elevation,
      rhr,
      hrv,
      sleep,
      weight,
    ] = await Promise.all([
      get('ExerciseSession'),
      get('HeartRate'),
      get('Distance'),
      get('TotalCaloriesBurned'),
      get('ActiveCaloriesBurned'),
      get('ElevationGained'),
      get('RestingHeartRate'),
      get('HeartRateVariabilityRmssd'),
      get('SleepSession'),
      get('Weight'),
    ]);
    // Les résultats de la bibliothèque ont la forme décrite par les types Hc* de
    // @tandem/integrations (champs utiles uniquement) ; la normalisation les revalide.
    return {
      sessions,
      heartRate,
      distance,
      totalCalories,
      activeCalories,
      elevation,
      restingHeartRate: rhr,
      hrv,
      sleep,
      weight,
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
