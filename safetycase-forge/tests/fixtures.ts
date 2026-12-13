// Synthetic fixtures only. No patient data.
import type { Hazard, LibraryEntry } from '../src/domain/types';

export const hazard = (over: Partial<Hazard> = {}): Hazard => ({
  id: 'h1',
  projectKey: 'WARD',
  reference: 'HAZ-001',
  title: 'Out-of-date result shown as current',
  cause: 'Cached value displayed after a newer result arrives',
  effect: 'Clinician sees a stale value',
  harm: 'Delayed treatment',
  category: 'clinical-data-display',
  owner: 'acc-owner',
  status: 'Draft',
  source: 'manual',
  issueKeys: ['WARD-1'],
  controls: [],
  createdBy: 'acc-pm',
  createdAt: '2026-12-08T00:00:00.000Z',
  updatedAt: '2026-12-08T00:00:00.000Z',
  ...over,
});

export const library: LibraryEntry[] = [
  {
    id: 'LIB-DSP-01',
    category: 'clinical-data-display',
    title: 'Out-of-date result shown as current',
    typicalCauses: ['Caching'],
    typicalEffects: ['Stale value'],
    potentialHarm: 'Delayed treatment',
    suggestedControls: ['Show result time'],
    keywords: ['result', 'banner', 'cache', 'latest'],
  },
  {
    id: 'LIB-PID-01',
    category: 'patient-identification',
    title: 'Wrong patient record displayed',
    typicalCauses: ['Search match'],
    typicalEffects: ['Wrong record'],
    potentialHarm: 'Wrong treatment',
    suggestedControls: ['Two identifiers'],
    keywords: ['search', 'patient', 'banner', 'match'],
  },
  {
    id: 'LIB-ALT-01',
    category: 'alerts-notifications',
    title: 'Critical result notification not delivered',
    typicalCauses: ['Queue failure'],
    typicalEffects: ['No alert'],
    potentialHarm: 'Missed deterioration',
    suggestedControls: ['Delivery receipts'],
    keywords: ['notification', 'alert', 'critical result'],
  },
];
