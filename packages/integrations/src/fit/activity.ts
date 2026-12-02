import { emptyBatch, type NormalizedBatch, type SportType } from '@tandem/domain';
import { decodeFit, FIT_MESG, fitTimeToIso, type FitMessage, type FitValue } from './decoder';

/**
 * Fichier FIT → lot normalisé : une activité par session (les fichiers multisport en ont
 * plusieurs), une pesée par message weight_scale (balances Garmin Index…).
 */

/** Sport FIT (et sous-sport) → sport Tandem. */
export function fitSportToTandem(sport: number | null, subSport: number | null): SportType {
  switch (sport) {
    case 1: // running
      return 'running';
    case 2: // cycling
    case 21: // e_biking
      return 'cycling';
    case 5: // swimming
      return 'swimming';
    case 8: // tennis
      return 'tennis';
    case 16: // mountaineering
    case 17: // hiking
    case 35: // snowshoeing
      return 'hiking';
    case 6: // basketball
    case 7: // soccer
    case 9: // american_football
    case 70: // team_sport
    case 72: // rugby
    case 73: // hockey
    case 75: // volleyball
      return 'team_sports';
    case 86: // mobility
      return 'yoga_mobility';
    case 4: // fitness_equipment
    case 10: // training
      if (subSport === 20) return 'strength_training';
      if (subSport === 43 || subSport === 44 || subSport === 19) return 'yoga_mobility';
      if (subSport === 1 || subSport === 45) return 'running'; // tapis, course en salle
      if (subSport === 6) return 'cycling'; // vélo d'intérieur
      return 'other';
    default:
      return 'other';
  }
}

const MANUFACTURERS: Record<number, string> = {
  1: 'Garmin',
  23: 'Suunto',
  32: 'Wahoo',
  123: 'Polar',
  260: 'Zwift',
  265: 'Strava',
  294: 'Coros',
};

const num = (v: FitValue | undefined): number | null => (typeof v === 'number' ? v : null);
const scaled = (v: FitValue | undefined, scale: number) => {
  const n = num(v);
  return n === null ? null : n / scale;
};

export interface FitParseOptions {
  /** Empreinte du fichier (SHA-256 hex) : base de l'identifiant externe si file_id est vide. */
  fileHash: string;
  fileName?: string | null;
}

/**
 * Identifiant stable d'une session : numéro de série de l'appareil + instant de création du
 * fichier (file_id) + rang de la session. Réimporter le même fichier, même renommé, donne le
 * même identifiant ; à défaut de file_id, l'empreinte du contenu sert d'identifiant.
 */
function externalIdFor(fileId: FitMessage | undefined, hash: string, index: number): string {
  const serial = num(fileId?.fields.get(3));
  const created = num(fileId?.fields.get(4));
  const base = serial !== null && created !== null ? `${serial}-${created}` : hash.slice(0, 32);
  return `fit:${base}:${index}`;
}

export function parseFitFile(bytes: Uint8Array, opts: FitParseOptions): NormalizedBatch {
  const { messages } = decodeFit(bytes);
  const batch = emptyBatch();
  const fileId = messages.find((m) => m.num === FIT_MESG.fileId);
  const manufacturer = num(fileId?.fields.get(1));
  const product = num(fileId?.fields.get(2));
  const productName = fileId?.fields.get(8);
  const origin =
    manufacturer === null
      ? null
      : [
          MANUFACTURERS[manufacturer] ?? `Fabricant ${manufacturer}`,
          typeof productName === 'string' ? productName : product !== null ? `#${product}` : null,
        ]
          .filter(Boolean)
          .join(' ');

  const sessions = messages.filter((m) => m.num === FIT_MESG.session);
  sessions.forEach((s, i) => {
    const externalId = externalIdFor(fileId, opts.fileHash, i);
    const start = num(s.fields.get(2)) ?? num(s.fields.get(253));
    // Durée : temps chronométré (pauses exclues), sinon temps écoulé.
    const durationS = scaled(s.fields.get(8), 1000) ?? scaled(s.fields.get(7), 1000);
    if (start === null || durationS === null) {
      batch.rejected.push({ kind: 'activity', externalId, reason: 'Session sans début ni durée.' });
      return;
    }
    if (durationS < 60) {
      batch.rejected.push({
        kind: 'activity',
        externalId,
        reason: 'Séance de moins d’une minute.',
      });
      return;
    }
    const sport = num(s.fields.get(5));
    const subSport = num(s.fields.get(6));
    const tandemSport = fitSportToTandem(sport, subSport);
    const distance = scaled(s.fields.get(9), 100);
    // Cadence de course : FIT compte les cycles (une jambe) → pas par minute = 2 × (cadence + fraction).
    const cadence = num(s.fields.get(18));
    const fraction = scaled(s.fields.get(92), 128) ?? 0;
    const avgCadenceSpm =
      cadence !== null && tandemSport === 'running' ? Math.round((cadence + fraction) * 2) : null;
    const profileName = s.fields.get(110);
    const fallbackTitle = sport === 11 ? 'Marche' : null;
    batch.activities.push({
      source: 'file_import',
      externalId,
      origin,
      sport: tandemSport,
      sourceSport: `fit:${sport ?? '?'}/${subSport ?? '?'}`,
      title: typeof profileName === 'string' ? profileName.slice(0, 80) : fallbackTitle,
      startedAt: fitTimeToIso(start),
      durationS: Math.round(durationS),
      distanceM: distance !== null && distance > 0 ? Math.round(distance * 10) / 10 : null,
      elevationGainM: num(s.fields.get(22)),
      avgCadenceSpm,
      energyKcal: num(s.fields.get(11)),
      avgHr: num(s.fields.get(16)),
      maxHr: num(s.fields.get(17)),
    });
  });

  messages
    .filter((m) => m.num === FIT_MESG.weightScale)
    .forEach((w, i) => {
      const ts = num(w.fields.get(253));
      const kg = scaled(w.fields.get(0), 100);
      // percent_fat (champ 1, échelle 100) : balances Garmin Index et compatibles.
      const fat = scaled(w.fields.get(1), 100);
      const externalId = `fit:${opts.fileHash.slice(0, 32)}:w${i}`;
      if (ts === null || kg === null) {
        batch.rejected.push({ kind: 'weight', externalId, reason: 'Pesée incomplète.' });
        return;
      }
      batch.weights.push({
        source: 'file_import',
        externalId,
        origin,
        measuredAt: fitTimeToIso(ts),
        weightKg: Math.round(kg * 100) / 100,
        bodyFatPct: fat !== null && fat >= 2 && fat <= 70 ? Math.round(fat * 10) / 10 : null,
      });
    });

  if (!batch.activities.length && !batch.weights.length && !batch.rejected.length) {
    batch.rejected.push({
      kind: 'file',
      externalId: null,
      reason:
        'Aucune activité ni pesée dans ce fichier FIT (fichier de parcours ou de réglages ?).',
    });
  }
  return batch;
}
