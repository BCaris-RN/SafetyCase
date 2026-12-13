// PHI pattern detector (Requirement 12.3–12.4). Pure.
// Returns only the KINDS of pattern found, never the matched value, so callers cannot log or store it.

export type PhiKind = 'nhs-number' | 'mrn' | 'date-of-birth' | 'ssn' | 'email' | 'phone';

const PATTERNS: Array<[PhiKind, RegExp]> = [
  // NHS number: 10 digits, often grouped 3-3-4
  ['nhs-number', /\b\d{3}[ -]?\d{3}[ -]?\d{4}\b/],
  // MRN-like: "MRN" label followed by an identifier
  ['mrn', /\b(?:MRN|medical record (?:number|no\.?))\s*[:#]?\s*[A-Z0-9-]{4,}\b/i],
  // Date of birth: a DOB label, or a full date near "born"
  ['date-of-birth', /\b(?:DOB|date of birth|born(?: on)?)\s*[:#]?\s*\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4}\b/i],
  ['ssn', /\b\d{3}-\d{2}-\d{4}\b/],
  ['email', /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/],
  ['phone', /(?:\+?\d{1,3}[ -]?)?\(?\d{3}\)?[ -]\d{3}[ -]\d{4}\b/],
];

export function detectPhiPatterns(text: string): PhiKind[] {
  if (!text) return [];
  const found = new Set<PhiKind>();
  for (const [kind, re] of PATTERNS) if (re.test(text)) found.add(kind);
  return [...found];
}

export const REDACTED = '[removed]';

/** Replaces every match with "[removed]". Used when a user saves after a warning, so the value is never stored. */
export function redactPhi(text: string): string {
  let out = text;
  for (const [, re] of PATTERNS) out = out.replace(new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`), REDACTED);
  return out;
}

export function detectPhiInFields(fields: Record<string, unknown>): Record<string, PhiKind[]> {
  const out: Record<string, PhiKind[]> = {};
  for (const [name, value] of Object.entries(fields)) {
    if (typeof value !== 'string') continue;
    const kinds = detectPhiPatterns(value);
    if (kinds.length) out[name] = kinds;
  }
  return out;
}
