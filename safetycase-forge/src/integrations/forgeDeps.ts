// Wires the real Forge services. Only resolvers and actions import this; services and tests use the Deps interface.

import { getAppContext } from '@forge/api';
import { randomUUID } from 'node:crypto';
import { LIBRARY } from '../data/library';
import { decideLicence, type LicenceState } from '../domain/licence';
import type { Deps } from '../guards/context';
import { KvsDb } from '../storage/kvsDb';
import { ForgeJira } from './jira';

export function forgeLicence(): Promise<LicenceState> {
  let environment: string | undefined;
  let license: { active?: boolean; isActive?: boolean } | undefined;
  try {
    const ctx = getAppContext();
    environment = ctx.environmentType;
    license = ctx.license;
  } catch {
    environment = undefined; // outside a Forge invocation (tests): treated as non-production
  }
  return Promise.resolve(decideLicence(environment, license));
}

export function forgeDeps(): Deps {
  return {
    db: new KvsDb(),
    jira: new ForgeJira(),
    now: () => new Date().toISOString(),
    newId: () => randomUUID(),
    licence: forgeLicence,
    library: LIBRARY,
  };
}
