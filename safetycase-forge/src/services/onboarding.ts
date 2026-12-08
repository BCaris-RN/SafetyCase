// First-run onboarding (Requirements 3.7–3.8 and 11). Admin-only, checked in the backend.

import { SAMPLE_HAZARDS, SAMPLE_STORIES } from '../data/sampleProject';
import type { Hazard, Settings } from '../domain/types';
import { authorize } from '../guards/authorize';
import type { Actor, Deps } from '../guards/context';
import { AppError, invalid } from '../guards/errors';
import { requireLicensed } from '../guards/authorize';
import { JiraError } from '../integrations/jira';
import { ENTITY } from '../storage/db';
import { createHazards, type HazardDraftInput } from './hazards';

export interface SampleResult {
  storyKeys: string[];
  controlKeys: string[];
  hazards: Hazard[];
}

/**
 * Creates 5 synthetic stories, makes the caller a CSO, and seeds 3 hazards at Draft, Open and Controlled.
 * Jira items are created first (as the user); the settings change and hazards are then written in one transaction.
 */
export async function loadSampleProject(deps: Deps, actor: Actor): Promise<SampleResult> {
  await requireLicensed(deps);
  await authorize(deps, actor, 'admin', 'load-sample-project');
  if (actor.settings.sampleLoadedAt) throw invalid('The sample project is already loaded in this project.');
  const existing = await deps.db.listHazards(actor.projectKey);
  if (existing.length) throw invalid('This project already has hazards. Load the sample into an empty project.');

  const storyKeys: string[] = [];
  const controlKeys: string[] = [];
  try {
    for (const s of SAMPLE_STORIES) storyKeys.push(await deps.jira.createIssue(actor.projectKey, s.summary, s.description, ['Story', 'Task']));
    for (const h of SAMPLE_HAZARDS.filter((x) => x.controlSummary)) {
      const key = await deps.jira.createIssue(actor.projectKey, h.controlSummary!, 'Control for the sample hazard (Ward Results sample project).', ['Task']);
      await deps.jira.linkIssues(key, storyKeys[h.storyIndex]);
      controlKeys.push(key);
    }
  } catch (e) {
    if (e instanceof JiraError) {
      throw new AppError('JIRA', `${e.message}. Created so far: ${[...storyKeys, ...controlKeys].join(', ') || 'nothing'}.`);
    }
    throw e;
  }

  const now = deps.now();
  const before: Settings = actor.settings;
  const settings: Settings = {
    ...before,
    csoAccountIds: before.csoAccountIds.includes(actor.accountId) ? before.csoAccountIds : [...before.csoAccountIds, actor.accountId],
    sampleLoadedAt: now,
  };
  // The caller becomes CSO in the same transaction that seeds approved hazards.
  const cso: Actor = { ...actor, settings, isCso: true };
  let control = 0;
  const inputs: HazardDraftInput[] = SAMPLE_HAZARDS.map((h) => ({
    title: h.title,
    cause: h.cause,
    effect: h.effect,
    harm: h.harm,
    category: h.category,
    libraryId: h.libraryId,
    issueKeys: [storyKeys[h.storyIndex]],
    initial: h.initial,
    residual: h.residual,
    controls: h.controlSummary ? [controlKeys[control++]] : [],
    seedStatus: h.status,
    rationale: 'Sample hazard from the Ward Results demo project.',
  }));
  const hazards = await createHazards(deps, cso, inputs, 'library', {
    requirement: 'admin',
    op: 'load-sample-project',
    alsoChange: () => [
      { put: { entity: ENTITY.settings, key: actor.projectKey, value: settings }, before, entityType: 'settings', action: 'load-sample-project' },
    ],
  });
  return { storyKeys, controlKeys, hazards };
}
