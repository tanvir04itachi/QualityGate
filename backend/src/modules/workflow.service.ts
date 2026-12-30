import { BadRequestException, ConflictException, ForbiddenException, HttpException, Injectable, NotFoundException } from '@nestjs/common';
import { Item, Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { accessible, Db, Tx } from '../common/db';
import { parse, uuid } from '../common/validation';
import { config } from '../config/env';
import { Command, commentTargets, Kind, kinds, newItem } from './catalog';
import { appendDecision, consumeDecisions, Decision, hasCurrentDecision, invalidateDecisions } from './decisions';
import { deployedTo, withDeployment } from './deployments';
import { recordEvaluation } from './evaluations';
import { parseAny, parseReport } from './imports';
import { notify, notifyInvalidation, notifyMentions, sendPendingEmail } from './notifications';
import { readGroup } from './policy';
import { fields, Fields } from './readiness';
import { clock } from '../common/clock';

export type Context = { tx: Tx; projectId: string; actor: string; roles: string[]; demo: boolean };

export function requireRole(roles: string[], allowed: readonly string[]) {
  if (!roles.some(r => allowed.includes(r))) throw new ForbiddenException('Your project role cannot perform this action.');
}
function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new ConflictException(message);
}
export function kindOf(name: string): Kind {
  if (!Object.hasOwn(kinds, name)) throw new NotFoundException();
  return name as Kind;
}
/** Active organization membership plus a grant in this project (FR-02-05). */
export async function scope(tx: Tx, projectId: string, actor: string): Promise<Context> {
  const project = await tx.project.findFirst({
    where: { id: projectId, org: accessible(actor), grants: { some: { userId: actor } } },
    include: { grants: { where: { userId: actor } }, org: { select: { demoExpiresAt: true } } },
  });
  if (!project) throw new NotFoundException('Project unavailable.');
  return { tx, projectId, actor, roles: project.grants.map(g => g.role), demo: !!project.org.demoExpiresAt };
}
async function find(c: Context, id: string | undefined, kind?: string) {
  if (!id) throw new BadRequestException('Choose a ' + (kind || 'record') + '.');
  const item = await c.tx.item.findFirst({ where: { projectId: c.projectId, id, kind } });
  if (!item) throw new NotFoundException('Record unavailable.');
  return item;
}
async function member(c: Context, userId: string | undefined, roles: string[]) {
  check(userId, 'Choose an assignee.');
  const grant = await c.tx.grant.findFirst({
    where: { projectId: c.projectId, userId, role: { in: roles }, user: { active: true, memberships: { some: { active: true, org: { projects: { some: { id: c.projectId } } } } } } },
  });
  check(grant, 'Choose an active eligible project member.');
  return userId;
}
async function record(c: Context, item: Item, action: string, from?: { state: string; revision: number }, reason?: string | null) {
  const { id, revision, state, title, data, key } = item;
  await c.tx.version.create({ data: { itemId: id, revision, state, title, data: data as Prisma.InputJsonValue, actorId: c.actor, action } });
  await c.tx.event.create({
    data: {
      projectId: c.projectId,
      actorId: c.actor,
      action,
      target: key,
      targetId: id,
      reason: reason ?? null,
      detail: { kind: item.kind, fromState: from?.state ?? null, toState: state, fromRevision: from?.revision ?? null, toRevision: revision },
    },
  });
  return item;
}
async function save(c: Context, item: Item, action: string, state: string, data: Fields, title = item.title, reason?: string | null) {
  const updated = await c.tx.item.update({ where: { id: item.id, revision: item.revision }, data: { revision: { increment: 1 }, state, title, data } });
  return record(c, updated, action, { state: item.state, revision: item.revision }, reason);
}
async function event(c: Context, action: string, item: Item, reason?: string | null, detail?: Fields) {
  await c.tx.event.create({ data: { projectId: c.projectId, actorId: c.actor, action, target: item.key, targetId: item.id, reason: reason ?? null, detail: detail ?? { kind: item.kind } } });
}

const deployedReleaseStates = ['Released', 'Post-release Review', 'Completed', 'Rolled Back'];
const pendingReleaseStates = ['Ready for QA', 'Testing', 'QA Review', 'Release Review', 'Authorized'];

/**
 * BR-09 / FR-12-05: a material evidence change increments readiness and invalidates pending decisions.
 * `requirementId` names the requirement whose trace link to this case was just added or removed.
 */
async function invalidate(c: Context, item: Item, requirementId?: string) {
  if (!['requirements', 'cases', 'slots', 'defects', 'policies', 'builds', 'environments', 'cycles'].includes(item.kind)) return;
  const pending = await c.tx.item.findMany({ where: { projectId: c.projectId, kind: 'releases', state: { in: pendingReleaseStates } }, orderBy: { id: 'asc' } });
  for (const release of pending) {
    const d = fields(release),
      v = fields(item);
    const relevant =
      (item.kind === 'policies' && item.state === 'Published') ||
      d.buildId === item.id ||
      d.environmentId === item.id ||
      d.slots?.includes(item.id) ||
      d.requirements?.some((r: Fields) => r.id === item.id) ||
      (item.kind === 'defects' && (v.severity === 'Critical' || v.buildId === d.buildId || v.releaseId === release.id));
    const scopedEvidence =
      ['cycles', 'cases'].includes(item.kind) &&
      (await c.tx.item.count({ where: { projectId: c.projectId, id: { in: d.slots || [] }, data: { path: [item.kind === 'cycles' ? 'cycleId' : 'caseId'], equals: item.id } } })) > 0;
    // A case outside the slots still counts when it traces to a scoped requirement: links are part of the evidence.
    const scoped = (d.requirements || []).map((r: Fields) => r.id) as string[];
    const traced =
      item.kind === 'cases' &&
      ((!!requirementId && scoped.includes(requirementId)) || (await c.tx.link.count({ where: { projectId: c.projectId, sourceId: item.id, targetId: { in: scoped }, removedAt: null } })) > 0);
    if (!relevant && !scopedEvidence && !traced) continue;
    const reason = 'Evidence changed · ' + item.key;
    const saved = await save(c, release, reason, ['Ready for QA', 'Testing'].includes(release.state) ? release.state : 'Testing', {
      ...invalidateDecisions(d, reason),
      readiness: (d.readiness || 0) + 1,
    });
    // Owner decision KL-07: tell QL and RM only when something current was withdrawn.
    if (hasCurrentDecision(d)) await notifyInvalidation(c.tx, c.projectId, c.actor, saved, reason);
  }
}

/** FR-13-04: revoking an approver's grant or membership invalidates their outstanding decisions. */
export async function revokeDecisions(tx: Tx, projectId: string, actor: string, userId: string, reason: string) {
  const c: Context = { tx, projectId, actor, roles: [], demo: false };
  const items = await tx.item.findMany({ where: { projectId, kind: 'releases', state: { in: ['QA Review', 'Release Review', 'Authorized'] } } });
  for (const i of items) {
    const d = fields(i);
    const involved = [d.signoff?.actor, d.signoff?.delegatedFrom, d.authorization?.actor, d.authorization?.delegatedFrom].includes(userId);
    if (involved) {
      const saved = await save(c, i, reason, 'Testing', { ...invalidateDecisions(d, reason), readiness: (d.readiness || 0) + 1 });
      await notifyInvalidation(tx, projectId, actor, saved, reason);
    }
  }
}

/** Rejects self or circular dependencies among same-kind records (FR-04-08, FR-03-07, FR-14-05). */
async function assertAcyclic(c: Context, kind: 'requirements' | 'modules', id: string | null, dependsOn: string[]) {
  for (const dep of dependsOn) {
    check(dep !== id, 'A record cannot depend on itself.');
    const target = await find(c, dep, kind);
    check(target.state !== 'Archived', 'Archived records cannot be selected for new work.');
  }
  if (!id) return;
  const seen = new Set<string>();
  const stack = [...dependsOn];
  while (stack.length) {
    const next = stack.pop()!;
    if (next === id) throw new ConflictException('Circular dependency rejected.');
    if (seen.has(next) || seen.size > 1000) continue;
    seen.add(next);
    const item = await c.tx.item.findFirst({ where: { projectId: c.projectId, id: next, kind } });
    for (const d of (item && (fields(item).dependsOn as string[])) || []) stack.push(d);
  }
}

