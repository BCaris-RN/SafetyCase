// Backend role checks (Requirement 7.4–7.5). Every write passes through here via guardedWrite.

import type { AuditEvent } from '../domain/types';
import { ENTITY } from '../storage/db';
import type { Actor, Deps } from './context';
import { forbidden, unlicensed } from './errors';

export type Requirement = 'contributor' | 'cso' | 'admin';

async function auditDenied(deps: Deps, actor: Actor, op: string, entityId: string): Promise<void> {
  const timestamp = deps.now();
  const id = `${timestamp}-${deps.newId()}`;
  const event: AuditEvent = {
    id,
    projectKey: actor.projectKey,
    entityType: 'access',
    entityId,
    action: `denied:${op}`,
    actor: actor.accountId,
    timestamp,
    diff: {},
  };
  try {
    await deps.db.commit({ puts: [{ entity: ENTITY.audit, key: id, value: event }] });
  } catch {
    // The denial still stands if the audit write fails.
  }
}

export async function requireLicensed(deps: Deps): Promise<void> {
  if (!(await deps.licence()).licensed) throw unlicensed();
}

export async function isAdmin(deps: Deps, actor: Actor): Promise<boolean> {
  if (actor.adminChecked === undefined) actor.adminChecked = await deps.jira.canAdministerProject(actor.projectKey);
  return actor.adminChecked;
}

/** Throws FORBIDDEN, and records the attempt, when the actor doesn't meet the requirement. */
export async function authorize(deps: Deps, actor: Actor, requirement: Requirement, op: string, entityId?: string): Promise<void> {
  if (requirement === 'contributor') return;
  if (requirement === 'cso') {
    if (actor.isCso) return;
    await auditDenied(deps, actor, op, entityId ?? actor.projectKey);
    throw forbidden('Only a Clinical Safety Officer for this project can do this. Ask a project admin to add you in SafetyCase settings.');
  }
  if (await isAdmin(deps, actor)) return;
  await auditDenied(deps, actor, op, entityId ?? actor.projectKey);
  throw forbidden('Only a Jira admin for this project can do this.');
}
