/**
 * Zones cardiaques (cahier § 5.1), algorithme training.hr_zones 1.0.0.
 * Cinq zones en pourcentage de la FC max. La FC max estimée (Tanaka, Moseley et Seals, 2001 :
 * 208 - 0,7 x âge) est une estimation de population : une FC max mesurée est préférable.
 */
export interface HrZone {
  zone: 1 | 2 | 3 | 4 | 5;
  minBpm: number;
  maxBpm: number;
}

const BOUNDS = [0.5, 0.6, 0.7, 0.8, 0.9, 1] as const;

export function estimateMaxHr(age: number): number {
  if (!Number.isFinite(age) || age < 10 || age > 120) throw new RangeError('âge hors bornes');
  return Math.round(208 - 0.7 * age);
}

export function hrZones(maxHr: number): HrZone[] {
  if (!Number.isFinite(maxHr) || maxHr < 100 || maxHr > 240) {
    throw new RangeError('FC max hors bornes');
  }
  return [1, 2, 3, 4, 5].map((z) => ({
    zone: z as HrZone['zone'],
    minBpm: Math.round(maxHr * (BOUNDS[z - 1] as number)),
    maxBpm: Math.round(maxHr * (BOUNDS[z] as number)) - (z === 5 ? 0 : 1),
  }));
}

/** Zone d'une fréquence cardiaque ; null sous la zone 1. Au-delà de la FC max : zone 5. */
export function zoneOf(hr: number, maxHr: number): HrZone['zone'] | null {
  const zones = hrZones(maxHr);
  if (hr < (zones[0] as HrZone).minBpm) return null;
  for (const z of zones) if (hr <= z.maxBpm) return z.zone;
  return 5;
}
