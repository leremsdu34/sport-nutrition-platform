import type { AlgorithmRef } from '@tandem/domain';

/** Versions des règles d'import (miroir de algorithm_versions, migration intégrations). */
export const INTEGRATION_ALGORITHMS = [
  { id: 'integrations.normalization', version: '1.0.0' },
  { id: 'integrations.activity_dedup', version: '1.0.0' },
] as const satisfies readonly AlgorithmRef[];
