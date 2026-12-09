// Rovo actions for the "Clinical Safety Screener" agent (Requirement 9).
// The agent can read and propose Drafts. There is deliberately no action that approves, accepts, rejects, signs or deletes.
// The user always comes from the platform's context argument; nothing in the inputs can change who is acting.

import { matchLibrary } from '../domain/libraryMatcher';
import { detectPhiInFields, detectPhiPatterns } from '../domain/phiDetector';
import { isConsequence, isLikelihood } from '../domain/riskMatrix';
import { CATEGORIES, HAZARD_STATUSES, type Category, type HazardStatus } from '../domain/types';
import { assertIssueKey, assertProjectKey, loadActor, type Deps } from '../guards/context';
import { AppError, invalid } from '../guards/errors';
import { forgeDeps } from '../integrations/forgeDeps';
import { JiraError } from '../integrations/jira';
import { createHazards, listHazards } from '../services/hazards';
import { latestScreening } from '../services/screenings';
import { LIMITS, optionalText, requiredText } from '../services/validate';

type Inputs = Record<string, unknown> & { context?: { jira?: { issueKey?: string; projectKey?: string } } };
/** Second argument to a Forge function. The user is context.principal.accountId (Forge function arguments reference). */
interface ActionContext {
  principal?: { accountId?: string };
  accountId?: string;
}
const userOf = (c?: ActionContext) => c?.principal?.accountId ?? c?.accountId;

let depsFactory: () => Deps = forgeDeps;
export const setActionDepsFactory = (f: () => Deps) => {
  depsFactory = f;
};

async function guarded(fn: (deps: Deps) => Promise<unknown>): Promise<unknown> {
  try {
    return await fn(depsFactory());
  } catch (e) {
    if (e instanceof AppError) return { error: e.message };
    if (e instanceof JiraError) return { error: e.message };
    console.error('SafetyCase action error', e instanceof Error ? e.name : 'unknown');
    return { error: 'The action failed. Try again.' };
  }
}

const issueFrom = (p: Inputs) => p.issueKey ?? p.context?.jira?.issueKey;

/** GET. Story summary, description and work type, plus the latest screen. Flags possible PHI so the agent stops. */
export function getStoryContext(payload: Inputs, context: ActionContext) {
  return guarded(async (deps) => {
    const requested = assertIssueKey(issueFrom(payload));
    const story = await deps.jira.getIssue(requested); // as the user: they only see what Jira lets them see
    if (!story) throw invalid(`Work item ${requested} was not found, or you can't see it.`);
    // Jira still resolves a moved work item's old key, so the project and key come from Jira's answer.
    const issueKey = assertIssueKey(story.key, story.projectKey);
    const actor = await loadActor(deps, userOf(context), story.projectKey);
    const phi = detectPhiPatterns(`${story.summary}\n${story.description}`);
    if (phi.length) {
      return {
        issueKey,
        phiWarning: `STOP: this work item's text may contain patient-identifiable information (${phi.join(', ')}). Ask the user to remove it before screening. Do not repeat the text.`,
      };
    }
    const screen = await latestScreening(deps, issueKey);
    return {
      issueKey,
      projectKey: actor.projectKey,
      workType: story.issueType,
      summary: story.summary,
      description: story.description.slice(0, 6000),
      latestScreen: screen ? { outcome: screen.outcome, createdAt: screen.createdAt, answers: screen.answers } : null,
    };
  });
}

/** GET. Ranked hazard library entries. */
export function searchHazardLibrary(payload: Inputs) {
  return guarded(async (deps) => {
    const query = optionalText(payload.query, 'Query', 1000) ?? '';
    const cat = payload.category;
    if (cat !== undefined && cat !== '' && !(CATEGORIES as readonly string[]).includes(String(cat))) {
      throw invalid(`category must be one of: ${CATEGORIES.join(', ')}`);
    }
    const categories = cat ? [cat as Category] : [];
    const matches = matchLibrary(deps.library, { categories, text: query, limit: 8 });
    return {
      note: 'Library entries are starting points for the CSO, not findings.',
      entries: matches.map((m) => ({ ...m.entry, categoryMatch: m.categoryMatch, keywordHits: m.keywordHits })),
    };
  });
}

