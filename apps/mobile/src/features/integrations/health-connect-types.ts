import type {
  HcOwnRecord,
  HcRecords,
  HcRecordType,
  HcWriteRecord,
  HcWriteRecordType,
} from '@tandem/integrations';

/** État de Health Connect sur l'appareil. */
export type HealthConnectStatus =
  | 'unsupported' // pas Android (web, iOS)
  | 'not_installed' // Android < 14 sans l'application Health Connect
  | 'update_required'
  | 'available';

/**
 * Accès natif à Health Connect (Android uniquement). Lecture des mesures des appareils, et
 * écriture des données saisies dans Tandem (repas, eau, pesées, séances), identifiées par un
 * identifiant client « tandem:… ». Implémenté dans health-connect.android.ts.
 */
export interface HealthConnectAdapter {
  status(): Promise<HealthConnectStatus>;
  /** Ouvre la feuille d'autorisations (lecture et écriture) ; renvoie les lectures accordées. */
  requestPermissions(): Promise<HcRecordType[]>;
  grantedPermissions(): Promise<HcRecordType[]>;
  /** Types que Tandem est autorisé à écrire. */
  grantedWritePermissions(): Promise<HcWriteRecordType[]>;
  /** Enregistrements écrits par Tandem sur une période (identifiant client « tandem:… »). */
  readOwn(
    types: readonly HcWriteRecordType[],
    fromIso: string,
    toIso: string,
  ): Promise<HcOwnRecord[]>;
  /** Écrit ou remplace (même identifiant client) des enregistrements. */
  write(records: readonly HcWriteRecord[]): Promise<void>;
  /** Supprime des enregistrements écrits par Tandem, par identifiant client. */
  remove(type: HcWriteRecordType, clientRecordIds: readonly string[]): Promise<void>;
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
