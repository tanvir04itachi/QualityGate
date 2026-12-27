import { randomUUID } from 'node:crypto';
import { Item, Prisma, PrismaClient } from '@prisma/client';
import { evaluate } from '../../src/modules/readiness';

export type SlotSpec = {
  state: 'Not Run' | 'In Progress' | 'Passed' | 'Failed' | 'Blocked' | 'Skipped';
  mandatory?: boolean;
  skipApproved?: boolean;
  category?: 'Functional' | 'Smoke' | 'Regression' | 'Automation';
  caseId?: string;
  caseRevision?: number;
  buildId?: string;
};

type Json = Prisma.InputJsonObject;

/**
 * Builds a self-contained fictional project directly in the disposable database so
 * each oracle starts from a known state, independent of other tests and of the API.
 */
export class Workspace {
  private sequence = 0;
  private constructor(
    readonly db: PrismaClient,
    readonly projectId: string,
    readonly actorId: string,
    readonly environment: Item,
    readonly build: Item,
    readonly policy: Item,
  ) {}

  static async create(db: PrismaClient, rules: Json = { passRate: 95, completion: 100, design: 100, high: 2 }) {
    const tag = randomUUID();
    const user = await db.user.create({ data: { email: `oracle-${tag}@qualitygate.test`, name: 'Oracle fixture' } });
    const org = await db.organization.create({ data: { name: 'Oracle fixture org', slug: 'oracle-' + tag, memberships: { create: { userId: user.id } } } });
    const project = await db.project.create({ data: { orgId: org.id, key: 'ORC', name: 'Oracle fixture', state: 'Active' } });
    const base = { projectId: project.id, authorId: user.id };
    const environment = await db.item.create({ data: { ...base, kind: 'environments', key: 'ENV-1', title: 'QA', state: 'Active', data: {} } });
    const build = await db.item.create({ data: { ...base, kind: 'builds', key: 'BLD-1', title: 'RC2', state: 'Available', data: { environmentId: environment.id } } });
    const policy = await db.item.create({ data: { ...base, kind: 'policies', key: 'POL-1', title: 'Policy', state: 'Published', data: rules } });
    const w = new Workspace(db, project.id, user.id, environment, build, policy);
    w.sequence = 3;
    return w;
  }

  private key(prefix: string) {
    return `${prefix}-${++this.sequence}`;
  }

  item(kind: string, prefix: string, state: string, data: Json = {}, revision = 1) {
    return this.db.item.create({
      data: { projectId: this.projectId, authorId: this.actorId, kind, key: this.key(prefix), title: kind, state, revision, data },
    });
  }

  requirement(state = 'Approved', revision = 1) {
    return this.item('requirements', 'REQ', state, { acceptance: 'Fixture' }, revision);
  }

  testCase(revision = 1, state = 'Approved') {
    return this.item('cases', 'TC', state, { steps: 'Fixture', expected: 'Fixture' }, revision);
  }

  link(testCase: Item, requirement: Item, sourceRevision = testCase.revision, targetRevision = requirement.revision) {
    return this.db.link.create({
      data: { projectId: this.projectId, sourceId: testCase.id, targetId: requirement.id, sourceRevision, targetRevision },
    });
  }

  /** Inserts slots in bulk; large oracle denominators (10,000 slots) stay fast. */
  async slots(specs: SlotSpec[], testCase: Item): Promise<string[]> {
    const ids: string[] = [];
    for (let start = 0; start < specs.length; start += 2000) {
      const rows = specs.slice(start, start + 2000).map(s => ({
        projectId: this.projectId,
        authorId: this.actorId,
        kind: 'slots',
        key: this.key('SLOT'),
        title: 'slot',
        state: s.state,
        data: {
          caseId: s.caseId ?? testCase.id,
          caseRevision: s.caseRevision ?? testCase.revision,
          cycleId: randomUUID(),
          buildId: s.buildId ?? this.build.id,
          environmentId: this.environment.id,
          dataset: 'row-' + (start + ids.length),
          category: s.category ?? 'Functional',
          mandatory: s.mandatory ?? false,
          skipApproved: s.skipApproved ?? false,
        },
      }));
      const created = await this.db.item.createManyAndReturn({ data: rows, select: { id: true } });
      ids.push(...created.map(c => c.id));
    }
    return ids;
  }

  defect(state: string, severity: string, priority: string, extra: Json = {}) {
    return this.item('defects', 'BUG', state, { severity, priority, buildId: this.build.id, notes: 'Fixture', ...extra });
  }

  release(requirements: Item[], slots: string[], baselineRequirementRevisions?: number[]) {
    return this.item('releases', 'REL', 'Testing', {
      buildId: this.build.id,
      environmentId: this.environment.id,
      policyId: this.policy.id,
      policyRevision: this.policy.revision,
      requirements: requirements.map((r, i) => ({ id: r.id, revision: baselineRequirementRevisions?.[i] ?? r.revision })),
      slots,
      baseline: 1,
      readiness: 1,
    });
  }

  evaluate(release: Item) {
    return this.db.$transaction(tx => evaluate(tx, release), { isolationLevel: 'RepeatableRead', timeout: 60000 });
  }
}

/** Expand a compact count list such as [[94,{state:'Passed'}],[2,{state:'Failed'}]]. */
export function many(...groups: [number, SlotSpec][]): SlotSpec[] {
  return groups.flatMap(([count, spec]) => Array.from({ length: count }, () => spec));
}
