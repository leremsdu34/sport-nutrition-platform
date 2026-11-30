/** Arrondi décimal déterministe (évite 0.1 + 0.2 = 0.30000000000000004 à l'affichage). */
export function roundTo(value: number, decimals = 0): number {
  if (!Number.isFinite(value)) throw new RangeError('roundTo: valeur non finie');
  const f = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * f) / f;
}
