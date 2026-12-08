import { describe, expect, it } from 'vitest';
import {
  CONSEQUENCES,
  DEFAULT_MATRIX,
  LIKELIHOODS,
  MatrixValidationError,
  computeClinicalRisk,
  validateRiskMatrix,
  type Consequence,
  type Likelihood,
} from '../../src/domain/riskMatrix';

describe('computeClinicalRisk extras', () => {
  it('uses a custom matrix passed as the third argument', () => {
    const allFive = validateRiskMatrix(
      Object.fromEntries(LIKELIHOODS.map((l) => [l, Object.fromEntries(CONSEQUENCES.map((c) => [c, 5]))])),
    );
    expect(computeClinicalRisk('Minor', 'Very low', allFive)).toBe(5);
  });

  it('throws RangeError on unknown labels', () => {
    expect(() => computeClinicalRisk('Severe' as Consequence, 'Low')).toThrow(RangeError);
    expect(() => computeClinicalRisk('Minor', 'Often' as Likelihood)).toThrow(RangeError);
  });

  it('keeps the default matrix frozen', () => {
    expect(Object.isFrozen(DEFAULT_MATRIX)).toBe(true);
    expect(Object.isFrozen(DEFAULT_MATRIX.High)).toBe(true);
  });
});

describe('validateRiskMatrix', () => {
  it('accepts the default matrix', () => {
    expect(validateRiskMatrix(DEFAULT_MATRIX)).toEqual(DEFAULT_MATRIX);
  });

  it('names every failing cell', () => {
    const bad = JSON.parse(JSON.stringify(DEFAULT_MATRIX));
    bad.High.Major = 7;
    bad.Low.Minor = 2.5;
    delete bad['Very low'].Catastrophic;
    try {
      validateRiskMatrix(bad);
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(MatrixValidationError);
      expect((e as MatrixValidationError).failingCells).toEqual(['Low × Minor', 'High × Major', 'Very low × Catastrophic'].sort((a, b) => order(a) - order(b)));
    }
  });

  it('rejects non-objects', () => {
    expect(() => validateRiskMatrix(null)).toThrow(MatrixValidationError);
    expect(() => validateRiskMatrix('matrix')).toThrow(MatrixValidationError);
  });
});

// Failing cells are reported in LIKELIHOODS × CONSEQUENCES order.
function order(cell: string): number {
  const [l, c] = cell.split(' × ');
  return LIKELIHOODS.indexOf(l as Likelihood) * 10 + CONSEQUENCES.indexOf(c as Consequence);
}
