// Who is calling, for which project, and the services a backend operation can use.

import type { LicenceState } from '../domain/licence';
import { defaultSettings, type LibraryEntry, type Role, type Settings } from '../domain/types';
import type { JiraPort } from '../integrations/jira';
import type { Db } from '../storage/db';
import { invalid } from './errors';

export interface Deps {
  db: Db;
  jira: JiraPort;
  now(): string;
  newId(): string;
  licence(): Promise<LicenceState>;
  library: readonly LibraryEntry[];
}

export interface Actor {
  accountId: string;
  projectKey: string;
  settings: Settings;
  isCso: boolean;
  /** Filled in the first time an admin check runs during this invocation. */
  adminChecked?: boolean;
}

export const PROJECT_KEY = /^[A-Z][A-Z0-9_]{0,49}$/;
export const ISSUE_KEY = /^[A-Z][A-Z0-9_]{0,49}-[1-9]\d{0,9}$/;
export const ACCOUNT_ID = /^[A-Za-z0-9:_-]{1,128}$/;

export function assertProjectKey(v: unknown): string {
  if (typeof v !== 'string' || !PROJECT_KEY.test(v)) throw invalid('A valid Jira project key is required.');
  return v;
}

export function assertIssueKey(v: unknown, projectKey?: string): string {
  if (typeof v !== 'string' || !ISSUE_KEY.test(v)) throw invalid('A valid Jira work item key is required, like WARD-12.');
  if (projectKey && !v.startsWith(`${projectKey}-`)) throw invalid(`${v} is not in project ${projectKey}.`);
  return v;
}

export async function loadSettings(deps: Deps, projectKey: string): Promise<Settings> {
  return (await deps.db.getSettings(projectKey)) ?? defaultSettings(projectKey);
}

export async function loadActor(deps: Deps, accountId: unknown, projectKey: unknown): Promise<Actor> {
  if (typeof accountId !== 'string' || !ACCOUNT_ID.test(accountId)) throw invalid('No signed-in user. Sign in to Jira and try again.');
  const key = assertProjectKey(projectKey);
  const settings = await loadSettings(deps, key);
  return { accountId, projectKey: key, settings, isCso: settings.csoAccountIds.includes(accountId) };
}

export const roleOf = (actor: Actor): Role => (actor.isCso ? 'CSO' : 'Contributor');