/** Approval authority: the role itself, or an unexpired delegation from a current holder (FR-13-08). */
async function approver(c: Context, role: 'QL' | 'RM') {
  if (c.roles.includes(role)) return { delegatedFrom: null as string | null, delegationId: null as string | null };
  const delegations = await c.tx.item.findMany({
    where: { projectId: c.projectId, kind: 'delegations', state: 'Active', AND: [{ data: { path: ['delegateId'], equals: c.actor } }, { data: { path: ['role'], equals: role } }] },
  });
  for (const dl of delegations) {
    if (new Date(fields(dl).expiresAt) <= clock.date()) continue;
    const delegator = await c.tx.grant.findFirst({
      where: { projectId: c.projectId, userId: dl.authorId, role, user: { active: true, memberships: { some: { active: true, org: { projects: { some: { id: c.projectId } } } } } } },
    });
    if (delegator) return { delegatedFrom: dl.authorId, delegationId: dl.id };
  }
  throw new ForbiddenException('Your project role cannot perform this action.');
}

/** A decision stays usable only while its original authority still holds the role. */
async function authorityHolds(c: Context, decision: Fields, role: 'QL' | 'RM') {
  await member(c, decision.delegatedFrom || decision.actor, [role]);
}

/** FR-15-03: match results to canonical slots. Loads each record set once, so a 5,000-result report stays fast. */
async function matchResults(c: Context, data: Fields, unmatched: boolean) {
  const matches: Record<string, Fields> = {};
  const results = data.results as Fields[];
  if (unmatched) {
    for (const r of results) matches[r.name] = { status: 'quarantined', reason: 'Candidate build or environment unresolved.' };
    return matches;
  }
  const within = { projectId: c.projectId };
  const mappings = await c.tx.item.findMany({ where: { ...within, kind: 'mappings', state: 'Active', data: { path: ['provider'], equals: data.provider } } });
  const byName = new Map<string, Item[]>();
  for (const m of mappings) byName.set(fields(m).externalName, [...(byName.get(fields(m).externalName) || []), m]);
  const cases = new Map((await c.tx.item.findMany({ where: { ...within, kind: 'cases', id: { in: [...new Set(mappings.map(m => fields(m).caseId as string))] } } })).map(x => [x.id, x]));
  const active = new Set((await c.tx.item.findMany({ where: { ...within, kind: 'cycles', state: 'Active' }, select: { id: true } })).map(x => x.id));
  const slots = await c.tx.item.findMany({
    where: {
      ...within,
      kind: 'slots',
      AND: [
        { data: { path: ['category'], equals: 'Automation' } },
        { data: { path: ['buildId'], equals: data.buildId } },
        { data: { path: ['environmentId'], equals: data.environmentId } },
      ],
    },
  });
  const open = new Map<string, Item[]>();
  for (const s of slots) {
    const f = fields(s);
    if (!active.has(f.cycleId)) continue;
    const k = f.caseId + '|' + f.caseRevision;
    open.set(k, [...(open.get(k) || []), s]);
  }
  for (const r of results) {
    const maps = byName.get(r.name) || [];
    if (!maps.length) {
      matches[r.name] = { status: 'unmapped' };
      continue;
    }
    if (maps.length > 1) {
      matches[r.name] = { status: 'ambiguous', reason: 'Multiple active mappings.' };
      continue;
    }
    const m = fields(maps[0]);
    const testCase = cases.get(m.caseId);
    if (!testCase || testCase.state !== 'Approved' || testCase.revision !== m.caseRevision) {
      matches[r.name] = { status: 'stale', mappingId: maps[0].id, reason: 'Mapped case version is no longer current.' };
      continue;
    }
    const found = open.get(testCase.id + '|' + testCase.revision) || [];
    matches[r.name] =
      found.length === 1
        ? { status: 'mapped', mappingId: maps[0].id, caseId: testCase.id, slotId: found[0].id }
        : { status: found.length ? 'ambiguous' : 'no-slot', mappingId: maps[0].id, caseId: testCase.id, reason: found.length ? 'Multiple open automation slots.' : 'No open automation slot on this candidate.' };
  }
  return matches;
}

@Injectable()
export class WorkflowService {
  constructor(readonly db: Db) {}

  /** One project-locked transaction per command (BR-21), with optional idempotent replay (BR-22). */
  async mutate(projectId: string, actor: string, key: string | undefined, payload: unknown, run: (c: Context) => Promise<unknown>) {
    if (key && key.length > 160) throw new BadRequestException('Invalid idempotency key.');
    const result = await this.db.$transaction(
      async tx => {
        await tx.$queryRaw`SELECT id FROM "Project" WHERE id=${projectId}::uuid FOR UPDATE`;
        const c = await scope(tx, projectId, actor);
        const project = await tx.project.findUniqueOrThrow({ where: { id: projectId } });
        check(project.state === 'Active' || project.state === 'Draft', 'Project is read-only.');
        const fingerprint = createHash('sha256').update(JSON.stringify(payload)).digest('hex');
        if (key) {
          const prior = await tx.replay.findUnique({ where: { projectId_userId_key: { projectId, userId: actor, key } } });
          if (prior) {
            check(prior.payloadHash === fingerprint, 'Idempotency key already used for another command.');
            return prior.response;
          }
        }
        const value = await run(c);
        if (key) await tx.replay.create({ data: { projectId, userId: actor, key, payloadHash: fingerprint, response: JSON.parse(JSON.stringify(value)) } });
        return value;
      },
      { timeout: 20000 },
    );
    void sendPendingEmail(this.db).catch(() => undefined);
    return result;
  }

  private async insert(c: Context, kind: Kind, title: string, state: string, data: Fields) {
    if (c.demo) {
      const count = await c.tx.item.count({ where: { projectId: c.projectId } });
      if (count >= config().DEMO_MAX_RECORDS) throw new HttpException('Demo record limit reached. Reset the demo to continue.', 429);
    }
    const project = await c.tx.project.update({ where: { id: c.projectId }, data: { sequence: { increment: 1 } } });
    const item = await c.tx.item.create({
      data: { projectId: c.projectId, kind, key: kinds[kind].prefix + '-' + String(project.sequence).padStart(4, '0'), title, state, authorId: c.actor, data },
    });
    await record(c, item, 'Created');
    await notify(c.tx, c.projectId, c.actor, item, 'Created');
    return item;
  }

