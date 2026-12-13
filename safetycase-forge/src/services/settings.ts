// Project settings (Requirement 13) and the custom risk matrix (Requirement 2.5).

import { validateRiskMatrix, MatrixValidationError } from '../domain/riskMatrix';
import type { Settings } from '../domain/types';
import { ACCOUNT_ID, loadSettings, type Actor, type Deps } from '../guards/context';
import { invalid } from '../guards/errors';
import { guardedWrite } from '../guards/guardedWrite';
import { ENTITY } from '../storage/db';

export { loadSettings };

function save(deps: Deps, actor: Actor, requirement: 'admin' | 'cso', op: string, before: Settings, next: Settings) {
  return guardedWrite(deps, actor, requirement, op, [
    // A brand-new settings record has no stored "before", but the defaults are a fair baseline for the diff.
    { put: { entity: ENTITY.settings, key: actor.projectKey, value: next }, before, entityType: 'settings', action: op },
  ]);
}

/** Admin-only (Requirement 13.2). The custom matrix is not set here: it needs a CSO (see setCustomMatrix). */
export async function updateSettings(deps: Deps, actor: Actor, raw: unknown): Promise<Settings> {
  const p = (raw ?? {}) as Record<string, unknown>;
  const before = actor.settings;
  const next: Settings = { ...before };

  if ('csoAccountIds' in p) {
    if (!Array.isArray(p.csoAccountIds) || p.csoAccountIds.length > 20) throw invalid('List up to 20 CSOs.');
    const ids = p.csoAccountIds.map((id) => {
      if (typeof id !== 'string' || !ACCOUNT_ID.test(id)) throw invalid('Each CSO must be a Jira user.');
      return id;
    });
    next.csoAccountIds = [...new Set(ids)];
  }
  if ('inScopeWorkTypes' in p) {
    if (!Array.isArray(p.inScopeWorkTypes) || p.inScopeWorkTypes.length > 50) throw invalid('List up to 50 work types.');
    next.inScopeWorkTypes = [
      ...new Set(
        p.inScopeWorkTypes.map((t) => {
          if (typeof t !== 'string' || !t.trim() || t.length > 60) throw invalid('Each work type must be a name.');
          return t.trim();
        }),
      ),
    ];
  }
  for (const flag of ['validatorEnabled', 'phiWarningsEnabled'] as const) {
    if (flag in p) {
      if (typeof p[flag] !== 'boolean') throw invalid(`${flag} must be on or off.`);
      next[flag] = p[flag] as boolean;
    }
  }
  await save(deps, actor, 'admin', 'update-settings', before, next);
  return next;
}

/** "Make me the CSO for this project" (Requirement 3.7–3.8). Admin-only, checked here. */
export async function makeMeCso(deps: Deps, actor: Actor): Promise<Settings> {
  const before = actor.settings;
  if (before.csoAccountIds.includes(actor.accountId)) return before;
  const next: Settings = { ...before, csoAccountIds: [...before.csoAccountIds, actor.accountId] };
  await save(deps, actor, 'admin', 'make-me-cso', before, next);
  return next;
}

/**
 * CSO-only. Allowed only while every hazard in the project is still Draft (or was rejected), so approved
 * ratings are never silently re-rated by a matrix change.
 */
export async function setCustomMatrix(deps: Deps, actor: Actor, raw: unknown): Promise<Settings> {
  const hazards = await deps.db.listHazards(actor.projectKey);
  const rated = hazards.filter((h) => h.status !== 'Draft' && !(h.status === 'Closed' && h.closedReason === 'rejected'));
  if (rated.length) {
    throw invalid(`The matrix can't change once hazards are approved (${rated.length} in this project). Keep the default, or start a new project.`);
  }
  let customMatrix: Settings['customMatrix'];
  if (raw !== null && raw !== undefined) {
    try {
      customMatrix = validateRiskMatrix(raw);
    } catch (e) {
      if (e instanceof MatrixValidationError) throw invalid(e.message, { failingCells: e.failingCells });
      throw e;
    }
  }
  const before = actor.settings;
  const next: Settings = { ...before, customMatrix };
  if (!customMatrix) delete next.customMatrix;
  await save(deps, actor, 'cso', 'set-custom-matrix', before, next);
  return next;
}
