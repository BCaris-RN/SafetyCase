// Shared domain types for SafetyCase. Pure: no Forge imports.

import type { ClinicalRisk, Consequence, Likelihood, RiskMatrix } from './riskMatrix';

export const CATEGORIES = [
  'patient-identification',
  'clinical-data-display',
  'orders-medication',
  'alerts-notifications',
  'decision-support',
  'availability-downtime',
  'integration-migration',
] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABELS: Record<Category, string> = {
  'patient-identification': 'Patient identification',
  'clinical-data-display': 'Display of clinical data',
  'orders-medication': 'Orders and medication',
  'alerts-notifications': 'Alerts and notifications',
  'decision-support': 'Decision support and calculations',
  'availability-downtime': 'Availability and downtime',
  'integration-migration': 'Integration and data migration',
};

export const HAZARD_STATUSES = ['Draft', 'Open', 'Controlled', 'Accepted', 'Closed'] as const;
export type HazardStatus = (typeof HAZARD_STATUSES)[number];

export type HazardSource = 'manual' | 'library' | 'agent';
export type ClosedReason = 'rejected' | 'resolved' | 'not-applicable';
export type Role = 'Contributor' | 'CSO' | 'Admin';

export interface RiskRating {
  consequence: Consequence;
  likelihood: Likelihood;
  rating: ClinicalRisk;
}

export interface Hazard {
  id: string;
  projectKey: string;
  reference: string; // HAZ-001
  title: string;
  cause: string;
  effect: string;
  harm: string;
  category: Category;
  owner: string; // account ID
  status: HazardStatus;
  source: HazardSource;
  closedReason?: ClosedReason;
  issueKeys: string[];
  controls: string[]; // Jira work item keys
  initial?: RiskRating;
  residual?: RiskRating;
  suggestedInitial?: { consequence: Consequence; likelihood: Likelihood }; // from the agent; never trusted as a rating
  rationale?: string;
  libraryId?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  approvedBy?: string;
  approvedAt?: string;
  /** Write revision. Every update is conditional on it, so a stale write can't overwrite a newer one. */
  rev?: number;
}

export type ScreeningAnswers = Record<Category, boolean>;
export type ScreeningOutcome = 'No clinical impact identified' | 'Clinical impact possible';

export interface Screening {
  id: string;
  projectKey: string;
  issueKey: string;
  answers: ScreeningAnswers;
  outcome: ScreeningOutcome;
  rationale?: string;
  screener: string;
  createdAt: string;
  hazardIds: string[];
  rev?: number;
}

export interface SafetyCaseRecord {
  id: string;
  projectKey: string;
  version: number;
  generatedAt: string;
  generatedBy: string;
  status: 'Generated' | 'Signed';
  /** Number of snapshot chunks holding the report and hazard snapshot (Requirement 10.2). */
  chunkCount: number;
  hazardCount: number;
  openHighRiskCount: number;
  signedBy?: string;
  signedAt?: string;
  confluencePageId?: string;
  rev?: number;
}

export interface AuditEvent {
  id: string;
  projectKey: string;
  entityType: 'hazard' | 'screening' | 'settings' | 'safety-case' | 'access';
  entityId: string;
  action: string;
  actor: string;
  timestamp: string;
  diff: Record<string, { before: unknown; after: unknown }>;
}

export interface Settings {
  projectKey: string;
  csoAccountIds: string[];
  inScopeWorkTypes: string[];
  customMatrix?: RiskMatrix;
  validatorEnabled: boolean;
  phiWarningsEnabled: boolean;
  sampleLoadedAt?: string;
  rev?: number;
}

export interface LibraryEntry {
  id: string;
  category: Category;
  title: string;
  typicalCauses: string[];
  typicalEffects: string[];
  potentialHarm: string;
  suggestedControls: string[];
  keywords: string[];
}

export const defaultSettings = (projectKey: string): Settings => ({
  projectKey,
  csoAccountIds: [],
  inScopeWorkTypes: [],
  validatorEnabled: false,
  phiWarningsEnabled: true,
});