  async create(c: Context, kind: Kind, raw: unknown) {
    const spec = kinds[kind];
    requireRole(c.roles, spec.roles);
    const input = parse(newItem, raw);
    if (kind === 'automation') {
      if (typeof input.data.junit === 'string') {
        input.data.results = parseReport(input.data.junit);
        delete input.data.junit;
      } else if (input.data.report && typeof input.data.report === 'object') {
        const r = parse(z.strictObject({ format: z.enum(['junit', 'playwright', 'qualitygate']), content: z.string().min(1) }), input.data.report);
        input.data.results = parseAny(r.format, r.content);
        delete input.data.report;
      }
    }
    const settings = ['slots', 'defects'].includes(kind) ? ((await c.tx.project.findUniqueOrThrow({ where: { id: c.projectId }, select: { settings: true } })).settings as Fields) : {};
    // FR-03-07: project-level defaults and evidence rules.
    if (kind === 'slots' && input.data.dataset === undefined && settings.defaultDataset) input.data.dataset = settings.defaultDataset;
    const data = parse(spec.form as z.ZodType<Fields>, input.data);
    if (kind === 'defects' && settings.requireDefectEvidence) check(data.slotId || (data.steps && data.actual), 'This project requires a linked attempt, or steps and an actual result.');
    let state: string = spec.state;
    await this.validateReferences(c, kind, data);
    if (kind === 'comments') {
      const target = await find(c, data.targetId);
      check(commentTargets.includes(target.kind), 'Comments are supported on requirements, cases, defects, releases, plans, cycles and slots.');
    }
    if (kind === 'requirements' || kind === 'modules') await assertAcyclic(c, kind, null, data.dependsOn || []);
    if (kind === 'plans' && data.likelihood && data.impact) data.riskScore = data.likelihood * data.impact;
    if (kind === 'cases') await this.validateCustom(c, data.custom);
    if (kind === 'defects' && data.slotId) {
      const slot = await find(c, data.slotId, 'slots'),
        f = fields(slot);
      check(f.buildId === data.buildId, 'Reported build differs from the linked attempt.');
      check(!data.environmentId || data.environmentId === f.environmentId, 'Reported environment differs from the linked attempt.');
      // FR-07-07: a defect raised from an attempt inherits its exact references.
      Object.assign(data, { attemptRevision: slot.revision, caseId: f.caseId, caseRevision: f.caseRevision, cycleId: f.cycleId, environmentId: f.environmentId, attempts: [{ slotId: slot.id, revision: slot.revision }] });
    }
    // FR-08-09 / FR-11-08: a defect reported against a deployed release is a post-release defect from the start.
    if (kind === 'defects' && data.releaseId) data.postRelease = deployedReleaseStates.includes((await find(c, data.releaseId, 'releases')).state);
    if (kind === 'modules' || kind === 'suites') {
      const siblings = await c.tx.item.findMany({ where: { projectId: c.projectId, kind, state: { not: 'Archived' }, title: { equals: input.title, mode: 'insensitive' } } });
      check(!siblings.some(s => (fields(s).parentId || null) === (data.parentId || null)), 'Name already exists in this location.');
    }
    if (kind === 'environments') {
      check(!(await c.tx.item.count({ where: { projectId: c.projectId, kind, title: { equals: input.title, mode: 'insensitive' } } })), 'Environment name already exists in this project.');
    }
    if (kind === 'builds') {
      check(!(await c.tx.item.count({ where: { projectId: c.projectId, kind, title: { equals: input.title, mode: 'insensitive' } } })), 'This build version is already registered.');
      for (const field of ['reference', 'commit'] as const)
        if (data[field]) check(!(await c.tx.item.count({ where: { projectId: c.projectId, kind, data: { path: [field], equals: data[field] } } })), 'This build ' + field + ' is already registered.');
    }
    if (kind === 'releases' && data.requirements) {
      // FR-11-01: the planned scope names exact approved revisions. The baseline freezes the scope that is assessed.
      const planned = [];
      for (const id of new Set<string>(data.requirements)) {
        const r = await find(c, id, 'requirements');
        check(r.state === 'Approved', 'Release scope must contain only approved requirements.');
        planned.push({ id, revision: r.revision });
      }
      if (planned.length) data.requirements = planned;
      else delete data.requirements;
    }
    if (kind === 'releases' && data.version) {
      check(!(await c.tx.item.count({ where: { projectId: c.projectId, kind, data: { path: ['version'], equals: data.version } } })), 'Release version already exists in this project.');
    }
    if (kind === 'cycles') {
      const plan = await find(c, data.planId, 'plans');
      check(['Active', 'Approved'].includes(plan.state), 'Select an approved test plan.');
      data.planRevision = plan.revision;
    }
    if (kind === 'policies') {
      for (const field of ['blockingGroup', 'advisoryGroup']) if (data[field] !== undefined) data[field] = readGroup(data[field]);
    }
    if (kind === 'slots') {
      const test = await find(c, data.caseId, 'cases'),
        cycle = await find(c, data.cycleId, 'cycles');
      check(test.state === 'Approved' && cycle.state === 'Draft', 'Choose a reviewed case and open cycle.');
      const datasets = fields(test).datasets as string[] | undefined;
      if (datasets?.length) check(datasets.includes(data.dataset), 'Choose one of the case datasets.');
      await member(c, data.assigneeId, ['QA', 'AE']);
      Object.assign(data, { buildId: fields(cycle).buildId, environmentId: fields(cycle).environmentId, caseRevision: test.revision });
      const existing = await c.tx.item.findMany({ where: { projectId: c.projectId, kind: 'slots', data: { path: ['cycleId'], equals: cycle.id } } });
      check(!existing.some(s => ['caseId', 'caseRevision', 'dataset', 'category'].every(k => fields(s)[k] === data[k])), 'Duplicate execution slot.');
    }
    if (kind === 'mappings') {
      const test = await find(c, data.caseId, 'cases');
      check(test.state === 'Approved', 'Map only a reviewed case version.');
      data.caseRevision = test.revision;
      const clash = await c.tx.item.count({
        where: { projectId: c.projectId, kind, state: 'Active', AND: [{ data: { path: ['externalName'], equals: data.externalName } }, { data: { path: ['provider'], equals: data.provider } }] },
      });
      check(!clash, 'This external test identifier is already mapped; retire the existing mapping first.');
    }
    if (kind === 'delegations') {
      requireRole(c.roles, [data.role]);
      check(data.delegateId !== c.actor, 'Delegate to another project member.');
      await member(c, data.delegateId, ['PM', 'DEV', 'QA', 'AE', 'QL', 'RM']);
      const expires = new Date(data.expiresAt).getTime();
      check(expires > clock.now() && expires <= clock.now() + 30 * 86400000, 'Delegation must expire within 30 days.');
      const conflict = await c.tx.item.count({
        where: { projectId: c.projectId, kind, state: 'Active', authorId: c.actor, AND: [{ data: { path: ['delegateId'], equals: data.delegateId } }, { data: { path: ['role'], equals: data.role } }] },
      });
      check(!conflict, 'An active delegation already exists for this member and role.');
    }
    if (kind === 'regressions') {
      const test = await find(c, data.caseId, 'cases');
      check(!(data.decision === 'exclude' && fields(test).mandatory), 'Mandatory cases cannot be excluded from regression scope.');
      data.caseRevision = test.revision;
      state = data.decision === 'include' ? 'Included' : 'Excluded';
    }
    if (kind === 'automation') {
      const prior = await c.tx.item.findFirst({
        where: { projectId: c.projectId, kind, AND: [{ data: { path: ['externalId'], equals: data.externalId } }, { data: { path: ['provider'], equals: data.provider } }] },
      });
      const digest = createHash('sha256').update(JSON.stringify(data)).digest('hex');
      if (prior) {
        check(fields(prior).digest === digest, 'Run identity already used with different contents.');
        return prior;
      }
      check(new Set(data.results.map((r: Fields) => r.name)).size === data.results.length, 'Ambiguous external test identifiers.');
      let unmatched = !data.buildId || !data.environmentId;
      if (!unmatched) unmatched = !deployedTo(await find(c, data.buildId, 'builds'), data.environmentId);
      if (unmatched) state = 'Unmatched';
      data.digest = digest;
      data.accepted = {};
      data.matches = await matchResults(c, data, unmatched);
    }
    const item = await this.insert(c, kind, input.title, state, data);
    if (kind === 'comments' && data.mentions?.length) await notifyMentions(c.tx, c.projectId, c.actor, item, data.mentions);
    await invalidate(c, item);
    return item;
  }

  /**
   * FR-02-05: every referenced record must belong to this project, on create and on revise.
   * `before` holds the values already stored on a revised record: a reference that has since been
   * archived, retired or lost its role may stay, but it cannot be newly selected.
   */
  private async validateReferences(c: Context, kind: Kind, data: Fields, before: Fields = {}) {
    const refs = [
      ['planId', 'plans'],
      ['buildId', 'builds'],
      ['environmentId', 'environments'],
      ['slotId', 'slots'],
      ['releaseId', 'releases'],
      ['requirementId', 'requirements'],
      ['moduleId', 'modules'],
      ['suiteId', 'suites'],
      ['parentId', 'suites'],
      ['caseId', 'cases'],
    ] as const;
    for (const [field, type] of refs) {
      if (data[field] && !(kind === 'slots' && field === 'caseId')) {
        const related = await find(c, data[field], type);
        check(related.state !== 'Archived' || before[field] === related.id, 'Archived records cannot be selected for new work.');
      }
    }
    if (data.ownerId && data.ownerId !== before.ownerId) await member(c, data.ownerId, kind === 'releases' ? ['PM', 'RM'] : ['PM', 'QL', 'QA', 'AE', 'RM', 'DEV']);
    if (kind === 'plans') {
      check(!data.startDate || !data.endDate || data.startDate <= data.endDate, 'End date precedes start date.');
      for (const u of data.testers || []) if (!before.testers?.includes(u)) await member(c, u, ['QA', 'AE']);
      for (const id of data.requirements || []) check((await find(c, id, 'requirements')).state !== 'Archived' || before.requirements?.includes(id), 'Archived requirements cannot be planned.');
      for (const id of data.modules || []) check((await find(c, id, 'modules')).state !== 'Archived' || before.modules?.includes(id), 'Archived modules cannot be planned.');
    }
    if (kind === 'cases') {
      if (data.datasets) check(new Set(data.datasets).size === data.datasets.length, 'Dataset keys must be unique.');
      if (data.sharedSteps) {
        const snapshot = [];
        for (const id of data.sharedSteps) {
          const step = await find(c, id, 'steps');
          const kept = (before.sharedSnapshot as Fields[] | undefined)?.find(x => x.id === id);
          check(step.state === 'Active' || kept, 'Choose an active shared step.');
          snapshot.push(step.state === 'Active' ? { id: step.id, key: step.key, revision: step.revision, steps: fields(step).steps } : kept);
        }
        // FR-06-08: the case keeps a snapshot, so later shared-step edits never alter it.
        data.sharedSnapshot = snapshot;
      }
    }
  }

