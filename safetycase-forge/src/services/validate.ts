// Input validation for anything that arrives from the UI or an agent. Nothing is trusted.

import { detectPhiInFields } from '../domain/phiDetector';
import { isConsequence, isLikelihood, type Consequence, type Likelihood } from '../domain/riskMatrix';
import { CATEGORIES, type Category, type Settings } from '../domain/types';
import { assertIssueKey } from '../guards/context';
import { AppError, invalid } from '../guards/errors';

export const LIMITS = { title: 200, text: 2000, list: 50 } as const;

export function optionalText(v: unknown, field: string, max: number = LIMITS.text): string | undefined {
  if (v === undefined || v === null) return undefined;
  if (typeof v !== 'string') throw invalid(`${field} must be text.`);
  const t = v.trim();
  if (t.length > max) throw invalid(`${field} must be ${max} characters or fewer.`);
  return t;
}

export function requiredText(v: unknown, field: string, max: number = LIMITS.text): string {
  return optionalText(v, field, max) ?? '';
}

export function category(v: unknown): Category {
  if (typeof v !== 'string' || !(CATEGORIES as readonly string[]).includes(v)) {
    throw invalid(`Category must be one of: ${CATEGORIES.join(', ')}.`);
  }
  return v as Category;
}

export function optionalRatingInput(v: unknown, field: string): { consequence: Consequence; likelihood: Likelihood } | undefined {
  if (v === undefined || v === null) return undefined;
  const r = v as { consequence?: unknown; likelihood?: unknown };
  if (!isConsequence(r.consequence) || !isLikelihood(r.likelihood)) {
    throw invalid(`${field} needs a valid consequence and likelihood.`);
  }
  return { consequence: r.consequence, likelihood: r.likelihood };
}

export function issueKeyList(v: unknown, field = 'Linked work items'): string[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) throw invalid(`${field} must be a list.`);
  if (v.length > LIMITS.list) throw invalid(`${field} can hold at most ${LIMITS.list} items.`);
  return [...new Set(v.map((k) => assertIssueKey(k)))];
}

/**
 * PHI warning (Requirement 12.3). Throws PHI_WARNING listing the field names and pattern kinds, never the values.
 * The user can confirm and save anyway; agents can't.
 */
export function phiCheck(settings: Settings, fields: Record<string, unknown>, acknowledged: boolean): void {
  if (!settings.phiWarningsEnabled || acknowledged) return;
  const found = detectPhiInFields(fields);
  const names = Object.keys(found);
  if (names.length) {
    throw new AppError(
      'PHI_WARNING',
      `This text looks like it may contain patient-identifiable information (${names.join(', ')}). Remove it, or confirm it is not patient data.`,
      found,
    );
  }
}
