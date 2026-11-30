/** Contrat commun des moteurs déterministes (Phase 0 § 8.1). */
export interface AlgorithmRef {
  /** ex. 'nutrition.day_totals' */
  id: string;
  /** SemVer, ex. '1.2.0' */
  version: string;
}

export interface EngineWarning {
  code: string;
  message: string;
}

export interface EngineResult<T> {
  value: T;
  algorithm: AlgorithmRef;
  /** SHA-256 des entrées normalisées */
  inputsHash: string;
  dataQuality: 'measured' | 'estimated' | 'declared' | 'mixed';
  /** 0..1, part des données attendues présentes */
  completeness: number;
  warnings: EngineWarning[];
}
