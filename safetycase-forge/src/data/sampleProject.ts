// Synthetic sample project for judges (Requirement 11). "Ward Results" is a fictional app.
// No real names, identifiers or patient data anywhere in this file.

import type { Category } from '../domain/types';
import type { Consequence, Likelihood } from '../domain/riskMatrix';

export interface SampleStory {
  summary: string;
  description: string;
}

export const SAMPLE_STORIES: SampleStory[] = [
  {
    summary: 'Ward Results: show the latest potassium result on the patient banner',
    description:
      'As a ward nurse I want the most recent potassium value on the banner so I can see it without opening the results tab.\n\nThe banner reads from the results cache, which refreshes every 15 minutes.',
  },
  {
    summary: 'Ward Results: send critical result notifications to the responsible clinician',
    description:
      'When the lab flags a result as critical, notify the clinician responsible for the patient on the ward.\n\nNotifications go through the existing message queue.',
  },
  {
    summary: 'Ward Results: calculate eGFR from creatinine in the results view',
    description: 'Show a calculated eGFR next to each creatinine result, using age and sex from the record.',
  },
  {
    summary: 'Ward Results: merge duplicate results after the lab system migration',
    description: 'The old lab feed and the new one both sent some results during cut-over. Deduplicate them by test code and collection time.',
  },
  {
    summary: 'Ward Results: add a dark theme to the settings screen',
    description: 'Let users choose a dark theme for the app. Settings screen only; clinical screens follow later.',
  },
];

type Rating = { consequence: Consequence; likelihood: Likelihood };

export interface SampleHazard {
  storyIndex: number;
  status: 'Draft' | 'Open' | 'Controlled';
  title: string;
  cause: string;
  effect: string;
  harm: string;
  category: Category;
  libraryId: string;
  initial: Rating;
  residual?: Rating;
  controlSummary?: string;
}

export const SAMPLE_HAZARDS: SampleHazard[] = [
  {
    storyIndex: 1,
    status: 'Draft',
    title: 'Critical result notification not delivered',
    cause: 'The message queue drops a notification and nothing retries it.',
    effect: 'The responsible clinician does not learn about a critical result.',
    harm: 'Missed deterioration or delayed treatment.',
    category: 'alerts-notifications',
    libraryId: 'LIB-ALT-01',
    initial: { consequence: 'Catastrophic', likelihood: 'Low' },
  },
  {
    storyIndex: 0,
    status: 'Open',
    title: 'Out-of-date potassium shown as current on the banner',
    cause: 'The banner shows the cached value for up to 15 minutes after a newer result arrives.',
    effect: 'A nurse acts on a stale potassium value.',
    harm: 'Delayed or inappropriate treatment of a high or low potassium.',
    category: 'clinical-data-display',
    libraryId: 'LIB-DSP-01',
    initial: { consequence: 'Major', likelihood: 'Medium' },
  },
  {
    storyIndex: 2,
    status: 'Controlled',
    title: 'eGFR calculated with creatinine in the wrong units',
    cause: 'Some creatinine results arrive in mg/dL while the formula expects µmol/L.',
    effect: 'A wrong eGFR is shown next to the result.',
    harm: 'A renally cleared medicine is dosed incorrectly.',
    category: 'decision-support',
    libraryId: 'LIB-CDS-01',
    initial: { consequence: 'Considerable', likelihood: 'High' },
    residual: { consequence: 'Considerable', likelihood: 'Very low' },
    controlSummary: 'Validate creatinine units before calculating eGFR, and refuse to calculate when units are unknown',
  },
];