  private async validateCustom(c: Context, custom: Fields | undefined) {
    const definitions = await c.tx.item.findMany({ where: { projectId: c.projectId, kind: 'fields', state: 'Active' } });
    const byName = new Map(definitions.map(f => [fields(f).name as string, fields(f)]));
    for (const [name, value] of Object.entries(custom || {})) {
      const def = byName.get(name);
      check(def, 'Unknown custom field ' + name + '.');
      const ok =
        def.type === 'text' ? typeof value === 'string' : def.type === 'number' ? typeof value === 'number' : def.type === 'boolean' ? typeof value === 'boolean' : typeof value === 'string' && (def.options || []).includes(value);
      check(ok, 'Invalid value for custom field ' + name + '.');
    }
    for (const [name, def] of byName) if (def.required) check(custom && custom[name] !== undefined, 'Custom field ' + name + ' is required.');
  }

  async command(c: Context, kind: Kind, id: string, v: Command): Promise<Item> {
    const i = await find(c, id, kind),
      d: Fields = { ...fields(i) };
    if (i.revision !== v.revision) throw new ConflictException({ message: 'Record changed. Refresh and try again.', currentRevision: i.revision });
    let state = i.state,
      title = i.title;
    const after: (() => Promise<void>)[] = [];
    function allow(from: string[], roles: string[], to: string) {
      requireRole(c.roles, roles);
      check(from.includes(i.state), 'Action unavailable in this state.');
      state = to;
    }
    function reason() {
      check(v.notes, 'Enter a reason or observation.');
      return v.notes;
    }
    if (['requirements', 'cases', 'plans'].includes(kind)) {
      const writers = [...kinds[kind].roles],
        reviewers = kind === 'requirements' ? ['PM', 'QL'] : ['QL'];
      switch (v.action) {
        case 'submit':
          allow(['Draft'], writers, 'In Review');
          check((d.editorId || i.authorId) === c.actor, 'Only the author can submit.');
          if (kind === 'plans') {
            // FR-05-01: a plan cannot enter review without scope.
            check((d.requirements?.length || 0) + (d.modules?.length || 0) > 0, 'Select requirements or modules for the plan scope.');
            check(!d.startDate || !d.endDate || d.startDate <= d.endDate, 'End date precedes start date.');
          }
          break;
        case 'approve':
        case 'reject':
          allow(['In Review'], reviewers, v.action === 'approve' ? 'Approved' : 'Rejected');
          check((d.editorId || i.authorId) !== c.actor, 'An independent reviewer is required.');
          d.reviewNote = reason();
          if (kind === 'plans' && v.action === 'reject') state = 'Draft';
          if (kind === 'requirements' && v.action === 'approve') after.push(() => this.flagLinkedCases(c, i));
          break;
        case 'revise': {
          allow(kind === 'cases' ? ['Approved', 'Rejected', 'Draft', 'Needs Review'] : ['Approved', 'Rejected', 'Draft'], writers, 'Draft');
          const form = kinds[kind].form;
          const shape: Record<string, z.ZodType> = form.shape;
          const input = { ...v.data };
          const clear = Object.keys(input).filter(field => {
            if (input[field] !== null || !Object.hasOwn(shape, field)) return false;
            const absent = shape[field].safeParse(undefined);
            return absent.success && absent.data === undefined;
          });
          for (const field of clear) delete input[field];
          const next = parse(form as z.ZodType<Fields>, input);
          // Omitted values are retained. Explicit null clears an optional field.
          for (const field of Object.keys(next)) if (!Object.hasOwn(input, field)) delete next[field];
          if (kind === 'requirements') await assertAcyclic(c, 'requirements', i.id, next.dependsOn || []);
          if (kind === 'cases') await this.validateCustom(c, next.custom);
          const before = { ...d };
          for (const field of clear) delete d[field];
          if (clear.includes('sharedSteps')) delete d.sharedSnapshot;
          Object.assign(d, next);
          await this.validateReferences(c, kind, d, before);
          if (kind === 'plans') {
            if (d.likelihood && d.impact) d.riskScore = d.likelihood * d.impact;
            else delete d.riskScore;
          }
          if (kind === 'cases') after.push(() => this.flagMappings(c, i));
          d.editorId = c.actor;
          title = v.title || title;
          break;
        }
        case 'archive':
          allow(['Draft', 'Rejected', 'Approved', 'Completed', 'Needs Review'], writers, 'Archived');
          d.archiveReason = reason();
          if (kind === 'cases') after.push(() => this.flagMappings(c, i));
          break;
        case 'complete': {
          check(kind === 'plans', 'Only plans can be completed.');
          allow(['Active'], writers, 'Completed');
          check(!(await c.tx.item.count({ where: { projectId: c.projectId, kind: 'cycles', state: { in: ['Active', 'Draft'] }, data: { path: ['planId'], equals: i.id } } })), 'Close or cancel outstanding cycles.');
          break;
        }
        case 'activate':
          check(kind === 'plans', 'Only plans have an active phase.');
          allow(['Approved'], writers, 'Active');
          break;
        case 'link': {
          check(kind === 'cases', 'Choose a reviewed case.');
          allow(['Approved'], ['QA', 'AE', 'QL'], 'Approved');
          const req = await find(c, v.requirementId, 'requirements');
          check(req.state === 'Approved', 'Choose an approved requirement.');
          await this.addLink(c, i, req);
          await event(c, 'Requirement linked · ' + req.key, i);
          await invalidate(c, i, req.id);
          return i;
        }
        case 'unlink': {
          check(kind === 'cases', 'Only case links can be removed.');
          allow(['Approved', 'Needs Review'], ['QA', 'AE', 'QL'], i.state);
          const req = await find(c, v.requirementId, 'requirements');
          const removed = await c.tx.link.updateMany({ where: { projectId: c.projectId, sourceId: i.id, targetId: req.id, removedAt: null }, data: { removedAt: clock.date(), removedBy: c.actor } });
          check(removed.count, 'This case is not linked to that requirement.');
          await event(c, 'Requirement unlinked · ' + req.key, i, reason());
          await invalidate(c, i, req.id);
          return i;
        }
        case 'confirm': {
          // FR-04-05: QL confirms a case flagged by a requirement revision and re-links it to the current revisions.
          check(kind === 'cases', 'Only cases are confirmed after review.');
          allow(['Needs Review'], ['QL'], 'Approved');
          check((d.editorId || i.authorId) !== c.actor, 'An independent reviewer is required.');
          d.reviewNote = reason();
          d.reviewReasons = [];
          // Flagging saved a new revision, so the links still belong to the version that was approved before it.
          const reviewed = await c.tx.version.findFirst({ where: { itemId: i.id, state: 'Approved' }, orderBy: { revision: 'desc' } });
          const old = await c.tx.link.findMany({ where: { projectId: c.projectId, sourceId: i.id, sourceRevision: { gte: reviewed?.revision ?? i.revision }, removedAt: null } });
          after.push(async () => {
            const current = await find(c, i.id, 'cases');
            for (const l of old) {
              const req = await c.tx.item.findFirst({ where: { projectId: c.projectId, id: l.targetId, kind: 'requirements', state: 'Approved' } });
              if (req) await this.addLink(c, current, req, true);
            }
          });
          break;
        }
        case 'clone': {
          check(kind === 'cases', 'Only cases can be cloned.');
          requireRole(c.roles, writers);
          check(i.state !== 'Archived', 'Archived cases cannot be cloned.');
          // FR-06-05: new identifier, Draft state, no links or execution outcomes.
          const copy: Fields = {};
          for (const k of Object.keys(kinds.cases.form.shape)) if (d[k] !== undefined) copy[k] = d[k];
          if (d.sharedSnapshot) copy.sharedSnapshot = d.sharedSnapshot;
          copy.clonedFrom = { id: i.id, key: i.key, revision: i.revision };
          const created = await this.insert(c, 'cases', (v.title || 'Copy of ' + i.title).slice(0, 160), 'Draft', copy);
          await event(c, 'Cloned to ' + created.key, i);
          return created;
        }
        default:
          throw new BadRequestException('Unknown design action.');
      }
    } else if (kind === 'modules') {
      if (v.action === 'archive') {
        allow(['Active'], ['PM'], 'Archived');
        d.reason = reason();
      } else if (v.action === 'depend') {
        allow(['Active'], ['PM'], 'Active');
        const deps = parse(z.array(uuid).max(50), v.data?.dependsOn ?? []);
        await assertAcyclic(c, 'modules', i.id, deps);
        d.dependsOn = deps;
      } else throw new BadRequestException('Unknown module action.');
    } else if (kind === 'suites') {
      if (v.action === 'archive') {
        allow(['Active'], [...kinds.suites.roles], 'Archived');
        d.reason = reason();
      } else if (v.action === 'move') {
        allow(['Active'], [...kinds.suites.roles], 'Active');
        let cursor = v.parentId || null;
        if (cursor) check((await find(c, cursor, 'suites')).state === 'Active', 'Choose an active parent folder.');
        for (let depth = 0; cursor; depth++) {
          check(cursor !== i.id && depth < 50, 'A folder cannot move beneath itself or its descendant.');
          cursor = fields(await find(c, cursor, 'suites')).parentId || null;
        }
        const siblings = await c.tx.item.findMany({ where: { projectId: c.projectId, kind, state: 'Active', id: { not: i.id }, title: { equals: i.title, mode: 'insensitive' } } });
        check(!siblings.some(s => (fields(s).parentId || null) === (v.parentId || null)), 'Name already exists in this location.');
        d.parentId = v.parentId || null;
      } else throw new BadRequestException('Unknown folder action.');
    } else if (kind === 'milestones') {
      if (v.action === 'complete') allow(['Planned'], ['PM'], 'Completed');
      else if (v.action === 'archive') {
        allow(['Planned', 'Completed'], ['PM'], 'Archived');
        d.reason = reason();
      } else throw new BadRequestException('Unknown milestone action.');
    } else if (kind === 'steps' || kind === 'fields') {
      if (v.action === 'retire') {
        allow(['Active'], [...kinds[kind].roles], 'Retired');
        d.reason = reason();
      } else if (v.action === 'revise' && kind === 'steps') {
        allow(['Active'], [...kinds.steps.roles], 'Active');
        const input = { ...v.data };
        if (input.notes === null) {
          delete input.notes;
          delete d.notes;
        }
        Object.assign(d, parse(kinds.steps.form, input));
      } else throw new BadRequestException('Unknown action.');
    } else if (kind === 'builds') {
      switch (v.action) {
        case 'retire':
          allow(['Registered', 'Available'], ['DEV'], 'Retired');
          d.reason = reason();
          break;
        case 'deploy': {
          allow(['Registered', 'Available'], ['DEV'], 'Available');
          const env = await find(c, v.environmentId, 'environments');
          check(env.state === 'Active', 'Environment is inactive.');
          const next = withDeployment(i, { environmentId: env.id, status: 'Available', at: clock.date().toISOString(), actor: c.actor, notes: v.notes });
          Object.assign(d, { deployments: next.deployments, environmentId: next.environmentId });
          state = next.state;
          break;
        }
        case 'unavailable':
        case 'remove': {
          requireRole(c.roles, ['DEV']);
          check(i.state === 'Available' || (v.action === 'remove' && i.state === 'Registered'), 'Action unavailable in this state.');
          const why = reason();
          const targets = v.environmentId ? [v.environmentId] : (d.deployments || [{ environmentId: d.environmentId }]).map((x: Fields) => x.environmentId).filter(Boolean);
          let next = { state: i.state, deployments: d.deployments, environmentId: d.environmentId };
          for (const envId of targets) {
            next = withDeployment({ ...i, state: next.state, data: { ...d, deployments: next.deployments } } as Item, {
              environmentId: envId,
              status: v.action === 'remove' ? 'Removed' : 'Unavailable',
              at: clock.date().toISOString(),
              actor: c.actor,
              notes: why,
            });
          }
          Object.assign(d, { deployments: next.deployments, environmentId: next.environmentId, unavailableReason: why });
          state = next.state;
          break;
        }
        case 'correct':
          allow(['Registered', 'Available', 'Retired'], ['DEV'], i.state);
          d.notes = reason();
          break;
        case 'associate': {
          // FR-10-04: association never declares a defect verified or a requirement satisfied.
          allow(['Registered', 'Available'], ['DEV', 'PM'], i.state);
          if (v.requirementId) d.requirementIds = [...new Set([...(d.requirementIds || []), (await find(c, v.requirementId, 'requirements')).id])];
          if (v.defectId) d.fixedDefects = [...new Set([...(d.fixedDefects || []), (await find(c, v.defectId, 'defects')).id])];
          check(v.requirementId || v.defectId, 'Choose a requirement or defect.');
          break;
        }
        default:
          throw new BadRequestException('Unknown build action.');
      }
    } else if (kind === 'environments') {
      if (v.action === 'deactivate') allow(['Active'], ['PM', 'RM'], 'Inactive');
      else if (v.action === 'activate') allow(['Inactive'], ['PM', 'RM'], 'Active');
      else throw new BadRequestException('Unknown environment action.');
    } else if (kind === 'cycles') {
      if (v.action === 'start') {
        allow(['Draft'], ['QL'], 'Active');
        const build = await find(c, d.buildId, 'builds');
        check(deployedTo(build, d.environmentId), 'Deploy build to cycle environment first.');
        const plan = await find(c, d.planId, 'plans');
        check(plan.state === 'Active', 'Activate the plan first.');
        // FR-07-02: freeze only reviewed, current case versions.
        const slots = await c.tx.item.findMany({ where: { projectId: c.projectId, kind: 'slots', data: { path: ['cycleId'], equals: i.id } } });
        check(slots.length, 'Add at least one execution slot before starting.');
        const cases = new Map((await c.tx.item.findMany({ where: { projectId: c.projectId, kind: 'cases', id: { in: slots.map(s => fields(s).caseId as string) } } })).map(x => [x.id, x]));
        const outdated = slots.filter(s => {
          const t = cases.get(fields(s).caseId);
          return t?.state !== 'Approved' || t.revision !== fields(s).caseRevision;
        });
        check(!outdated.length, 'These slots use a case version that is no longer approved: ' + outdated.slice(0, 10).map(s => s.key).join(', ') + '.');
      } else if (v.action === 'close') {
        allow(['Active'], ['QL'], 'Closed');
        check(!(await c.tx.item.count({ where: { projectId: c.projectId, kind: 'slots', state: { in: ['Not Run', 'In Progress'] }, data: { path: ['cycleId'], equals: i.id } } })), 'Complete every slot before closing.');
        d.notes = reason();
      } else if (v.action === 'cancel') {
        allow(['Active', 'Draft'], ['QL'], 'Cancelled');
        d.notes = reason();
      } else if (v.action === 'reopen') {
        // FR-07-08: reopening records a reason; affected releases are invalidated below.
        allow(['Closed'], ['QL'], 'Active');
        d.reopenReason = reason();
      } else throw new BadRequestException('Unknown cycle action.');
    } else if (kind === 'slots') {
      const cycle = await find(c, d.cycleId, 'cycles');
      check(cycle.state === 'Active', 'Cycle is closed.');
      if (v.action === 'reassign') {
        requireRole(c.roles, ['QL']);
        d.assigneeId = await member(c, v.assigneeId, ['QA', 'AE']);
        d.reason = reason();
      } else if (v.action === 'approve-skip') {
        allow(['Skipped'], ['QL'], 'Skipped');
        check(!d.mandatory, 'Mandatory skips cannot be approved.');
        check(deployedTo(await find(c, d.buildId, 'builds'), d.environmentId), 'Candidate is unavailable.');
        d.skipApproved = true;
        d.reviewNote = reason();
      } else if (v.action === 'correct') {
        // FR-07-06: QL appends a superseding attempt; the previous attempt stays in history.
        allow(['Passed', 'Failed', 'Blocked', 'Skipped'], ['QL'], v.outcome || '');
        check(v.outcome, 'Select an outcome.');
        const build = await find(c, d.buildId, 'builds');
        check(deployedTo(build, d.environmentId), 'Candidate is unavailable.');
        d.correction = { actor: c.actor, reason: reason(), from: i.state, at: clock.date().toISOString() };
        d.observation = v.notes;
        d.attempt = (d.attempt || 0) + 1;
        d.skipApproved = false;
      } else {
        requireRole(c.roles, ['QA', 'AE']);
        check(d.assigneeId === c.actor, 'This slot belongs to another tester.');
        const build = await find(c, d.buildId, 'builds');
        check(deployedTo(build, d.environmentId), 'Candidate is unavailable.');
        if (v.action === 'retest') {
          allow(['Passed', 'Failed', 'Skipped', 'Blocked'], ['QA', 'AE'], 'In Progress');
        } else {
          check(v.action === 'record' && v.outcome, 'Select an outcome.');
          allow(['Not Run', 'In Progress'], ['QA', 'AE'], v.outcome);
          d.observation = reason();
          d.attempt = (d.attempt || 0) + 1;
        }
        d.skipApproved = false;
      }
    } else if (kind === 'defects') {
      switch (v.action) {
        case 'triage':
          allow(['New', 'Deferred', 'Rejected', 'Duplicate'], ['PM', 'QL'], 'Triaged');
          if (i.state !== 'New') {
            // §6.2: reconsidering a disposition needs a reason and drops the earlier disposition.
            d.reason = reason();
            delete d.canonicalId;
            delete d.reviewDate;
          }
          break;
        case 'classify': {
          requireRole(c.roles, ['PM', 'QL']);
          check(v.severity || v.priority || v.rootCause, 'Choose a severity, priority or root cause.');
          d.reason = reason();
          if (v.priority) d.priority = v.priority;
          if (v.rootCause) d.rootCause = v.rootCause;
          if (v.severity) {
            if (d.severity === 'Critical' && v.severity !== 'Critical') d.pendingDisposition = { action: 'downgrade', severity: v.severity, actor: c.actor, reason: d.reason };
            else d.severity = v.severity;
          }
          break;
        }
        case 'reject':
        case 'duplicate': {
          allow(['Triaged'], ['PM', 'QL'], 'Triaged');
          const why = reason();
          let canonical;
          if (v.action === 'duplicate') {
            canonical = await find(c, v.duplicateId, 'defects');
            check(canonical.id !== i.id && !['Duplicate', 'Rejected', 'Deferred', 'Verified', 'Closed'].includes(canonical.state), 'Choose an open canonical defect.');
            const severity = ['Trivial', 'Minor', 'Major', 'Critical'];
            check(severity.indexOf(fields(canonical).severity) >= severity.indexOf(d.severity), 'Canonical defect must retain the reported severity.');
          }
          if (d.severity === 'Critical') {
            d.pendingDisposition = { actor: c.actor, action: v.action, reason: why, canonicalId: canonical?.id || null };
          } else {
            state = v.action === 'duplicate' ? 'Duplicate' : 'Rejected';
            d.reason = why;
            if (canonical) d.canonicalId = canonical.id;
          }
          break;
        }
        case 'confirm-disposition': {
          requireRole(c.roles, ['QL']);
          const pending = d.pendingDisposition;
          check(pending && pending.actor !== c.actor && i.authorId !== c.actor, 'Independent QA Lead confirmation required.');
          if (pending.action === 'downgrade') d.severity = pending.severity;
          else {
            check(i.state === 'Triaged', 'Triage the defect first.');
            if (pending.action === 'duplicate') {
              const canonical = await find(c, pending.canonicalId, 'defects');
              check(fields(canonical).severity === 'Critical' && !['Verified', 'Closed', 'Duplicate', 'Rejected', 'Deferred'].includes(canonical.state), 'Canonical Critical defect must remain open.');
              d.canonicalId = canonical.id;
            }
            state = pending.action === 'duplicate' ? 'Duplicate' : 'Rejected';
          }
          d.reason = reason();
          d.pendingDisposition = null;
          break;
        }
        case 'assign':
          allow(['Triaged', 'Reopened'], ['PM', 'QL'], 'Assigned');
          d.assigneeId = await member(c, v.assigneeId, ['DEV']);
          break;
        case 'reassign':
          // KL-11, owner decision: open work can go to another developer, for example when the present one is suspended.
          allow(['Assigned', 'In Progress', 'Fixed'], ['PM', 'QL'], 'Assigned');
          check(v.assigneeId !== d.assigneeId, 'Choose another developer.');
          d.assigneeId = await member(c, v.assigneeId, ['DEV']);
          d.reason = reason();
          // The next developer starts again, so an earlier fix no longer counts. It stays in the history.
          delete d.fixedBuildId;
          delete d.fixerId;
          delete d.fixNotes;
          break;
        case 'start':
        case 'fix':
        case 'request-retest': {
          const steps: Record<string, string[]> = { start: ['Assigned', 'In Progress'], fix: ['In Progress', 'Fixed'], 'request-retest': ['Fixed', 'Ready for Retest'] };
          const [from, to] = steps[v.action];
          allow([from], ['DEV'], to);
          check(d.assigneeId === c.actor, 'Only the assigned developer may change this defect.');
          if (v.action === 'fix') {
            const build = await find(c, v.buildId, 'builds');
            d.fixedBuildId = build.id;
            d.fixerId = c.actor;
            d.fixNotes = reason();
          }
          break;
        }
        case 'verify':
        case 'reopen': {
          allow(v.action === 'verify' ? ['Ready for Retest'] : ['Ready for Retest', 'Closed', 'Verified'], ['QA', 'AE', 'QL'], v.action === 'verify' ? 'Verified' : 'Reopened');
          check(c.actor !== d.fixerId, 'An independent tester is required.');
          const slot = await find(c, v.slotId, 'slots'),
            old = d.slotId ? await find(c, d.slotId, 'slots') : null;
          // A failed retest is judged on the fixed build. A Verified or Closed defect may reopen on any later evidence (§6.2).
          const anyBuild = v.action === 'reopen' && i.state !== 'Ready for Retest';
          check(
            slot.state === (v.action === 'verify' ? 'Passed' : 'Failed') && (anyBuild || fields(slot).buildId === d.fixedBuildId) && (!old || fields(slot).caseId === fields(old).caseId),
            anyBuild ? 'Choose a failed attempt of the same case.' : 'Choose matching retest evidence on the fixed build.',
          );
          // BR-13: a pass counts only in the environment where the defect was reported. Production itself cannot be retested before a release.
          if (v.action === 'verify' && d.environmentId && !d.postRelease) check(fields(slot).environmentId === d.environmentId, 'Retest in the environment where the defect was reported.');
          if (anyBuild && d.retestAt) {
            const at = await c.tx.version.findFirst({ where: { itemId: slot.id, revision: slot.revision } });
            check(at && at.createdAt.getTime() > Date.parse(d.retestAt), 'Reopening needs failure evidence recorded after the verification.');
          }
          const attempt = await c.tx.version.findFirst({ where: { itemId: slot.id, action: { in: ['record', 'correct', 'Automation accepted'] }, revision: slot.revision } });
          check(attempt && attempt.actorId !== d.fixerId, 'Record an independent retest first.');
          d.retestSlotId = slot.id;
          d.retestRevision = slot.revision;
          d.retestNote = reason();
          d.retestAt = clock.date().toISOString();
          if (v.action === 'reopen') d.reopenCount = (d.reopenCount || 0) + 1;
          break;
        }
        case 'close':
          allow(['Verified'], ['QA', 'AE', 'QL'], 'Closed');
          break;
        case 'defer':
          allow(['Triaged'], ['PM', 'QL'], 'Deferred');
          check(d.severity !== 'Critical', 'Critical defects cannot be deferred.');
          d.reason = reason();
          check(v.reviewDate, 'Choose a review date.');
          d.reviewDate = v.reviewDate;
          break;
        case 'link-attempt': {
          requireRole(c.roles, ['QA', 'AE', 'QL', 'PM']);
          check(!['Closed', 'Rejected', 'Duplicate'].includes(i.state), 'Action unavailable in this state.');
          const slot = await find(c, v.slotId, 'slots');
          const attempts = (d.attempts as Fields[]) || [];
          check(!attempts.some(a => a.slotId === slot.id && a.revision === slot.revision), 'This attempt is already linked.');
          d.attempts = [...attempts, { slotId: slot.id, revision: slot.revision }];
          break;
        }
        case 'link-release': {
          requireRole(c.roles, ['PM', 'QL', 'RM']);
          const rel = await find(c, v.releaseId, 'releases');
          d.releaseId = rel.id;
          d.postRelease = deployedReleaseStates.includes(rel.state);
          break;
        }
        default:
          throw new BadRequestException('Unknown defect action.');
      }
    } else if (kind === 'automation') {
      check(i.state !== 'Unmatched', 'Unmatched runs cannot become release evidence.');
      if (v.action === 'accept') {
        allow(['Imported', 'Partially accepted'], ['AE', 'QL'], 'Partially accepted');
        await this.acceptResult(c, i, d, v.externalName, v.slotId);
      } else if (v.action === 'accept-mapped') {
        allow(['Imported', 'Partially accepted'], ['AE', 'QL'], 'Partially accepted');
        const mapped = Object.entries((d.matches as Record<string, Fields>) || {}).filter(([name, m]) => m.status === 'mapped' && !d.accepted?.[name]);
        check(mapped.length, 'No unaccepted mapped results.');
        for (const [name, m] of mapped) await this.acceptResult(c, i, d, name, m.slotId);
      } else throw new BadRequestException('Choose the accept action.');
      if (Object.keys(d.accepted).length === d.results.length) state = 'Accepted';
    } else if (kind === 'mappings') {
      if (v.action === 'retire') {
        allow(['Active'], ['AE', 'QL'], 'Retired');
        d.reason = reason();
      } else if (v.action === 'refresh') {
        allow(['Active'], ['AE', 'QL'], 'Active');
        const test = await find(c, d.caseId, 'cases');
        check(test.state === 'Approved', 'Map only a reviewed case version.');
        d.caseRevision = test.revision;
        d.needsReview = false;
      } else throw new BadRequestException('Unknown mapping action.');
    } else if (kind === 'delegations') {
      check(v.action === 'revoke', 'Unknown delegation action.');
      allow(['Active'], ['QL', 'RM'], 'Revoked');
      check(i.authorId === c.actor, 'Only the delegating member can revoke.');
      d.reason = reason();
    } else if (kind === 'comments' && v.action === 'correct') {
      requireRole(c.roles, kinds.comments.roles);
      check(i.authorId === c.actor, 'Only the author may correct this comment.');
      d.notes = reason();
      state = 'Edited';
    } else if (kind === 'policies') {
      if (v.action === 'publish') {
        allow(['Draft'], ['QL'], 'Published');
        for (const old of await c.tx.item.findMany({ where: { kind, projectId: c.projectId, state: 'Published' } })) await save(c, old, 'Policy superseded', 'Superseded', fields(old));
      } else if (v.action === 'revise') {
        // FR-12-01: only drafts can change; a published version is immutable.
        allow(['Draft'], ['QL'], 'Draft');
        const next = parse(kinds.policies.form, v.data);
        for (const field of ['blockingGroup', 'advisoryGroup'] as const) if (next[field] !== undefined) next[field] = readGroup(next[field]);
        Object.keys(d).forEach(k => delete d[k]);
        Object.assign(d, next);
      } else throw new BadRequestException('Unknown policy action.');
    } else if (kind === 'releases') {
      await this.releaseCommand(c, i, d, v, allow, reason, s => (state = s));
    } else throw new BadRequestException('Action unavailable.');
    const result = await save(c, i, v.action, state, d, title, v.notes ?? null);
    for (const step of after) await step();
    await invalidate(c, result);
    await notify(c.tx, c.projectId, c.actor, result, v.action);
    return result;
  }

