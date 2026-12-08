// Clinical risk engine (Requirement 2). Pure: no I/O, no Forge imports, no clock.

export const CONSEQUENCES = ['Minor', 'Significant', 'Considerable', 'Major', 'Catastrophic'] as const;
export const LIKELIHOODS = ['Very low', 'Low', 'Medium', 'High', 'Very high'] as const;

export type Consequence = (typeof CONSEQUENCES)[number];
export type Likelihood = (typeof LIKELIHOODS)[number];
export type ClinicalRisk = 1 | 2 | 3 | 4 | 5;
export type RiskMatrix = Readonly<Record<Likelihood, Readonly<Record<Consequence, ClinicalRisk>>>>;

const row = (m: number, s: number, c: number, ma: number, ca: number) =>
  Object.freeze({ Minor: m, Significant: s, Considerable: c, Major: ma, Catastrophic: ca } as Record<Consequence, ClinicalRisk>);

/** The NHS clinical safety case risk matrix (Requirement 2.2). Frozen so no caller can change it. */
export const DEFAULT_MATRIX: RiskMatrix = Object.freeze({
  'Very high': row(3, 4, 4, 5, 5),
  High: row(2, 3, 3, 4, 5),
  Medium: row(2, 2, 3, 3, 4),
  Low: row(1, 2, 2, 3, 4),
  'Very low': row(1, 1, 2, 2, 3),
});

export const RISK_LABELS: Record<ClinicalRisk, string> = {
  1: 'Acceptable',
  2: 'Acceptable where documented',
  3: 'Undesirable',
  4: 'Mandatory elimination or control',
  5: 'Unacceptable',
};
// [VERIFY] Acceptability wording must be copied from the published standard before shipping (Req 2.6).

export const isConsequence = (v: unknown): v is Consequence =>
  typeof v === 'string' && (CONSEQUENCES as readonly string[]).includes(v);
export const isLikelihood = (v: unknown): v is Likelihood =>
  typeof v === 'string' && (LIKELIHOODS as readonly string[]).includes(v);

/**
 * Clinical risk rating 1–5 for a consequence and likelihood.
 * Throws RangeError on labels that aren't in the matrix (values from the UI or an agent can be wrong at runtime).
 */
export function computeClinicalRisk(
  consequence: Consequence,
  likelihood: Likelihood,
  matrix: RiskMatrix = DEFAULT_MATRIX,
): ClinicalRisk {
  if (!isConsequence(consequence)) throw new RangeError(`Unknown consequence: ${String(consequence)}`);
  if (!isLikelihood(likelihood)) throw new RangeError(`Unknown likelihood: ${String(likelihood)}`);
  return matrix[likelihood][consequence];
}

export class MatrixValidationError extends Error {
  constructor(public readonly failingCells: string[]) {
    super(`Invalid risk matrix: ${failingCells.join(', ')}`);
    this.name = 'MatrixValidationError';
  }
}

/** Checks a candidate custom matrix: all 25 cells present, each an integer 1–5. Returns a frozen copy. */
export function validateRiskMatrix(input: unknown): RiskMatrix {
  const failing: string[] = [];
  const source = (input ?? {}) as Record<string, Record<string, unknown> | undefined>;
  const out = {} as Record<Likelihood, Record<Consequence, ClinicalRisk>>;
  for (const l of LIKELIHOODS) {
    const r = source[l];
    out[l] = {} as Record<Consequence, ClinicalRisk>;
    for (const c of CONSEQUENCES) {
      const v = r?.[c];
      if (typeof v !== 'number' || !Number.isInteger(v) || v < 1 || v > 5) failing.push(`${l} × ${c}`);
      else out[l][c] = v as ClinicalRisk;
    }
  }
  if (failing.length) throw new MatrixValidationError(failing);
  for (const l of LIKELIHOODS) Object.freeze(out[l]);
  return Object.freeze(out);
}
