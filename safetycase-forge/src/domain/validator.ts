// Workflow validator decision (Requirement 17). Pure.

export interface ValidatorInput {
  enabled: boolean;
  /** Work types the project put in scope. Empty means every work type is in scope. */
  inScopeWorkTypes: readonly string[];
  issueType: string;
  /** Jira status category key of the target status: "new", "indeterminate" or "done". */
  targetCategory: string;
  hasScreen: boolean;
}

export type ValidatorResult = { result: true } | { result: false; errorMessage: string };

export const SCREEN_MISSING_MESSAGE =
  'This work item needs a clinical safety screen before it can move to Done. Open the "Clinical safety screen" panel on this work item, answer the questions and click "Save screening", then try again.';

export const CHECK_FAILED_MESSAGE =
  'SafetyCase could not check this work item for a clinical safety screen. Try again in a minute. If it keeps happening, ask a project admin.';

export const isInScope = (types: readonly string[], issueType: string) =>
  types.length === 0 || types.some((t) => t.trim().toLowerCase() === issueType.trim().toLowerCase());

export function decideValidation(i: ValidatorInput): ValidatorResult {
  if (!i.enabled) return { result: true };
  if (i.targetCategory !== 'done') return { result: true };
  if (!isInScope(i.inScopeWorkTypes, i.issueType)) return { result: true };
  return i.hasScreen ? { result: true } : { result: false, errorMessage: SCREEN_MISSING_MESSAGE };
}
