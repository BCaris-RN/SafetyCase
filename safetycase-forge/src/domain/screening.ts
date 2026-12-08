// Clinical safety screen (Requirement 4). Pure.
// [FOUNDER] Question wording is owned by the founder. These drafts must be reviewed before shipping.

import { CATEGORIES, type Category, type ScreeningAnswers, type ScreeningOutcome } from './types';

export const SCREENING_QUESTIONS: Record<Category, string> = {
  'patient-identification':
    'Could this change affect which patient a record, result or action is attached to, or how patients are searched for, matched or displayed?',
  'clinical-data-display':
    'Could this change affect how clinical information (results, observations, allergies, medications, notes) is shown, including its time, units, order or completeness?',
  'orders-medication':
    'Could this change affect ordering, prescribing, dosing, administration records or medication lists?',
  'alerts-notifications':
    'Could this change affect clinical alerts, notifications, tasks or worklists, including whether they are sent, seen, or sent to the right person?',
  'decision-support':
    'Could this change affect a clinical calculation, score, rule, recommendation or AI-generated suggestion?',
  'availability-downtime':
    'Could this change make a clinical function slower, unavailable or inconsistent, including during deployment, outage or offline use?',
  'integration-migration':
    'Could this change affect clinical data sent to or received from another system, or data that is migrated, transformed or deduplicated?',
};

export function emptyAnswers(): ScreeningAnswers {
  return Object.fromEntries(CATEGORIES.map((c) => [c, false])) as ScreeningAnswers;
}

export function normalizeAnswers(input: unknown): ScreeningAnswers {
  const src = (input ?? {}) as Record<string, unknown>;
  return Object.fromEntries(CATEGORIES.map((c) => [c, src[c] === true])) as ScreeningAnswers;
}

export function screeningOutcome(answers: ScreeningAnswers): ScreeningOutcome {
  return CATEGORIES.some((c) => answers[c]) ? 'Clinical impact possible' : 'No clinical impact identified';
}

export function yesCategories(answers: ScreeningAnswers): Category[] {
  return CATEGORIES.filter((c) => answers[c]);
}
