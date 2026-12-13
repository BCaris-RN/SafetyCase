// Backend for the UI Kit screens. The project and work item always come from the Forge context of the module that
// called, never from the payload, so a user can't point an operation at another project.

import Resolver from '@forge/resolver';
import { CONSEQUENCES, LIKELIHOODS, RISK_LABELS, DEFAULT_MATRIX } from '../domain/riskMatrix';
import { heatGrid, unratedCount } from '../domain/heatGrid';
import { SCREENING_QUESTIONS } from '../domain/screening';
import { CATEGORIES, CATEGORY_LABELS } from '../domain/types';
import { LIBRARY_STATUS } from '../data/library';
import { isAdmin } from '../guards/authorize';
import { loadActor, type Actor, type Deps } from '../guards/context';
import { AppError } from '../guards/errors';
import { forgeDeps } from '../integrations/forgeDeps';
import * as hazards from '../services/hazards';
import * as onboarding from '../services/onboarding';
import * as safetyCases from '../services/safetyCases';
import * as screenings from '../services/screenings';
import * as settings from '../services/settings';

export type Result<T> = { ok: true; data: T } | { ok: false; code: string; error: string; details?: unknown };

interface ForgeContext {
  accountId?: string;
  extension?: { project?: { key?: string }; issue?: { key?: string } };
}

type Payload = Record<string, unknown>;
type Handler = (deps: Deps, actor: Actor, payload: Payload, ctx: { issueKey?: string }) => Promise<unknown>;

let depsFactory: () => Deps = forgeDeps;
/** Tests swap the Forge services for fakes. */
export const setDepsFactory = (f: () => Deps) => {
  depsFactory = f;
};

export async function run(handler: Handler, payload: unknown, context: ForgeContext): Promise<Result<unknown>> {
  try {
    const deps = depsFactory();
    const actor = await loadActor(deps, context.accountId, context.extension?.project?.key);
    const data = await handler(deps, actor, (payload ?? {}) as Payload, { issueKey: context.extension?.issue?.key });
    return { ok: true, data };
  } catch (e) {
    if (e instanceof AppError) return { ok: false, code: e.code, error: e.message, details: e.details };
    console.error('SafetyCase resolver error', e instanceof Error ? e.name : 'unknown'); // no payload or message: may hold user text
    return { ok: false, code: 'INTERNAL', error: 'Something went wrong. Try again, and tell your admin if it keeps happening.' };
  }
}

export const HANDLERS: Record<string, Handler> = {
  // Shared
  bootstrap: async (deps, actor) => {
    const lic = await deps.licence();
    return {
      projectKey: actor.projectKey,
      accountId: actor.accountId,
      isCso: actor.isCso,
      isAdmin: await isAdmin(deps, actor),
      licence: lic,
      settings: actor.settings,
      reference: {
        categories: CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABELS[c] })),
        consequences: CONSEQUENCES,
        likelihoods: LIKELIHOODS,
        riskLabels: RISK_LABELS,
        matrix: actor.settings.customMatrix ?? DEFAULT_MATRIX,
        questions: SCREENING_QUESTIONS,
        libraryStatus: LIBRARY_STATUS,
      },
    };
  },

  // Hazard Log
  hazardLog: async (deps, actor) => {
    const list = await hazards.listHazards(deps, actor);
    return {
      hazards: list,
      grids: { initial: heatGrid(list, 'initial'), residual: heatGrid(list, 'residual') },
      unrated: { initial: unratedCount(list, 'initial'), residual: unratedCount(list, 'residual') },
    };
  },
  hazardDetail: (deps, actor, p) => hazards.hazardDetail(deps, actor, p.id),
  createHazard: (deps, actor, p) => hazards.createHazard(deps, actor, p.hazard, p.acknowledgePhi === true),
  updateHazard: (deps, actor, p) => hazards.updateHazard(deps, actor, p.id, p.patch, p.acknowledgePhi === true),
  transitionHazard: (deps, actor, p) => hazards.transitionHazard(deps, actor, p.id, p.to, p.closedReason),
  addControl: (deps, actor, p) => hazards.addControl(deps, actor, p.id, p.control),

  // Onboarding
  loadSampleProject: (deps, actor) => onboarding.loadSampleProject(deps, actor),
  makeMeCso: (deps, actor) => settings.makeMeCso(deps, actor),

  // Safety case
  listSafetyCases: (deps, actor) => safetyCases.listSafetyCases(deps, actor),
  generateSafetyCase: (deps, actor) => safetyCases.generateSafetyCase(deps, actor),
  safetyCaseMarkdown: (deps, actor, p) => safetyCases.safetyCaseMarkdown(deps, actor, p.id),
  signSafetyCase: (deps, actor, p) => safetyCases.signSafetyCase(deps, actor, p.id),

  // Settings
  updateSettings: (deps, actor, p) => settings.updateSettings(deps, actor, p.settings),
  setCustomMatrix: (deps, actor, p) => settings.setCustomMatrix(deps, actor, p.matrix),

  // Issue panel
  screeningPanel: async (deps, actor, _p, ctx) => {
    const panel = await screenings.screeningPanel(deps, actor, ctx.issueKey);
    return { ...panel, hazards: await hazards.hazardsForIssue(deps, actor, ctx.issueKey!) };
  },
  submitScreening: (deps, actor, p, ctx) => screenings.submitScreening(deps, actor, ctx.issueKey, p.answers, p.rationale, p.acknowledgePhi === true),
  createHazardFromLibrary: (deps, actor, p, ctx) => screenings.createHazardFromLibrary(deps, actor, ctx.issueKey, p.libraryId, p.screeningId),
  createHazardForIssue: (deps, actor, p, ctx) => {
    const h = (p.hazard ?? {}) as Record<string, unknown>;
    return hazards.createHazard(deps, actor, { ...h, issueKeys: [ctx.issueKey] }, p.acknowledgePhi === true);
  },
};

const resolver = new Resolver();
for (const [name, handler] of Object.entries(HANDLERS)) {
  resolver.define(name, (req) => run(handler, req.payload, req.context as ForgeContext));
}

export const handler = resolver.getDefinitions();