  private async addLink(c: Context, testCase: Item, req: Item, quiet = false) {
    const key = { sourceId: testCase.id, targetId: req.id, sourceRevision: testCase.revision, targetRevision: req.revision };
    const existing = await c.tx.link.findUnique({ where: { sourceId_targetId_sourceRevision_targetRevision: key } });
    if (existing && !existing.removedAt) {
      if (quiet) return;
      throw new ConflictException('This case version is already linked to that requirement revision.');
    }
    if (existing) await c.tx.link.update({ where: { sourceId_targetId_sourceRevision_targetRevision: key }, data: { removedAt: null, removedBy: null } });
    else await c.tx.link.create({ data: { ...key, projectId: c.projectId } });
  }

  /** FR-04-05: approving a new requirement revision flags currently linked cases for review. */
  private async flagLinkedCases(c: Context, before: Item) {
    const req = await find(c, before.id, 'requirements');
    const links = await c.tx.link.findMany({ where: { projectId: c.projectId, targetId: req.id, removedAt: null, targetRevision: { lt: req.revision } } });
    for (const sourceId of [...new Set(links.map(l => l.sourceId))]) {
      const testCase = await c.tx.item.findFirst({ where: { projectId: c.projectId, id: sourceId, kind: 'cases', state: 'Approved' } });
      if (!testCase || !links.some(l => l.sourceId === sourceId && l.sourceRevision === testCase.revision)) continue;
      const data = { ...fields(testCase), reviewReasons: [...((fields(testCase).reviewReasons as Fields[]) || []), { requirementId: req.id, key: req.key, revision: req.revision }] };
      const flagged = await save(c, testCase, 'Needs review · ' + req.key, 'Needs Review', data);
      await invalidate(c, flagged);
      await notify(c.tx, c.projectId, c.actor, flagged, 'requirement-change');
    }
  }

