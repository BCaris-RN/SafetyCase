// Jira reads for the workflow validator only. A validator runs inside a Jira transition, not a user's request, so
// these calls use the app's own access. They read three metadata fields (project, work type, status category) and
// never any content of the work item.

import api, { route } from '@forge/api';

export interface IssueMeta {
  projectKey: string;
  issueType: string;
}

export interface JiraAppPort {
  getIssueMeta(issueKey: string): Promise<IssueMeta>;
  /** Status category key: "new", "indeterminate" or "done". */
  getStatusCategory(statusId: string): Promise<string>;
}

export class ForgeJiraApp implements JiraAppPort {
  async getIssueMeta(issueKey: string): Promise<IssueMeta> {
    const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}?fields=issuetype,project`);
    if (!res.ok) throw new Error(`issue meta ${res.status}`);
    const body = (await res.json()) as { fields?: { issuetype?: { name?: string }; project?: { key?: string } } };
    return { projectKey: body.fields?.project?.key ?? '', issueType: body.fields?.issuetype?.name ?? '' };
  }

  async getStatusCategory(statusId: string): Promise<string> {
    const res = await api.asApp().requestJira(route`/rest/api/3/status/${statusId}`);
    if (!res.ok) throw new Error(`status ${res.status}`);
    const body = (await res.json()) as { statusCategory?: { key?: string } };
    return body.statusCategory?.key ?? '';
  }
}
