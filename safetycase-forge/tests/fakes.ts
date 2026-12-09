// In-memory fakes for the storage and Jira ports. Synthetic data only.

import { LIBRARY } from '../src/data/library';
import type { LicenceState } from '../src/domain/licence';
import type { AuditEvent, Hazard, SafetyCaseRecord, Screening, Settings } from '../src/domain/types';
import { loadActor, type Actor, type Deps } from '../src/guards/context';
import { JiraError, type JiraPort, type StoryContext } from '../src/integrations/jira';
import { ConflictError, ENTITY, RAW, assertTxSize, type Db, type Tx } from '../src/storage/db';

const MAX_VALUE_BYTES = 240 * 1024;
const tick = () => new Promise<void>((r) => setTimeout(r, 0));

export class MemoryDb implements Db {
  data = new Map<string, Map<string, unknown>>();
  counters = new Map<string, number>();
  commits: Tx[] = [];
  /** When true, reads yield to the event loop so concurrent callers interleave. */
  interleave = false;

  private table<T>(name: string): Map<string, T> {
    if (!this.data.has(name)) this.data.set(name, new Map());
    return this.data.get(name) as Map<string, T>;
  }
  private clone<T>(v: T | undefined): T | undefined {
    return v === undefined ? undefined : (JSON.parse(JSON.stringify(v)) as T);
  }
  all<T>(name: string): T[] {
    return [...this.table<T>(name).values()].map((v) => this.clone(v)!);
  }

  async getHazard(id: string) {
    return this.clone(this.table<Hazard>(ENTITY.hazard).get(id));
  }
  async listHazards(projectKey: string) {
    return this.all<Hazard>(ENTITY.hazard).filter((h) => h.projectKey === projectKey);
  }
  async getSettings(projectKey: string) {
    return this.clone(this.table<Settings>(ENTITY.settings).get(projectKey));
  }
  async listScreenings(issueKey: string) {
    return this.all<Screening>(ENTITY.screening).filter((s) => s.issueKey === issueKey);
  }
  async getSafetyCase(id: string) {
    return this.clone(this.table<SafetyCaseRecord>(ENTITY.safetyCase).get(id));
  }
  async listSafetyCases(projectKey: string) {
    return this.all<SafetyCaseRecord>(ENTITY.safetyCase).filter((s) => s.projectKey === projectKey);
  }
  async getRaw(key: string) {
    return this.table<string>(RAW).get(key);
  }
  async listAudit(entityId: string) {
    return this.all<AuditEvent>(ENTITY.audit)
      .filter((a) => a.entityId === entityId)
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  }
  async readCounter(projectKey: string) {
    if (this.interleave) await tick();
    return this.counters.get(projectKey) ?? 0;
  }
  async ensureCounter(projectKey: string) {
    if (!this.counters.has(projectKey)) this.counters.set(projectKey, 0);
  }
  async commit(tx: Tx) {
    if (this.interleave) await tick();
    assertTxSize(tx);
    for (const p of tx.puts) {
      const size = Buffer.byteLength(typeof p.value === 'string' ? p.value : JSON.stringify(p.value));
      if (size > MAX_VALUE_BYTES) throw new Error(`Value for ${p.key} is ${size} bytes`);
      // Like Forge custom entities: a blank string attribute is rejected.
      if (p.entity !== RAW) for (const [k, v] of Object.entries(p.value)) if (v === '') throw new Error(`Blank attribute ${k} on ${p.entity}`);
    }
    // Like Forge: a condition on a record that doesn't exist fails.
    if (tx.counter && this.counters.get(tx.counter.projectKey) !== tx.counter.expected) throw new ConflictError();
    for (const p of tx.puts) {
      if (p.expectRev === undefined) continue;
      const stored = this.table<{ rev?: number }>(p.entity).get(p.key);
      if (!stored || stored.rev !== p.expectRev) throw new ConflictError();
    }
    if (tx.counter) this.counters.set(tx.counter.projectKey, tx.counter.next);
    for (const p of tx.puts) this.table(p.entity).set(p.key, this.clone(p.value));
    this.commits.push(tx);
  }
  audit(): AuditEvent[] {
    return this.all<AuditEvent>(ENTITY.audit);
  }
}

export class FakeJira implements JiraPort {
  issues = new Map<string, StoryContext>();
  admins = new Set<string>();
  links: [string, string][] = [];
  seq = 100;
  failCreate?: JiraError;
  currentUser = '';

  constructor(public projectKey = 'WARD') {
    this.add({ key: `${projectKey}-1`, summary: 'Show latest result on the banner', description: 'Read from the results cache.' });
  }
  add(s: Partial<StoryContext> & { key: string }) {
    this.issues.set(s.key, { projectKey: s.key.split('-')[0], summary: '', description: '', issueType: 'Story', ...s });
  }
  hiddenProjects = new Set<string>();
  async canAdministerProject() {
    return this.admins.has(this.currentUser);
  }
  async canSeeProject(projectKey: string) {
    return !this.hiddenProjects.has(projectKey);
  }
  async getIssue(key: string) {
    return this.issues.get(key);
  }
  async getProjectName(projectKey: string) {
    return `${projectKey} project`;
  }
  names = new Map<string, string>([
    ['acc-cso', 'Casey CSO'],
    ['acc-dev', 'Dana Dev'],
  ]);
  async getUserDisplayName(accountId: string) {
    return this.names.get(accountId) ?? accountId;
  }
  async createIssue(projectKey: string, summary: string, description: string, preferred: string[]) {
    if (this.failCreate) throw this.failCreate;
    const key = `${projectKey}-${++this.seq}`;
    this.add({ key, summary, description, issueType: preferred[0] });
    return key;
  }
  async linkIssues(from: string, to: string) {
    this.links.push([from, to]);
  }
}

export interface World {
  db: MemoryDb;
  jira: FakeJira;
  deps: Deps;
  licence: LicenceState;
  as(accountId: string, projectKey?: string): Promise<Actor>;
}

export function world(): World {
  const db = new MemoryDb();
  const jira = new FakeJira();
  let t = Date.parse('2026-12-08T00:00:00.000Z');
  let id = 0;
  const w: World = {
    db,
    jira,
    licence: { licensed: true, environment: 'DEVELOPMENT' },
    deps: {
      db,
      jira,
      now: () => new Date((t += 1000)).toISOString(),
      newId: () => `id-${++id}`,
      licence: async () => w.licence,
      library: LIBRARY,
    },
    async as(accountId, projectKey = 'WARD') {
      jira.currentUser = accountId;
      return loadActor(w.deps, accountId, projectKey);
    },
  };
  return w;
}

export const CSO = 'acc-cso';
export const DEV = 'acc-dev';
export const ADMIN = 'acc-admin';

/** A world where CSO is configured as the project's Clinical Safety Officer and ADMIN is a project admin. */
export async function seededWorld(): Promise<World> {
  const w = world();
  w.jira.admins.add(ADMIN);
  await w.db.commit({
    puts: [
      {
        entity: ENTITY.settings,
        key: 'WARD',
        value: { projectKey: 'WARD', csoAccountIds: [CSO], inScopeWorkTypes: [], validatorEnabled: false, phiWarningsEnabled: true },
      },
    ],
  });
  w.db.commits = [];
  return w;
}

export const validHazard = {
  title: 'Out-of-date result shown as current',
  cause: 'Cached value displayed after a newer result arrives',
  effect: 'A nurse sees a stale value',
  harm: 'Delayed treatment',
  category: 'clinical-data-display',
};
