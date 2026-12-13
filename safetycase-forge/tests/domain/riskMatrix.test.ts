import { expect, it } from 'vitest';
import { computeClinicalRisk } from '../../src/domain/riskMatrix';

it.each([
  ['Minor', 'Very high', 3],
  ['Significant', 'Very high', 4],
  ['Considerable', 'Very high', 4],
  ['Major', 'Very high', 5],
  ['Catastrophic', 'Very high', 5],

  ['Minor', 'High', 2],
  ['Significant', 'High', 3],
  ['Considerable', 'High', 3],
  ['Major', 'High', 4],
  ['Catastrophic', 'High', 5],

  ['Minor', 'Medium', 2],
  ['Significant', 'Medium', 2],
  ['Considerable', 'Medium', 3],
  ['Major', 'Medium', 3],
  ['Catastrophic', 'Medium', 4],

  ['Minor', 'Low', 1],
  ['Significant', 'Low', 2],
  ['Considerable', 'Low', 2],
  ['Major', 'Low', 3],
  ['Catastrophic', 'Low', 4],

  ['Minor', 'Very low', 1],
  ['Significant', 'Very low', 1],
  ['Considerable', 'Very low', 2],
  ['Major', 'Very low', 2],
  ['Catastrophic', 'Very low', 3],
] as const)('rates %s consequence with %s likelihood as %i', (consequence, likelihood, expected) => {
  expect(computeClinicalRisk(consequence, likelihood)).toBe(expected);
});
