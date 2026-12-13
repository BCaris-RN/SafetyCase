import { describe, expect, it } from 'vitest';
import { ForgeKvsAPIError } from '@forge/kvs';
import { clean, isConditionFailure } from '../../src/storage/kvsDb';
import { assertTxSize, chunkKey, splitChunks } from '../../src/storage/db';

const apiError = (code: string, status: number) =>
  new ForgeKvsAPIError({ status, statusText: 'x' }, { code, message: 'x' });

describe('storage helpers', () => {
  it('treats condition and conflict failures as retryable, and nothing else', () => {
    expect(isConditionFailure(apiError('CONDITION_CHECK_FAILED', 400))).toBe(true);
    expect(isConditionFailure(apiError('SOMETHING', 409))).toBe(true);
    expect(isConditionFailure(apiError('INVALID_ENTITY_VALUE', 400))).toBe(false);
    expect(isConditionFailure(new Error('CONDITION'))).toBe(false);
  });

  it('drops blank and undefined attributes before storage', () => {
    expect(clean({ a: '', b: 'x', c: undefined, d: [''], e: 0, f: false })).toEqual({ b: 'x', d: [''], e: 0, f: false });
  });

  it('refuses transactions over 25 operations', () => {
    const puts = Array.from({ length: 25 }, (_, i) => ({ entity: 'raw' as const, key: `k${i}`, value: 'v' }));
    expect(() => assertTxSize({ puts })).not.toThrow();
    expect(() => assertTxSize({ puts, counter: { projectKey: 'WARD', expected: 0, next: 1 } })).toThrow(/limit is 25/);
  });

  it('splits and rejoins snapshots exactly', () => {
    const text = 'é'.repeat(100_001);
    const parts = splitChunks(text);
    expect(parts).toHaveLength(3);
    expect(parts.join('')).toBe(text);
    expect(splitChunks('')).toEqual(['']);
    expect(chunkKey('abc', 2)).toBe('safety-case-snapshot:abc:2');
  });
});