  /** FR-06-10: a mapping to a superseded case version is flagged until it is refreshed or retired. */
  private async flagMappings(c: Context, testCase: Item) {
    const mappings = await c.tx.item.findMany({ where: { projectId: c.projectId, kind: 'mappings', state: 'Active', data: { path: ['caseId'], equals: testCase.id } } });
    for (const m of mappings) if (!fields(m).needsReview) await save(c, m, 'Mapping needs review · ' + testCase.key, m.state, { ...fields(m), needsReview: true });
  }

  private async acceptResult(c: Context, run: Item, d: Fields, externalName: string | undefined, slotId: string | undefined) {
    const slot = await find(c, slotId, 'slots'),
      f = fields(slot),
      test = await find(c, f.caseId, 'cases'),
      cycle = await find(c, f.cycleId, 'cycles');
    const entry = (d.results as Fields[]).find(r => r.name === externalName);
    check(entry && !d.accepted?.[entry.name], 'Choose an unaccepted result.');
    const match = (d.matches as Record<string, Fields> | undefined)?.[entry.name];
    check(!match || !['quarantined', 'ambiguous', 'stale'].includes(match.status), 'Quarantined results cannot be accepted.');
    // FR-15-03 / BR-13: only one active mapping makes a result evidence, and only for the mapped case version.
    // It is read now, not at import, so a test mapped after the import can still be accepted (E2E-11).
    const mappings = await c.tx.item.findMany({
      where: { projectId: c.projectId, kind: 'mappings', state: 'Active', AND: [{ data: { path: ['externalName'], equals: entry.name } }, { data: { path: ['provider'], equals: d.provider } }] },
    });
    check(mappings.length, 'This external test is not mapped. Map it to a reviewed case first.');
    check(mappings.length === 1, 'This external test has several active mappings. Retire the extra ones first.');
    check(mappings.every(m => fields(m).caseId === test.id && fields(m).caseRevision === test.revision), 'This external test is mapped to a different case version.');
    check(
      f.category === 'Automation' && cycle.state === 'Active' && test.state === 'Approved' && test.revision === f.caseRevision && f.buildId === d.buildId && f.environmentId === d.environmentId,
      'Mapping must match current approved case, candidate, environment and automation slot.',
    );
    check(!Object.values(d.accepted || {}).some((a: any) => a.slotId === slot.id), 'This slot already has an accepted result in this run.');
    const mapped = await save(c, slot, 'Automation accepted', entry.outcome, {
      ...f,
      observation: entry.observation,
      skipApproved: false,
      runId: run.id,
      externalName: entry.name,
      attempt: (f.attempt || 0) + 1,
    });
    d.accepted = { ...d.accepted, [entry.name]: { slotId: slot.id, caseId: test.id, caseRevision: test.revision, attemptRevision: mapped.revision, actor: c.actor } };
    await invalidate(c, mapped);
  }

