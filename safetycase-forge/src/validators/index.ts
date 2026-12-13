// Workflow validator "SafetyCase: screened before Done" (Requirement 17).
// Admins add it to the Done transition in the workflow editor; the project's settings turn it on.
// It reads only: app storage, and three metadata fields from Jira. It never writes.

import { decideValidation, CHECK_FAILED_MESSAGE, type ValidatorResult } from '../domain/validator';
import type { LicenceState } from '../domain/licence';
import { ISSUE_KEY } from '../guards/context';
import { forgeLicence } from '../integrations/forgeDeps';
import { ForgeJiraApp, type JiraAppPort } from '../integrations/jiraApp';
import type { Db } from '../storage/db';
import { KvsDb } from '../storage/kvsDb';

export interface ValidatorEvent {
  issue?: { key?: string };
  transition?: { to?: { id?: string } };
}

export interface ValidatorDeps {
  db: Db;
  jiraApp: JiraAppPort;
  licence(): Promise<LicenceState>;
}

let depsFactory: () => ValidatorDeps = () => ({ db: new KvsDb(), jiraApp: new ForgeJiraApp(), licence: forgeLicence });
/** Tests swap in fakes. */
export const setValidatorDepsFactory = (f: () => ValidatorDeps) => {
  depsFactory = f;
};

const allow: ValidatorResult = { result: true };

export async function screenedBeforeDone(event: ValidatorEvent): Promise<ValidatorResult> {
  const issueKey = event?.issue?.key;
  const toId = event?.transition?.to?.id;
  if (typeof issueKey !== 'string' || !ISSUE_KEY.test(issueKey) || !toId) return allow;
  const deps = depsFactory();
  const projectKey = issueKey.slice(0, issueKey.lastIndexOf('-'));

  // Until we know the gate is on, an error lets the transition through: a storage hiccup must not block every
  // project's workflow. Once the gate is known to be on, an error blocks with a "try again" message instead.
  let enabled = false;
  let inScopeWorkTypes: string[] = [];
  try {
    if (!(await deps.licence()).licensed) return allow; // a read-only app doesn't gate anyone's workflow
    const settings = await deps.db.getSettings(projectKey);
    enabled = settings?.validatorEnabled === true;
    inScopeWorkTypes = settings?.inScopeWorkTypes ?? [];
  } catch (e) {
    console.warn('SafetyCase validator: settings unavailable', e instanceof Error ? e.name : 'unknown');
    return allow;
  }
  if (!enabled) return allow;

  try {
    const [targetCategory, meta, screens] = await Promise.all([
      deps.jiraApp.getStatusCategory(String(toId)),
      deps.jiraApp.getIssueMeta(issueKey),
      deps.db.listScreenings(issueKey),
    ]);
    return decideValidation({ enabled, inScopeWorkTypes, issueType: meta.issueType, targetCategory, hasScreen: screens.length > 0 });
  } catch (e) {
    console.warn('SafetyCase validator: check failed', e instanceof Error ? e.name : 'unknown');
    return { result: false, errorMessage: CHECK_FAILED_MESSAGE };
  }
}
