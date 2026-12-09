// Storage port. Business logic talks to this interface; KvsDb implements it on Forge storage,
// and tests use an in-memory version. Every write goes through commit(), which is one transaction.

import type { AuditEvent, Hazard, SafetyCaseRecord, Screening, Settings } from '../domain/types';

export const ENTITY = {
  hazard: 'hazard',
  screening: 'screening',
  safetyCase: 'safety-case',
  audit: 'audit-event',
  settings: 'settings',
  counter: 'hazard-counter',
} as const;
export type EntityName = (typeof ENTITY)[keyof typeof ENTITY];

/** Plain key-value records (not custom entities), used for safety case snapshot chunks. */
export const RAW = 'raw' as const;

export type Put = (
  | { entity: typeof ENTITY.hazard; key: string; value: Hazard }
  | { entity: typeof ENTITY.screening; key: string; value: Screening }
  | { entity: typeof ENTITY.safetyCase; key: string; value: SafetyCaseRecord }
  | { entity: typeof ENTITY.audit; key: string; value: AuditEvent }
  | { entity: typeof ENTITY.settings; key: string; value: Settings }
  | { entity: typeof RAW; key: string; value: string }
) & {
  /** When set, the write only succeeds if the stored record's `rev` still equals this value. */
  expectRev?: number;
};

export interface CounterClaim {
  projectKey: string;
  expected: number; // value read before the write
  next: number; // value to store
}

export interface Tx {
  puts: Put[];
  counter?: CounterClaim; // condition: counter still equals `expected`
}

/** Forge transactions allow at most 25 operations. */
export const MAX_TX_OPS = 25;
/** Stay well under the 240 KiB value limit. */
export const MAX_CHUNK_CHARS = 50_000; // 4-byte characters at most: 200 KB, under the 240 KiB value limit

export class ConflictError extends Error {
  constructor(message = 'Someone else changed this at the same time. Try again.') {
    super(message);
    this.name = 'ConflictError';
  }
}

export interface Db {
  getHazard(id: string): Promise<Hazard | undefined>;
  listHazards(projectKey: string): Promise<Hazard[]>;
  getSettings(projectKey: string): Promise<Settings | undefined>;
  listScreenings(issueKey: string): Promise<Screening[]>;
  getSafetyCase(id: string): Promise<SafetyCaseRecord | undefined>;
  listSafetyCases(projectKey: string): Promise<SafetyCaseRecord[]>;
  getRaw(key: string): Promise<string | undefined>;
  listAudit(entityId: string): Promise<AuditEvent[]>;
  /** Current counter value for HAZ references (0 if none yet). Read only: never writes. */
  readCounter(projectKey: string): Promise<number>;
  /** Creates the project's counter at 0 if it doesn't exist. Called only by guardedWrite, after authorization. */
  ensureCounter(projectKey: string): Promise<void>;
  /** Writes everything atomically. Throws ConflictError if the counter claim or any expectRev no longer holds. */
  commit(tx: Tx): Promise<void>;
}

export const isConditional = (tx: Tx) => Boolean(tx.counter) || tx.puts.some((p) => p.expectRev !== undefined);

export function assertTxSize(tx: Tx): void {
  const ops = tx.puts.length + (tx.counter ? 1 : 0);
  if (ops > MAX_TX_OPS) throw new Error(`Transaction has ${ops} operations; the limit is ${MAX_TX_OPS}.`);
}

export const chunkKey = (safetyCaseId: string, i: number) => `safety-case-snapshot:${safetyCaseId}:${i}`;

export function splitChunks(text: string, size = MAX_CHUNK_CHARS): string[] {
  const out: string[] = [];
  for (let i = 0; i < text.length; i += size) out.push(text.slice(i, i + size));
  return out.length ? out : [''];
}