  private async releaseCommand(c: Context, i: Item, d: Fields, v: Command, allow: (from: string[], roles: string[], to: string) => void, reason: () => string, setState: (s: string) => void) {
    const decisionOf = (who: { delegatedFrom: string | null }) => ({
      actor: c.actor,
      delegatedFrom: who.delegatedFrom,
      time: clock.date().toISOString(),
      evaluationId: d.evaluation?.id ?? null,
      fingerprint: d.evaluation?.fingerprint ?? null,
      readiness: d.readiness,
      baseline: d.baseline,
      policyRevision: d.policyRevision,
    });
    switch (v.action) {
      case 'develop':
        allow(['Draft'], ['PM', 'RM'], 'In Development');
        break;
      case 'baseline': {
        allow(['In Development', 'Ready for QA', 'Testing', 'QA Review', 'Release Review', 'Authorized'], ['PM', 'RM'], 'Ready for QA');
        const build = await find(c, v.buildId, 'builds'),
          env = await find(c, v.environmentId, 'environments'),
          policy = await find(c, v.policyId, 'policies');
        check(deployedTo(build, env.id) && env.state === 'Active' && policy.state === 'Published', 'Choose an available candidate, active environment and published policy.');
        check(v.requirements?.length && v.slots?.length, 'Select requirements and execution slots.');
        const requirements = [],
          slots = [...new Set(v.slots)],
          canonical = new Set<string>();
        for (const id of new Set(v.requirements)) {
          const r = await find(c, id, 'requirements');
          check(r.state === 'Approved', 'Scope must contain only approved requirements.');
          requirements.push({ id, revision: r.revision });
        }
        const chosen = new Map((await c.tx.item.findMany({ where: { projectId: c.projectId, kind: 'slots', id: { in: slots } } })).map(s => [s.id, s]));
        for (const id of slots) {
          const s = chosen.get(id);
          if (!s) throw new NotFoundException('Record unavailable.');
          const f = fields(s);
          check(f.buildId === build.id && f.environmentId === env.id, 'Slot candidate or environment mismatch.');
          const k = [f.caseId, f.caseRevision, f.dataset, f.category].join('|');
          check(!canonical.has(k), 'Duplicate canonical slot.');
          canonical.add(k);
        }
        // FR-11-02: freeze the defect associations known at baseline time.
        const defects = await c.tx.item.findMany({ where: { projectId: c.projectId, kind: 'defects', state: { notIn: ['Closed', 'Verified', 'Rejected', 'Duplicate'] } } });
        const frozen = defects
          .filter(x => fields(x).severity === 'Critical' || fields(x).buildId === build.id || fields(x).releaseId === i.id)
          .map(x => ({ id: x.id, key: x.key, state: x.state, severity: fields(x).severity, priority: fields(x).priority }));
        Object.assign(d, invalidateDecisions(d, 'New baseline'), {
          buildId: build.id,
          environmentId: env.id,
          policyId: policy.id,
          policyRevision: policy.revision,
          requirements,
          slots,
          defects: frozen,
          baseline: (d.baseline || 0) + 1,
          readiness: (d.readiness || 0) + 1,
        });
        break;
      }
      case 'test': {
        allow(['Ready for QA'], ['QL'], 'Testing');
        const slots = await c.tx.item.findMany({ where: { id: { in: d.slots }, projectId: c.projectId } });
        for (const cycleId of new Set(slots.map(s => fields(s).cycleId as string))) check((await find(c, cycleId, 'cycles')).state === 'Active', 'Open the scoped cycles first.');
        break;
      }
      case 'evaluate': {
        allow(['Testing', 'QA Review', 'Release Review', 'Authorized'], ['QL', 'RM'], i.state);
        const result = await recordEvaluation(c.tx, i, c.actor, 'manual');
        d.evaluation = { ...result, readinessRevision: d.readiness, baseline: d.baseline, policyRevision: d.policyRevision };
        break;
      }
      case 'review':
      case 'signoff':
      case 'authorize':
      case 'deploy': {
        const phases: Record<string, [string, string, 'QL' | 'RM']> = {
          review: ['Testing', 'QA Review', 'QL'],
          signoff: ['QA Review', 'Release Review', 'QL'],
          authorize: ['Release Review', 'Authorized', 'RM'],
          deploy: ['Authorized', 'Released', 'RM'],
        };
        const [from, to, role] = phases[v.action];
        check(i.state === from, 'Action unavailable in this state.');
        const who = await approver(c, role);
        setState(to);
        // FR-13-05 / §6.6: recheck authoritative evidence inside the same locked transaction.
        const fresh = await recordEvaluation(c.tx, i, c.actor, v.action);
        check(
          d.evaluation?.readinessRevision === d.readiness && fresh.readiness === 'Eligible' && d.evaluation?.fingerprint === fresh.fingerprint,
          'Run a current passing evaluation first.',
        );
        if (v.evaluationId) check(v.evaluationId === d.evaluation.id, 'The evaluation you reviewed is no longer current.');
        const build = await find(c, d.buildId, 'builds');
        if (v.action !== 'review') check(build.authorId !== c.actor && build.authorId !== who.delegatedFrom, 'Candidate submitter cannot approve.');
        const decision = decisionOf(who);
        if (v.action === 'signoff') {
          d.signoff = decision;
          appendDecision(d, { ...decision, type: 'signoff', remarks: v.notes ?? null });
        }
        if (v.action === 'authorize' || v.action === 'deploy') {
          const s = d.signoff as Fields | null;
          // BR-20 / §6.6: a decision holds only for the exact evidence it was made on, even after a re-evaluation.
          check(s && s.readiness === d.readiness && s.fingerprint === fresh.fingerprint, 'Current independent sign-off required.');
          const qa = [s.actor, s.delegatedFrom].filter(Boolean);
          check(!qa.includes(c.actor) && !(who.delegatedFrom && qa.includes(who.delegatedFrom)), 'Current independent sign-off required.');
          await authorityHolds(c, s, 'QL');
        }
        if (v.action === 'authorize') {
          d.authorization = decision;
          appendDecision(d, { ...decision, type: 'authorization', remarks: v.notes ?? null });
        }
        if (v.action === 'deploy') {
          const a = d.authorization as Fields | null;
          check(a && a.readiness === d.readiness && a.fingerprint === fresh.fingerprint, 'Current authorization required.');
          await authorityHolds(c, a, 'RM');
          d.finalReport = fresh;
          d.deployment = { ...decision, notes: reason() };
          appendDecision(d, { ...decision, type: 'deployment', status: 'Recorded', remarks: v.notes ?? null });
          consumeDecisions(d);
        }
        break;
      }
      case 'reject': {
        allow(['QA Review', 'Release Review'], i.state === 'QA Review' ? ['QL'] : ['RM'], 'Testing');
        const why = reason();
        appendDecision(d, { ...decisionOf({ delegatedFrom: null }), type: 'rejection', status: 'Recorded', remarks: why });
        Object.assign(d, invalidateDecisions(d, 'Rejected · ' + why), { reason: why });
        break;
      }
      case 'acknowledge':
        requireRole(c.roles, ['QL', 'RM']);
        check(d.evaluation && d.evaluation.readinessRevision === d.readiness, 'Evaluate this baseline first.');
        d.acknowledgements = [...(d.acknowledgements || []), { reason: reason(), actor: c.actor, baseline: d.baseline, readiness: d.readiness, evaluationId: d.evaluation.id, time: clock.date().toISOString() }];
        break;
      case 'cancel': {
        allow(['Draft', 'In Development', 'Ready for QA', 'Testing', 'QA Review', 'Release Review', 'Authorized'], ['PM', 'RM'], 'Cancelled');
        const why = reason();
        Object.assign(d, invalidateDecisions(d, 'Release cancelled'), { reason: why });
        // Cycles remain project records. Detach them from the cancelled candidate but keep its version history.
        d.retiredSlots = d.slots || [];
        d.slots = [];
        break;
      }
      case 'post-review':
        allow(['Released'], ['PM', 'RM'], 'Post-release Review');
        d.notes = reason();
        break;
      case 'complete':
        allow(['Post-release Review'], ['PM', 'RM'], 'Completed');
        d.notes = reason();
        break;
      case 'rollback':
        allow(['Released', 'Post-release Review', 'Completed'], ['RM'], 'Rolled Back');
        d.notes = reason();
        break;
      case 'link-defect': {
        // FR-11-08: production defects are linked to the released record, never erasing it.
        allow(['Released', 'Post-release Review', 'Completed', 'Rolled Back'], ['PM', 'RM', 'QL'], i.state);
        const defect = await find(c, v.defectId, 'defects');
        await save(c, defect, 'Linked to release · ' + i.key, defect.state, { ...fields(defect), releaseId: i.id, postRelease: true });
        d.postReleaseDefects = [...new Set([...((d.postReleaseDefects as string[]) || []), defect.id])];
        break;
      }
      default:
        throw new BadRequestException('Unknown release action.');
    }
  }
}

export type { Decision };
