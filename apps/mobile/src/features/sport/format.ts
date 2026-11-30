import {
  TRAINING_UNIT_LABELS,
  distanceToDisplay,
  elevationToDisplay,
  formatDuration,
  formatPace,
  paceToDisplay,
  speedToDisplay,
  weightToDisplay,
  type UnitSystem,
} from '@tandem/domain';
import { paceSecondsPerKm, speedKmh } from '@tandem/training-engine';
import { roundTo } from '@tandem/shared';

/** Nombre à la française : virgule décimale. */
export const fr = (n: number, decimals = 1) => String(roundTo(n, decimals)).replace('.', ',');

export function distanceText(m: number, u: UnitSystem): string {
  return `${fr(distanceToDisplay(m, u), 2)} ${TRAINING_UNIT_LABELS[u].distance}`;
}
export function elevationText(m: number, u: UnitSystem): string {
  return `${fr(elevationToDisplay(m, u), 0)} ${TRAINING_UNIT_LABELS[u].elevation}`;
}
export function loadText(kg: number, u: UnitSystem): string {
  return `${fr(weightToDisplay(kg, u), 1)} ${TRAINING_UNIT_LABELS[u].load}`;
}
export function durationText(s: number): string {
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  if (h === 0) return `${m} min`;
  return `${h} h ${String(m).padStart(2, '0')}`;
}
export { formatDuration };

/** Allure et vitesse moyennes d'une activité, dans l'unité de l'utilisateur. */
export function paceText(distanceM: number | null, durationS: number, u: UnitSystem) {
  const p = paceSecondsPerKm(distanceM, durationS);
  return p == null ? null : `${formatPace(paceToDisplay(p, u))} ${TRAINING_UNIT_LABELS[u].pace}`;
}
export function speedText(distanceM: number | null, durationS: number, u: UnitSystem) {
  const v = speedKmh(distanceM, durationS);
  return v == null ? null : `${fr(speedToDisplay(v, u), 1)} ${TRAINING_UNIT_LABELS[u].speed}`;
}

/** Saisie décimale (virgule ou point) ; '' → null ; invalide → NaN. */
export function parseDecimal(text: string): number | null {
  const t = text.trim();
  if (t === '') return null;
  return /^\d+([.,]\d+)?$/.test(t) ? Number(t.replace(',', '.')) : Number.NaN;
}
export function parseIntOrNull(text: string): number | null {
  const t = text.trim();
  if (t === '') return null;
  return /^\d+$/.test(t) ? Number(t) : Number.NaN;
}
/** JJ/MM/AAAA → AAAA-MM-JJ, null si invalide. */
export function parseFrDate(text: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text.trim());
  if (!m) return null;
  const iso = `${m[3]}-${m[2]}-${m[1]}`;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : null;
}
export const toInput = (n: number | null | undefined, decimals = 2) =>
  n == null ? '' : fr(n, decimals);
