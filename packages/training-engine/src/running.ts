/**
 * Indicateurs running (cahier § 5.1), algorithme training.running_metrics 1.0.0.
 * Moyennes sur la séance : sans échantillons, pas d'allure par kilomètre.
 */

/** Allure moyenne en secondes par kilomètre ; null si la distance ou la durée manque. */
export function paceSecondsPerKm(distanceM: number | null, durationS: number): number | null {
  if (distanceM == null || distanceM <= 0 || durationS <= 0) return null;
  return durationS / (distanceM / 1000);
}

/** Vitesse moyenne en km/h ; null si la distance ou la durée manque. */
export function speedKmh(distanceM: number | null, durationS: number): number | null {
  if (distanceM == null || distanceM <= 0 || durationS <= 0) return null;
  return distanceM / 1000 / (durationS / 3600);
}
