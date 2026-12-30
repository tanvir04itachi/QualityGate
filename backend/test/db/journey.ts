import { randomBytes } from 'node:crypto';
import { Item } from '@prisma/client';
import { testDatabaseUrl } from './database';
import { createProject, Fixture } from './project';

process.env.DATABASE_URL = testDatabaseUrl();
process.env.JWT_SECRET ||= randomBytes(32).toString('hex');

import { Db } from '../../src/common/db';
import { Command, Kind } from '../../src/modules/catalog';
import { fields } from '../../src/modules/readiness';
import { WorkflowService } from '../../src/modules/workflow.service';

export const roles = ['DEV', 'QA', 'QL', 'RM', 'PM', 'AE'];
export type Input = Partial<Command>;

/** Real workflow commands against the disposable database, run as the project member holding a role. */
export function harness(db = new Db()) {
  const flow = new WorkflowService(db);
  const read = (id: string) => db.item.findUniqueOrThrow({ where: { id } });
  const create = (w: Fixture, role: string, kind: Kind, title: string, data: object = {}) =>
    flow.mutate(w.id, w.people[role], undefined, null, c => flow.create(c, kind, { title, data })) as Promise<Item>;
  const act = async (w: Fixture, role: string, id: string, action: string, input: Input = {}, key?: string) => {
    const item = await read(id);
    const v = { action, revision: item.revision, ...input };
    return flow.mutate(w.id, w.people[role], key, v, c => flow.command(c, item.kind as Kind, id, v)) as Promise<Item>;
  };
  /** The command must fail with the given reason and leave the record exactly as it was. */
  const refused = async (w: Fixture, role: string, id: string, action: string, input: Input = {}, reason: RegExp = /./) => {
    const before = await read(id);
    await expect(act(w, role, id, action, input)).rejects.toThrow(reason);
    expect(await read(id)).toEqual(before);
  };
  const approve = async (w: Fixture, author: string, id: string) => {
    await act(w, author, id, 'submit');
    return act(w, 'QL', id, 'approve', { notes: 'Reviewed' });
  };
  const alsoGrant = (w: Fixture, person: string, ...extra: string[]) =>
    db.grant.createMany({ data: extra.map(role => ({ projectId: w.id, userId: w.people[person], role })), skipDuplicates: true });

  /**
   * Tries every action from every state as a member holding all roles. Actions listed for a state are skipped;
   * every other one must be refused because of the state, not because of the role or a missing input.
   */
  async function matrix(kind: Kind, allowed: Record<string, string[]>, actions: string[], data: (w: Fixture) => Promise<object> = async () => ({}), input: Input = { notes: 'x' }) {
    const w = await createProject(db, ['DEV', 'PM', 'QA', 'QL']);
    await alsoGrant(w, 'DEV', 'PM', 'QA', 'QL', 'AE', 'RM');
    const body = await data(w);
    const wrong: string[] = [];
    for (const [state, permitted] of Object.entries(allowed)) {
      const item = await w.item(kind, 'M', state, body as never);
      for (const action of actions.filter(a => !permitted.includes(a))) {
        const result = await act(w, 'DEV', item.id, action, input).then(() => 'accepted', (e: Error) => e.message);
        if (!/unavailable in this state|^Only plans/.test(result) || (await read(item.id)).revision !== 1) wrong.push(`${state} → ${action}: ${result}`);
      }
    }
    expect(wrong).toEqual([]);
  }

  /** Everything is created through the real commands, up to a release in Testing with one passed slot. */
  async function journey(label = '') {
    const w = await createProject(db, roles);
    const caption = (value: string) => label ? label + ' ' + value : value;
    const env = await create(w, 'PM', 'environments', caption('QA'));
    const build = await create(w, 'DEV', 'builds', caption('RC1'));
    await act(w, 'DEV', build.id, 'deploy', { environmentId: env.id });
    const policy = await create(w, 'QL', 'policies', caption('Policy'), { passRate: 95, completion: 100, design: 100, high: 0 });
    await act(w, 'QL', policy.id, 'publish');
    const req = await create(w, 'PM', 'requirements', caption('Req'), { acceptance: label ? caption('acceptance v1') : 'v1' });
    await approve(w, 'PM', req.id);
    const test = await create(w, 'QA', 'cases', caption('Case'), { steps: label ? caption('steps v1') : 'v1', expected: label ? caption('expected result') : 'x' });
    await approve(w, 'QA', test.id);
    await act(w, 'QA', test.id, 'link', { requirementId: req.id });
    const plan = await create(w, 'PM', 'plans', caption('Plan'), { objective: label ? caption('objective') : 'x', requirements: [req.id] });
    await approve(w, 'PM', plan.id);
    await act(w, 'PM', plan.id, 'activate');
    const cycle = await create(w, 'QL', 'cycles', caption('Cycle'), { planId: plan.id, buildId: build.id, environmentId: env.id });
    const slot = await create(w, 'QL', 'slots', caption('Slot'), { caseId: test.id, cycleId: cycle.id, assigneeId: w.people.QA, category: 'Functional', mandatory: true });
    await act(w, 'QL', cycle.id, 'start');
    await act(w, 'QA', slot.id, 'record', { outcome: 'Passed', notes: caption('ok') });
    const release = await create(w, 'PM', 'releases', caption('Release'), { version: '1.0' });
    await act(w, 'PM', release.id, 'develop');
    const scope = { buildId: build.id, environmentId: env.id, policyId: policy.id, requirements: [req.id], slots: [slot.id] };
    await act(w, 'PM', release.id, 'baseline', scope);
    await act(w, 'QL', release.id, 'test');
    const authorize = async () => {
      for (const [role, action] of [['QL', 'evaluate'], ['QL', 'review'], ['QL', 'signoff'], ['RM', 'authorize']]) await act(w, role, release.id, action);
    };
    const invalidated = async () => {
      const d = fields(await read(release.id));
      return [(await read(release.id)).state, d.authorization, d.decisions.map((x: { status: string }) => x.status)];
    };
    /** Another cycle on the same candidate; its slots are outside the release baseline. */
    const extraSlot = async (data: object = {}, buildId = build.id) => {
      const other = await create(w, 'QL', 'cycles', 'Extra cycle', { planId: plan.id, buildId, environmentId: env.id });
      const added = await create(w, 'QL', 'slots', 'Extra', { caseId: test.id, cycleId: other.id, assigneeId: w.people.QA, category: 'Regression', mandatory: true, ...data });
      await act(w, 'QL', other.id, 'start');
      return added;
    };
    const evaluate = async () => fields(await act(w, 'QL', release.id, 'evaluate')).evaluation;
    return { w, env, build, policy, req, test, plan, cycle, slot, release, scope, authorize, invalidated, extraSlot, evaluate };
  }
  return { db, flow, read, create, act, refused, approve, alsoGrant, matrix, journey };
}
export type Journey = Awaited<ReturnType<ReturnType<typeof harness>['journey']>>;
