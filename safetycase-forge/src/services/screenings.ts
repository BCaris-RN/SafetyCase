// Clinical safety screen (Requirement 4).

import { matchLibrary, type Match } from '../domain/libraryMatcher';
import { normalizeAnswers, screeningOutcome, yesCategories } from '../domain/screening';
import type { Screening } from '../domain/types';
import { assertIssueKey, type Actor, type Deps } from '../guards/context';
import { AppError, invalid, notFound } from '../guards/errors';
import { guardedWrite } from '../guards/guardedWrite';
import { JiraError, type StoryContext } from '../integrations/jira';
import { ENTITY } from '../storage/db';
import { createHazards, hazardsForIssue } from './hazards';
import { optionalText, phiCheck } from './validate';

async function story(deps: Deps, issueKey: string): Promise<StoryContext> {
  try {
    const s = await deps.jira.getIssue(issueKey);
    if (!s) throw notFound(`Work item ${issueKey}`);
    return s;
  } catch (e) {
    if (e instanceof JiraError) throw new AppError('JIRA', e.message);
    throw e;
  }
}

export async function latestScreening(deps: Deps, issueKey: string): Promise<Screening | undefined> {
  const all = await deps.db.listScreenings(issueKey);
  return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
}

export function suggestionsFor(deps: Deps, s: Screening, ctx: Pick<StoryContext, 'summary' | 'description'>): Match[] {
  const cats = yesCategories(s.answers);
  if (!cats.length) return [];
  return matchLibrary(deps.library, { categories: cats, text: `${ctx.summary}\n${ctx.description}`, limit: 8 });
}

export async function submitScreening(
  deps: Deps,
  actor: Actor,
  rawIssueKey: unknown,
  rawAnswers: unknown,
  rawRationale: unknown,
  acknowledgePhi = false,
): Promise<{ screening: Screening; suggestions: Match[] }> {
  const issueKey = assertIssueKey(rawIssueKey, actor.projectKey);
  const answers = normalizeAnswers(rawAnswers);
  const { rationale } = phiCheck(actor.settings, { rationale: optionalText(rawRationale, 'Rationale') ?? '' }, acknowledgePhi);
  const ctx = await story(deps, issueKey); // proves the user can see the work item

  const screening: Screening = {
    id: deps.newId(),
    projectKey: actor.projectKey,
    issueKey,
    answers,
    outcome: screeningOutcome(answers),
    ...(rationale ? { rationale } : {}), // blank stays absent: Forge rejects empty string attributes
    screener: actor.accountId,
    createdAt: deps.now(),
    hazardIds: [],
  };
  await guardedWrite(deps, actor, 'contributor', 'screen', [
    { put: { entity: ENTITY.screening, key: screening.id, value: screening }, entityType: 'screening', action: 'create' },
  ]);
  return { screening, suggestions: suggestionsFor(deps, screening, ctx) };
}

/** Creates a Draft hazard from a library entry, linked to the story and recorded on the screen (Requirement 4.5). */
export async function createHazardFromLibrary(
  deps: Deps,
  actor: Actor,
  rawIssueKey: unknown,
  rawLibraryId: unknown,
  rawScreeningId?: unknown,
) {
  const issueKey = assertIssueKey(rawIssueKey, actor.projectKey);
  const entry = deps.library.find((e) => e.id === rawLibraryId);
  if (!entry) throw invalid('Unknown hazard library entry.');
  // One live hazard per library entry per work item: a double click or a stale panel can't log the same hazard twice.
  const existing = (await hazardsForIssue(deps, actor, issueKey)).find((h) => h.libraryId === entry.id && h.status !== 'Closed');
  if (existing) throw invalid(`This hazard is already logged for ${issueKey} as ${existing.reference}.`);
  const readScreening = async () => (await deps.db.listScreenings(issueKey)).find((s) => s.id === rawScreeningId);
  if (rawScreeningId !== undefined && !(await readScreening())) throw notFound('That screen');
  const [hazard] = await createHazards(
    deps,
    actor,
    [
      {
        title: entry.title,
        cause: entry.typicalCauses.join('; '),
        effect: entry.typicalEffects.join('; '),
        harm: entry.potentialHarm,
        category: entry.category,
        issueKeys: [issueKey],
        libraryId: entry.id,
      },
    ],
    'library',
    {
      // Re-read on every attempt, so a retry never writes from a stale copy of the screen.
      alsoChange: async (created) => {
        const screening = rawScreeningId === undefined ? undefined : await readScreening();
        if (!screening) return [];
        return [
          {
            put: {
              entity: ENTITY.screening,
              key: screening.id,
              value: { ...screening, hazardIds: [...screening.hazardIds, ...created.map((h) => h.id)] },
            },
            before: screening,
            entityType: 'screening',
            action: 'link-hazard',
          },
        ];
      },
    },
  );
  return hazard;
}

export async function screeningPanel(deps: Deps, actor: Actor, rawIssueKey: unknown) {
  const issueKey = assertIssueKey(rawIssueKey, actor.projectKey);
  const latest = await latestScreening(deps, issueKey);
  let suggestions: Match[] = [];
  if (latest && latest.outcome === 'Clinical impact possible') {
    try {
      suggestions = suggestionsFor(deps, latest, await story(deps, issueKey));
    } catch {
      suggestions = [];
    }
  }
  return { latest, suggestions };
}
