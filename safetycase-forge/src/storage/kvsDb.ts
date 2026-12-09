// Forge key-value store implementation of Db, using custom entities (see manifest.yml app.storage.entities).

import { kvs, Filter, FilterConditions, ForgeKvsAPIError, Sort } from '@forge/kvs';
import type { AuditEvent, Hazard, SafetyCaseRecord, Screening, Settings } from '../domain/types';
import { ConflictError, ENTITY, RAW, assertTxSize, isConditional, type Db, type Tx } from './db';

interface CounterValue {
  projectKey: string;
  next: number;
}

/**
 * [VERIFY on a dev site] The exact code Forge returns when a transaction condition fails is not documented.
 * These patterns cover the likely names and HTTP statuses; tests/storage/kvsDb.test.ts pins the behaviour.
 */
export function isConditionFailure(e: unknown): boolean {
  if (!(e instanceof ForgeKvsAPIError)) return false;
  const status = e.responseDetails?.status;
  return status === 409 || status === 412 || /CONDITION|CONFLICT|CHECK|TRANSACTION/i.test(e.code ?? '');
}

type Page<T> = { results: { value: T }[]; nextCursor?: string };

async function allPages<T>(page: (cursor?: string) => Promise<Page<T>>, maxPages = 20): Promise<T[]> {
  const out: T[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < maxPages; i++) {
    const r = await page(cursor);
    out.push(...r.results.map((x) => x.value));
    if (!r.nextCursor) break;
    cursor = r.nextCursor;
  }
  return out;
}

/**
 * JSON round-trip drops undefined fields, and blank strings are dropped too because Forge rejects empty string
 * attributes. Stored values only carry attributes that are set. Required text is validated non-empty earlier.
 */
export const clean = <T>(v: T): T => {
  const out = JSON.parse(JSON.stringify(v)) as Record<string, unknown>;
  for (const [k, x] of Object.entries(out)) if (x === '') delete out[k];
  return out as T;
};

export class KvsDb implements Db {
  getHazard(id: string) {
    return kvs.entity<Hazard>(ENTITY.hazard).get(id);
  }

  listHazards(projectKey: string) {
    return allPages<Hazard>((cursor) => {
      const q = kvs.entity<Hazard>(ENTITY.hazard).query().index('by-project', { partition: [projectKey] }).sort(Sort.ASC).limit(100);
      return (cursor ? q.cursor(cursor) : q).getMany();
    });
  }

  getSettings(projectKey: string) {
    return kvs.entity<Settings>(ENTITY.settings).get(projectKey);
  }

  listScreenings(issueKey: string) {
    return allPages<Screening>((cursor) => {
      const q = kvs.entity<Screening>(ENTITY.screening).query().index('by-issue', { partition: [issueKey] }).sort(Sort.DESC).limit(50);
      return (cursor ? q.cursor(cursor) : q).getMany();
    }, 2);
  }

  getSafetyCase(id: string) {
    return kvs.entity<SafetyCaseRecord>(ENTITY.safetyCase).get(id);
  }

  listSafetyCases(projectKey: string) {
    return allPages<SafetyCaseRecord>((cursor) => {
      const q = kvs.entity<SafetyCaseRecord>(ENTITY.safetyCase).query().index('by-project', { partition: [projectKey] }).sort(Sort.DESC).limit(50);
      return (cursor ? q.cursor(cursor) : q).getMany();
    }, 2);
  }

  async getRaw(key: string) {
    return (await kvs.get<string>(key)) ?? undefined;
  }

  listAudit(entityId: string) {
    return allPages<AuditEvent>((cursor) => {
      const q = kvs.entity<AuditEvent>(ENTITY.audit).query().index('by-entity', { partition: [entityId] }).sort(Sort.DESC).limit(100);
      return (cursor ? q.cursor(cursor) : q).getMany();
    }, 5);
  }

  async readCounter(projectKey: string): Promise<number> {
    return (await kvs.entity<CounterValue>(ENTITY.counter).get(projectKey))?.next ?? 0;
  }

  async ensureCounter(projectKey: string): Promise<void> {
    const entity = kvs.entity<CounterValue>(ENTITY.counter);
    if (await entity.get(projectKey)) return;
    try {
      // FAIL_IF_EXISTS makes concurrent first writes safe: one creates it, the others find it there.
      await entity.set(projectKey, { projectKey, next: 0 }, { keyPolicy: 'FAIL_IF_EXISTS' });
    } catch {
      // Another invocation created it first.
    }
  }

  async commit(tx: Tx): Promise<void> {
    assertTxSize(tx);
    const t = kvs.transact();
    if (tx.counter) {
      t.set<CounterValue>(
        tx.counter.projectKey,
        { projectKey: tx.counter.projectKey, next: tx.counter.next },
        { entityName: ENTITY.counter, conditions: new Filter<CounterValue>().and('next', FilterConditions.equalTo(tx.counter.expected)) },
      );
    }
    for (const p of tx.puts) {
      if (p.entity === RAW) t.set(p.key, p.value);
      else if (p.expectRev !== undefined) {
        t.set<{ rev?: number }>(p.key, clean(p.value) as { rev?: number }, {
          entityName: p.entity,
          conditions: new Filter<{ rev?: number }>().and('rev', FilterConditions.equalTo(p.expectRev)),
        });
      } else t.set(p.key, clean(p.value), { entityName: p.entity });
    }
    try {
      await t.execute();
    } catch (e) {
      // A failed condition means another write got there first: a claimed reference or a newer revision.
      if (isConditional(tx) && isConditionFailure(e)) throw new ConflictError();
      if (e instanceof ForgeKvsAPIError) console.warn('SafetyCase storage error', e.code, e.responseDetails?.status); // codes only, no values
      throw e;
    }
  }
}
