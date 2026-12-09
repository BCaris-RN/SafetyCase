// Field-level diff for audit events (Requirement 8.1). Pure.

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function fieldDiff(
  before: Record<string, unknown> | undefined,
  after: Record<string, unknown>,
  ignore: readonly string[] = ['updatedAt', 'rev'],
): Record<string, { before: unknown; after: unknown }> {
  const out: Record<string, { before: unknown; after: unknown }> = {};
  const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after)]);
  for (const k of keys) {
    if (ignore.includes(k)) continue;
    const b = before?.[k];
    const a = after[k];
    if (!same(b, a)) out[k] = { before: b ?? null, after: a ?? null };
  }
  return out;
}

export const hasChanges = (d: Record<string, unknown>) => Object.keys(d).length > 0;
