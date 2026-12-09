// Heat-grid counts for the Hazard Log (Requirement 3.4). Pure.

import { CONSEQUENCES, LIKELIHOODS, type Consequence, type Likelihood } from './riskMatrix';
import type { Hazard } from './types';

export type Grid = Record<Likelihood, Record<Consequence, number>>;

export function emptyGrid(): Grid {
  const g = {} as Grid;
  for (const l of LIKELIHOODS) {
    g[l] = {} as Record<Consequence, number>;
    for (const c of CONSEQUENCES) g[l][c] = 0;
  }
  return g;
}

/** Active hazards with no rating for this grid yet, such as new Drafts from the library or the agent. */
export function unratedCount(hazards: readonly Hazard[], which: 'initial' | 'residual'): number {
  return hazards.filter((h) => h.status !== 'Closed' && !h[which]).length;
}

/** Counts hazards per cell. Closed hazards are excluded. */
export function heatGrid(hazards: readonly Hazard[], which: 'initial' | 'residual'): Grid {
  const g = emptyGrid();
  for (const h of hazards) {
    if (h.status === 'Closed') continue;
    const r = h[which];
    if (r) g[r.likelihood][r.consequence] += 1;
  }
  return g;
}
