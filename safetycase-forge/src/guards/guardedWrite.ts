// The only path to app storage writes (Requirements 7.4, 8.1, 15.4, 15.7).
// Checks the licence and the role, drops changes that change nothing, and writes each entity together with its
// audit event in ONE transaction, so there is never a change without its audit record.

import { fieldDiff, hasChanges } from '../domain/diff';
import type { AuditEvent } from '../domain/types';
import { ConflictError, ENTITY, RAW, type CounterClaim, type Put } from '../storage/db';
import { authorize, requireLicensed, type Requirement } from './authorize';
import type { Actor, Deps } from './context';
import { AppError } from './errors';

export interface Change {
  put: Exclude<Put, { entity: typeof RAW }>;
  /** The stored record this change was computed from. Omit for a create. */
  before?: object;
  entityType: AuditEvent['entityType'];
  action: string;
}

export interface WriteOptions {
  counter?: CounterClaim;
  raw?: Extract<Put, { entity: typeof RAW }>[];
}

/**
 * Returns the number of entities written (0 when nothing changed).
 * Updates are conditional on the stored `rev` matching the `rev` of `before`, so a write computed from a stale read
 * fails with CONFLICT instead of overwriting a newer change (for example, undoing a CSO's approval).
 */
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
    const beforeRev = (c.before as { rev?: unknown } | undefined)?.rev;
    const expectRev = typeof beforeRev === 'number' ? beforeRev : undefined;
    const put = { ...c.put, value: { ...c.put.value, rev: (expectRev ?? 0) + 1 }, expectRev } as Put;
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
    puts.push(put, { entity: ENTITY.audit, key: id, value: event });
    written++;
  }
  if (!written && !options.raw?.length) return 0;
  // The reference counter is created only here, after the licence and role checks.
  if (options.counter) await deps.db.ensureCounter(options.counter.projectKey);
  try {
    await deps.db.commit({ puts: [...puts, ...(options.raw ?? [])], counter: options.counter });
  } catch (e) {
    // createHazards retries counter conflicts itself; anything else is a stale write.
    if (e instanceof ConflictError && !options.counter) {
      throw new AppError('CONFLICT', 'Someone else changed this while you were working on it. Reload and try again.');
    }
    throw e;
  }
  return written;
}