/** GET. Hazards in a project with their ratings. */
export function listProjectHazards(payload: Inputs, context: ActionContext) {
  return guarded(async (deps) => {
    const projectKey = assertProjectKey(payload.projectKey ?? payload.context?.jira?.projectKey);
    const actor = await loadActor(deps, userOf(context), projectKey);
    // Hazards are read with app rights, so check the user can see the project first.
    if (!(await deps.jira.canSeeProject(projectKey))) throw invalid(`Project ${projectKey} was not found, or you can't see it.`);
    const status = payload.status;
    if (status !== undefined && status !== '' && !(HAZARD_STATUSES as readonly string[]).includes(String(status))) {
      throw invalid(`status must be one of: ${HAZARD_STATUSES.join(', ')}`);
    }
    const list = await listHazards(deps, actor, status ? { status: status as HazardStatus } : {});
    return list.slice(0, 100).map((h) => ({
      reference: h.reference,
      title: h.title,
      status: h.status,
      category: h.category,
      initialRisk: h.initial?.rating ?? null,
      residualRisk: h.residual?.rating ?? null,
      linkedWork: h.issueKeys,
    }));
  });
}

/** CREATE. A Draft hazard, source "agent", with the agent's rationale. Never sets a rating: only a suggestion. */
export function proposeDraftHazard(payload: Inputs, context: ActionContext) {
  return guarded(async (deps) => {
    // Forge allows at most 10 inputs per action, so the project comes from the work item. Jira still resolves a
    // moved work item's old key, so the project and current key come from Jira's answer, not from the key's text.
    const requested = assertIssueKey(issueFrom(payload));
    const story = await deps.jira.getIssue(requested);
    if (!story) throw invalid(`Work item ${requested} was not found, or you can't see it.`);
    const projectKey = assertProjectKey(story.projectKey);
    const issueKey = assertIssueKey(story.key, projectKey);
    if (payload.projectKey !== undefined && payload.projectKey !== projectKey) throw invalid(`${issueKey} is not in project ${String(payload.projectKey)}.`);
    const actor = await loadActor(deps, userOf(context), projectKey);

    const entry = payload.libraryId ? deps.library.find((e) => e.id === payload.libraryId) : undefined;
    if (payload.libraryId && !entry) throw invalid(`Unknown libraryId ${String(payload.libraryId)}.`);
    const rawCategory = payload.category ?? entry?.category;
    if (!rawCategory || !(CATEGORIES as readonly string[]).includes(String(rawCategory))) {
      throw invalid(`Give a category (one of: ${CATEGORIES.join(', ')}) or a libraryId.`);
    }
    const fields = {
      title: requiredText(payload.title, 'title', LIMITS.title),
      cause: requiredText(payload.cause, 'cause'),
      effect: requiredText(payload.effect, 'effect'),
      harm: requiredText(payload.harm, 'harm'),
      rationale: requiredText(payload.rationale, 'rationale'),
    };
    const empty = Object.entries(fields).filter(([, v]) => !v).map(([k]) => k);
    if (empty.length) throw invalid(`Missing: ${empty.join(', ')}.`);
    if (Object.keys(detectPhiInFields(fields)).length) {
      throw invalid('The proposal looks like it contains patient-identifiable information. Remove it and try again.');
    }
    const c = payload.suggestedConsequence;
    const l = payload.suggestedLikelihood;
    const suggestedInitial = isConsequence(c) && isLikelihood(l) ? { consequence: c, likelihood: l } : undefined;

    const [h] = await createHazards(
      deps,
      actor,
      [{ ...fields, category: rawCategory as Category, issueKeys: [issueKey], libraryId: entry?.id, suggestedInitial }],
      'agent',
      { op: 'agent-propose' },
    );
    return {
      created: h.reference,
      status: h.status,
      message: `Proposed ${h.reference} as a Draft for CSO review in the Hazard Log. It is not approved, and its risk is not rated until a person sets it.`,
    };
  });
}
