// Jira REST adapter. Every call runs as the invoking user, so people only see and change
// what their own Jira permissions allow (Requirement 15.4).

import api, { route } from '@forge/api';

export interface StoryContext {
  key: string;
  projectKey: string;
  summary: string;
  description: string;
  issueType: string;
}

export interface JiraPort {
  canAdministerProject(projectKey: string): Promise<boolean>;
  /** True when the user can browse the project. App storage is read with app rights, so callers check this first. */
  canSeeProject(projectKey: string): Promise<boolean>;
  getIssue(issueKey: string): Promise<StoryContext | undefined>;
  getProjectName(projectKey: string): Promise<string>;
  /** The user's display name, or the account ID when Jira won't say. */
  getUserDisplayName(accountId: string): Promise<string>;
  /** Creates a work item, preferring the first available type from `preferredTypes`. Returns its key. */
  createIssue(projectKey: string, summary: string, description: string, preferredTypes: string[]): Promise<string>;
  linkIssues(fromKey: string, toKey: string): Promise<void>;
}

export class JiraError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = 'JiraError';
  }
}

type AdfNode = { type?: string; text?: string; content?: AdfNode[] };

/** Flattens Atlassian Document Format to plain text. */
export function adfToText(node: unknown): string {
  if (!node || typeof node !== 'object') return typeof node === 'string' ? node : '';
  const n = node as AdfNode;
  const inner = (n.content ?? []).map(adfToText).join(n.type === 'doc' || n.type === 'bulletList' || n.type === 'orderedList' ? '\n' : '');
  if (n.type === 'text') return n.text ?? '';
  if (n.type === 'paragraph' || n.type === 'heading' || n.type === 'listItem') return `${inner}\n`;
  return inner;
}

export const textToAdf = (text: string) => ({
  type: 'doc',
  version: 1,
  content: text.split(/\n{2,}/).map((p) => ({ type: 'paragraph', content: p ? [{ type: 'text', text: p }] : [] })),
});

async function failIfBad(res: { ok: boolean; status: number; text(): Promise<string> }, what: string) {
  if (res.ok) return;
  let detail = '';
  try {
    const body = JSON.parse(await res.text());
    detail = [...(body.errorMessages ?? []), ...Object.values(body.errors ?? {})].join(' ');
  } catch {
    // ignore
  }
  throw new JiraError(res.status, `${what} failed (${res.status})${detail ? `: ${detail}` : ''}`);
}

export class ForgeJira implements JiraPort {
  async canAdministerProject(projectKey: string): Promise<boolean> {
    const res = await api
      .asUser()
      .requestJira(route`/rest/api/3/mypermissions?projectKey=${projectKey}&permissions=ADMINISTER_PROJECTS,ADMINISTER`);
    if (!res.ok) return false;
    const body = (await res.json()) as { permissions?: Record<string, { havePermission?: boolean }> };
    return Boolean(body.permissions?.ADMINISTER_PROJECTS?.havePermission || body.permissions?.ADMINISTER?.havePermission);
  }

  async canSeeProject(projectKey: string): Promise<boolean> {
    const res = await api.asUser().requestJira(route`/rest/api/3/mypermissions?projectKey=${projectKey}&permissions=BROWSE_PROJECTS`);
    if (!res.ok) return false;
    const body = (await res.json()) as { permissions?: Record<string, { havePermission?: boolean }> };
    return Boolean(body.permissions?.BROWSE_PROJECTS?.havePermission);
  }

  async getIssue(issueKey: string): Promise<StoryContext | undefined> {
    const res = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}?fields=summary,description,issuetype,project`);
    if (res.status === 404) return undefined;
    await failIfBad(res, 'Reading the work item');
    const body = (await res.json()) as {
      key: string;
      fields: { summary?: string; description?: unknown; issuetype?: { name?: string }; project?: { key?: string } };
    };
    return {
      key: body.key,
      projectKey: body.fields.project?.key ?? issueKey.split('-')[0],
      summary: body.fields.summary ?? '',
      description: adfToText(body.fields.description).trim(),
      issueType: body.fields.issuetype?.name ?? '',
    };
  }

  async getProjectName(projectKey: string): Promise<string> {
    const res = await api.asUser().requestJira(route`/rest/api/3/project/${projectKey}`);
    if (!res.ok) return projectKey;
    const body = (await res.json()) as { name?: string };
    return body.name ?? projectKey;
  }

  async getUserDisplayName(accountId: string): Promise<string> {
    try {
      const res = await api.asUser().requestJira(route`/rest/api/3/user?accountId=${accountId}`);
      if (!res.ok) return accountId;
      const body = (await res.json()) as { displayName?: string };
      return body.displayName || accountId;
    } catch {
      return accountId;
    }
  }

  private async pickIssueType(projectKey: string, preferred: string[]): Promise<string> {
    const res = await api.asUser().requestJira(route`/rest/api/3/issue/createmeta/${projectKey}/issuetypes`);
    await failIfBad(res, 'Reading work types');
    const body = (await res.json()) as { issueTypes?: { id: string; name: string; subtask?: boolean }[]; values?: { id: string; name: string; subtask?: boolean }[] };
    const types = (body.issueTypes ?? body.values ?? []).filter((t) => !t.subtask);
    for (const name of preferred) {
      const t = types.find((x) => x.name.toLowerCase() === name.toLowerCase());
      if (t) return t.id;
    }
    if (!types.length) throw new JiraError(400, 'This project has no work types you can create.');
    return types[0].id;
  }

  async createIssue(projectKey: string, summary: string, description: string, preferredTypes: string[]): Promise<string> {
    const typeId = await this.pickIssueType(projectKey, preferredTypes);
    const res = await api.asUser().requestJira(route`/rest/api/3/issue`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        fields: { project: { key: projectKey }, summary: summary.slice(0, 250), issuetype: { id: typeId }, description: textToAdf(description) },
      }),
    });
    await failIfBad(res, 'Creating the work item');
    return ((await res.json()) as { key: string }).key;
  }

  async linkIssues(fromKey: string, toKey: string): Promise<void> {
    const res = await api.asUser().requestJira(route`/rest/api/3/issueLink`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: { name: 'Relates' }, inwardIssue: { key: fromKey }, outwardIssue: { key: toKey } }),
    });
    // Linking is a convenience: projects without a "Relates" link type still work.
    if (!res.ok && res.status !== 404 && res.status !== 400) await failIfBad(res, 'Linking work items');
  }
}
