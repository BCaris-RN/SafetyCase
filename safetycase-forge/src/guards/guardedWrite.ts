// The only path to app storage writes (Requirements 7.4, 8.1, 15.4, 15.7).
// Checks the licence and the role, drops changes that change nothing, and writes each entity together with its
// audit event in ONE transaction, so there is never a change without its audit record.

import { fieldDiff, hasChanges } from '../domain/diff';
import type { AuditEvent } from '../domain/types';
import { ENTITY, RAW, type CounterClaim, type Put } from '../storage/db';
import { authorize, requireLicensed, type Requirement } from './authorize';
import type { Actor, Deps } from './context';

export interface Change {
  put: Exclude<Put, { entity: typeof RAW }>;
  before?: object;
  entityType: AuditEvent['entityType'];
  action: string;
}

export interface WriteOptions {
  counter?: CounterClaim;
  raw?: Extract<Put, { entity: typeof RAW }>[];
}

/** Returns the number of entities written (0 when nothing changed). */
export async function guardedWrite(
  deps: Deps,
  actor: Actor,
  requirement: Requirement,
  op: string,
  changes: Change[],
  options: WriteOptions = {},
): Promise<number> {
  await requireLicensed(deps);
  await authorize(deps, actor, requirement, op, changes[0]?.put.key);

  const puts: Put[] = [];
  let written = 0;
  for (const c of changes) {
    const diff = fieldDiff(c.before as Record<string, unknown> | undefined, c.put.value as unknown as Record<string, unknown>);
    if (c.before && !hasChanges(diff)) continue;
    const timestamp = deps.now();
    const id = `${timestamp}-${deps.newId()}`;
    const event: AuditEvent = {
      id,
      projectKey: actor.projectKey,
      entityType: c.entityType,
      entityId: c.put.key,
      action: c.action,
      actor: actor.accountId,
      timestamp,
      diff,
    };
    puts.push(c.put, { entity: ENTITY.audit, key: id, value: event });
    written++;
  }
  if (!written && !options.raw?.length) return 0;
  await deps.db.commit({ puts: [...puts, ...(options.raw ?? [])], counter: options.counter });
  return written;
}
