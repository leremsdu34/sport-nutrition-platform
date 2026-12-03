import type { HcRecords, HcRecordType } from '@tandem/integrations';

/** État de Health Connect sur l'appareil. */
export type HealthConnectStatus =
  | 'unsupported' // pas Android (web, iOS)
  | 'not_installed' // Android < 14 sans l'application Health Connect
  | 'update_required'
  | 'available';

/**
 * Accès natif à Health Connect (Android uniquement). Lecture seule : Tandem n'écrit rien
 * dans Health Connect. Implémenté dans health-connect.android.ts.
 */
export interface HealthConnectAdapter {
  status(): Promise<HealthConnectStatus>;
  /** Ouvre la feuille d'autorisations ; renvoie les types accordés. */
  requestPermissions(): Promise<HcRecordType[]>;
  grantedPermissions(): Promise<HcRecordType[]>;
  /**
   * Lit tous les enregistrements autorisés entre deux instants ISO. `bodyFromIso` avance le
   * début de la lecture du poids et de la masse grasse (rattrapage après une autorisation).
   */
  read(
    fromIso: string,
    toIso: string,
    granted: readonly HcRecordType[],
    options?: { bodyFromIso?: string },
  ): Promise<HcRecords>;
  /** Paramètres Health Connect (gérer ou révoquer les autorisations). */
  openSettings(): void;
  /** Révoque toutes les autorisations (effectif au prochain redémarrage de l'app). */
  revokeAll(): Promise<void>;
}
