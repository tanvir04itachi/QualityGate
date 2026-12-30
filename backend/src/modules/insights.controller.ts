import { BadRequestException, Body, Controller, Get, NotFoundException, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Item, Prisma } from '@prisma/client';
import { z } from 'zod';
import { Db } from '../common/db';
import { ActorRequest, SessionGuard } from '../common/guard';
import { bounded } from '../common/bounded';
import { parse, uuid } from '../common/validation';
import { assess, decide, percent, readGroup, Rational } from './policy';
import { activeDefect, computeSlots, evaluate, fields, Fields, ratio } from './readiness';
import { readers } from './project.controller';
import { suggest } from './regression.controller';
import { requireRole, scope } from './workflow.service';
import { clock } from '../common/clock';

const everyone = [...readers, 'ST'];
const outcomes = ['Not Run', 'In Progress', 'Passed', 'Failed', 'Blocked', 'Skipped'];

function distribution(slots: Item[]) {
  const counts = Object.fromEntries(outcomes.map(o => [o, 0])) as Record<string, number>;
  for (const s of slots) counts[s.state] = (counts[s.state] || 0) + 1;
  const m = computeSlots(slots);
  // FR-07-09 / FR-16-01: every percentage is shown with its numerator and denominator; empty → null (N/A).
  return {
    counts,
    total: m.total,
    remaining: counts['Not Run'] + counts['In Progress'],
    completion: { value: m.completion, numerator: m.accounted, denominator: m.total },
    passRate: { value: m.passRate, numerator: m.passed, denominator: m.total - m.skipped },
    approvedSkips: m.skipped,
  };
}

const dataEq = (path: string, value: string): Prisma.ItemWhereInput => ({ data: { path: [path], equals: value } });

@Controller('projects/:projectId')
@UseGuards(SessionGuard)
export class InsightsController {
  constructor(readonly db: Db) {}

  private slotGroups(p: string) {
    return this.db.$queryRaw<{ state: string; n: number; data: Fields }[]>`
      SELECT state, count(*)::int AS n, jsonb_build_object('assigneeId', data->'assigneeId', 'cycleId', data->'cycleId', 'category', data->'category', 'mandatory', data->'mandatory', 'skipApproved', data->'skipApproved') AS data
      FROM "Item" WHERE "projectId" = ${p}::uuid AND kind = 'slots' GROUP BY 1, 3`;
  }

  private async scoped(p: string, r: ActorRequest, roles = everyone) {
    const c = await scope(this.db, p, r.actor.id);
    requireRole(c.roles, roles);
    return c;
  }

  /** Compatibility route for the workspace "impact" view: regression suggestions as a flat list. */
  @Get('impact') async impact(@Param('projectId', ParseUUIDPipe) p: string, @Req() r: ActorRequest) {
    await this.scoped(p, r, readers);
    const { suggestions } = await suggest(this.db, p);
    return suggestions.map(s => ({ caseId: s.caseId, title: `${s.key} · ${s.title}`, reason: s.reasons.map(x => x.text).join(' '), score: s.score, mandatory: s.mandatory, decision: s.decision }));
  }

  /** FR-03-05 project overview: counts, current release, members and (for audit roles) recent activity. */
  @Get('overview') async overview(@Param('projectId', ParseUUIDPipe) p: string, @Req() r: ActorRequest) {
    const c = await this.scoped(p, r);
    const [project, groups, releases, members] = await Promise.all([
      this.db.project.findUniqueOrThrow({ where: { id: p }, select: { id: true, key: true, name: true, description: true, platform: true, state: true, timezone: true, settings: true } }),
      this.db.item.groupBy({ by: ['kind', 'state'], where: { projectId: p }, _count: { _all: true } }),
      this.db.item.findMany({ where: { projectId: p, kind: 'releases' }, orderBy: { createdAt: 'desc' }, select: { id: true, key: true, title: true, state: true } }),
      this.db.grant.findMany({ where: { projectId: p, user: { active: true, memberships: { some: { active: true, org: { projects: { some: { id: p } } } } } } }, select: { role: true, user: { select: { id: true, name: true } } } }),
    ]);
    const counts: Record<string, Record<string, number>> = {};
    for (const g of groups) (counts[g.kind] ||= {})[g.state] = g._count._all;
    const audit = c.roles.some(x => ['PM', 'QL', 'RM', 'AU'].includes(x));
    const activity = audit
      ? await this.db.event.findMany({ where: { projectId: p }, take: 10, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: { action: true, target: true, createdAt: true, actor: { select: { name: true } } } })
      : [];
    const byUser = new Map<string, { id: string; name: string; roles: string[] }>();
    for (const m of members) {
      const entry = byUser.get(m.user.id) || { id: m.user.id, name: m.user.name, roles: [] };
      entry.roles.push(m.role);
      byUser.set(m.user.id, entry);
    }
    return {
      project,
      counts,
      currentRelease: releases.find(x => !['Released', 'Completed', 'Rolled Back', 'Cancelled', 'Post-release Review'].includes(x.state)) ?? null,
      members: [...byUser.values()],
      activity,
    };
  }

  /** FR-16-01/02/04: scoped dashboard with optional release, build, cycle, environment and time filters. */
  @Get('dashboard') async dashboard(@Param('projectId', ParseUUIDPipe) p: string, @Req() r: ActorRequest, @Query() raw: unknown) {
    await this.scoped(p, r);
    const q = parse(
      z.strictObject({ release: uuid.optional(), build: uuid.optional(), cycle: uuid.optional(), environment: uuid.optional(), from: z.iso.date().optional(), to: z.iso.date().optional() }),
      raw,
    );
    const release = q.release ? await this.db.item.findFirst({ where: { projectId: p, kind: 'releases', id: q.release } }) : null;
    if (q.release && !release) throw new NotFoundException();
    const and: Prisma.ItemWhereInput[] = [];
    if (release) and.push({ id: { in: (fields(release).slots as string[]) || [] } });
    if (q.build) and.push(dataEq('buildId', q.build));
    if (q.cycle) and.push(dataEq('cycleId', q.cycle));
    if (q.environment) and.push(dataEq('environmentId', q.environment));
    const time = q.from || q.to ? { updatedAt: { ...(q.from ? { gte: new Date(q.from + 'T00:00:00Z') } : {}), ...(q.to ? { lt: new Date(new Date(q.to + 'T00:00:00Z').getTime() + 86400000) } : {}) } } : {};
    const slots = await bounded('test slots', take => this.db.item.findMany({ where: { projectId: p, kind: 'slots', AND: and, ...time }, take }));
    const defects = (await bounded('defects', take => this.db.item.findMany({ where: { projectId: p, kind: 'defects' }, take }))).filter(activeDefect).filter(d => {
      const f = fields(d);
      return (!q.build || f.buildId === q.build) && (!release || f.severity === 'Critical' || f.releaseId === release.id || f.buildId === fields(release).buildId);
    });
    const bySeverity: Record<string, number> = { Critical: 0, Major: 0, Minor: 0, Trivial: 0 };
    for (const d of defects) bySeverity[fields(d).severity] = (bySeverity[fields(d).severity] || 0) + 1;
    const report = release ? (fields(release).finalReport ?? (fields(release).baseline ? await this.db.$transaction(tx => evaluate(tx, release), { isolationLevel: 'RepeatableRead' }) : null)) : null;
    return {
      scope: q,
      execution: distribution(slots),
      defects: { unresolved: defects.length, bySeverity, unverifiedCritical: defects.filter(d => fields(d).severity === 'Critical').map(d => ({ id: d.id, key: d.key, state: d.state, title: d.title })) },
      coverage: report ? report.metrics.coverage : null,
      readiness: report ? { status: report.readiness, failing: report.gates.filter((g: Fields) => !g.advisory && g.result !== 'PASS') } : null,
    };
  }

  /** FR-09-01..05: RTM for the project (current revisions) or for one release baseline. */
  @Get('rtm') async rtm(@Param('projectId', ParseUUIDPipe) p: string, @Req() r: ActorRequest, @Query('release') releaseId?: string) {
    await this.scoped(p, r);
    if (releaseId) {
      parse(uuid, releaseId);
      const release = await this.db.item.findFirst({ where: { projectId: p, kind: 'releases', id: releaseId } });
      if (!release) throw new NotFoundException();
      const d = fields(release);
      if (!d.baseline) return { scope: 'release', release: { id: release.id, key: release.key }, rows: [], coverage: null };
      const report = d.finalReport ?? (await this.db.$transaction(tx => evaluate(tx, release), { isolationLevel: 'RepeatableRead' }));
      return { scope: 'release', release: { id: release.id, key: release.key, buildId: d.buildId, policyId: d.policyId, policyRevision: d.policyRevision }, rows: report.rows, coverage: coverage(report.metrics.coverage) };
    }
    return this.projectRtm(p);
  }

  async projectRtm(p: string) {
    const requirements = await bounded('requirements', take => this.db.item.findMany({ where: { projectId: p, kind: 'requirements', state: { not: 'Archived' } }, orderBy: { key: 'asc' }, take }));
    const links = await bounded('links', take => this.db.link.findMany({ where: { projectId: p, removedAt: null, targetId: { in: requirements.map(x => x.id) } }, take }));
    const cases = await this.db.item.findMany({ where: { projectId: p, kind: 'cases', id: { in: [...new Set(links.map(l => l.sourceId))] } } });
    const casesById = new Map(cases.map(c => [c.id, c]));
    // Newest first: the first slot seen per case version is its current outcome.
    const latestSlot = new Map<string, Item>();
    for (const s of await bounded('test slots', take => this.db.item.findMany({ where: { projectId: p, kind: 'slots' }, orderBy: { updatedAt: 'desc' }, take }))) {
      const key = fields(s).caseId + '|' + fields(s).caseRevision;
      if (!latestSlot.has(key)) latestSlot.set(key, s);
    }
    const linksByRequirement = new Map<string, typeof links>();
    for (const l of links) linksByRequirement.set(l.targetId, [...(linksByRequirement.get(l.targetId) || []), l]);
    const defects = await bounded('defects', take => this.db.item.findMany({ where: { projectId: p, kind: 'defects' }, take }));
    const rows = requirements.map(req => {
      const approved = req.state === 'Approved';
      const reqLinks = linksByRequirement.get(req.id) || [];
      const valid = reqLinks.filter(l => l.targetRevision === req.revision && casesById.get(l.sourceId)?.state === 'Approved' && casesById.get(l.sourceId)?.revision === l.sourceRevision);
      // The latest slot per linked case version represents its current outcome.
      const latest = valid
        .map(l => latestSlot.get(l.sourceId + '|' + l.sourceRevision))
        .filter((s): s is Item => !!s);
      const linkedDefects = defects.filter(d => fields(d).requirementId === req.id);
      const passed = latest.some(s => s.state === 'Passed');
      const verified = passed && latest.length === valid.length && latest.every(s => s.state === 'Passed' || (s.state === 'Skipped' && !fields(s).mandatory && fields(s).skipApproved));
      const status = !approved
        ? 'Stale'
        : !valid.length
          ? reqLinks.length
            ? 'Stale'
            : 'Uncovered'
          : latest.some(s => s.state === 'Failed')
            ? 'Failed'
            : latest.some(s => s.state === 'Blocked')
              ? 'Blocked'
              : verified
                ? 'Passed'
                : !latest.length || latest.every(s => ['Not Run', 'In Progress'].includes(s.state))
                  ? 'Untested'
                  : 'Incomplete';
      return {
        id: req.id,
        key: req.key,
        title: req.title,
        revision: req.revision,
        state: req.state,
        current: approved,
        design: valid.length > 0,
        executed: latest.some(s => ['Passed', 'Failed', 'Blocked'].includes(s.state)),
        verified,
        status,
        cases: valid.map(l => ({ id: l.sourceId, key: casesById.get(l.sourceId)?.key, revision: l.sourceRevision })),
        slots: latest.map(s => ({ id: s.id, key: s.key, state: s.state, buildId: fields(s).buildId })),
        defects: linkedDefects.map(d => ({ id: d.id, key: d.key, state: d.state, severity: fields(d).severity, unresolved: activeDefect(d) })),
      };
    });
    const scoped = rows.filter(x => x.state === 'Approved');
    return {
      scope: 'project',
      rows,
      coverage: coverage({ requirements: scoped.length, designed: scoped.filter(x => x.design).length, executed: scoped.filter(x => x.executed).length, verified: scoped.filter(x => x.verified).length }),
    };
  }

  /** FR-07-09: cycle execution distribution, completion, pass rate, remaining tests and tester filter. */
  @Get('cycles/:cycleId/progress') async cycle(@Param('projectId', ParseUUIDPipe) p: string, @Param('cycleId', ParseUUIDPipe) id: string, @Req() r: ActorRequest, @Query('assignee') assignee?: string) {
    await this.scoped(p, r);
    if (assignee) parse(uuid, assignee);
    const cycle = await this.db.item.findFirst({ where: { projectId: p, kind: 'cycles', id } });
    if (!cycle) throw new NotFoundException();
    const all = await bounded('test slots', take => this.db.item.findMany({ where: { projectId: p, kind: 'slots', ...dataEq('cycleId', id) }, take }));
    const slots = assignee ? all.filter(s => fields(s).assigneeId === assignee) : all;
    const testers = [...new Set(all.map(s => fields(s).assigneeId as string))].map(userId => ({ userId, ...distribution(all.filter(s => fields(s).assigneeId === userId)) }));
    return { cycle: { id: cycle.id, key: cycle.key, title: cycle.title, state: cycle.state }, ...distribution(slots), testers };
  }

  /** FR-05-04: plan progress rolled up from its cycles' executions. */
  @Get('plans/:planId/progress') async plan(@Param('projectId', ParseUUIDPipe) p: string, @Param('planId', ParseUUIDPipe) id: string, @Req() r: ActorRequest) {
    await this.scoped(p, r);
    const plan = await this.db.item.findFirst({ where: { projectId: p, kind: 'plans', id } });
    if (!plan) throw new NotFoundException();
    const cycles = await this.db.item.findMany({ where: { projectId: p, kind: 'cycles', ...dataEq('planId', id) }, orderBy: { createdAt: 'asc' } });
    const slots = cycles.length ? await bounded('test slots', take => this.db.item.findMany({ where: { projectId: p, kind: 'slots', OR: cycles.map(c => dataEq('cycleId', c.id)) }, take })) : [];
    return {
      plan: { id: plan.id, key: plan.key, title: plan.title, state: plan.state, riskScore: fields(plan).riskScore ?? null },
      ...distribution(slots),
      cycles: cycles.map(c => ({ id: c.id, key: c.key, title: c.title, state: c.state, ...distribution(slots.filter(s => fields(s).cycleId === c.id)) })),
    };
  }

  /** FR-05-07 / FR-16-06: tester and developer workload from actual assignments. */
  @Get('workload') async workload(@Param('projectId', ParseUUIDPipe) p: string, @Req() r: ActorRequest) {
    await this.scoped(p, r, readers);
    const [slots, defects, grants] = await Promise.all([
      this.slotGroups(p),
      bounded('defects', take => this.db.item.findMany({ where: { projectId: p, kind: 'defects' }, take })),
      this.db.grant.findMany({
        where: { projectId: p, user: { active: true, memberships: { some: { active: true, org: { projects: { some: { id: p } } } } } } },
        select: { userId: true, user: { select: { name: true } } },
      }),
    ]);
    const people = new Map<string, Fields>();
    for (const g of grants) people.set(g.userId, { userId: g.userId, name: g.user.name, former: false, openSlots: 0, completedSlots: 0, openDefects: 0 });
    // Work left with someone who has gone still needs a new owner, so it is counted under their name.
    const holders = [...slots, ...defects].map(x => (x.data as Fields).assigneeId as string | undefined).filter((id): id is string => !!id && !people.has(id));
    const gone = await this.db.user.findMany({ where: { id: { in: [...new Set(holders)] } }, select: { id: true, name: true } });
    for (const u of gone) people.set(u.id, { userId: u.id, name: u.name, former: true, openSlots: 0, completedSlots: 0, openDefects: 0 });
    for (const s of slots) {
      const row = people.get((s.data as Fields).assigneeId);
      if (row) row[['Not Run', 'In Progress'].includes(s.state) ? 'openSlots' : 'completedSlots'] += s.n;
    }
    for (const d of defects.filter(activeDefect)) {
      const row = people.get(fields(d).assigneeId);
      if (row) row.openDefects++;
    }
    return [...people.values()].filter(x => x.openSlots + x.completedSlots + x.openDefects > 0);
  }

  /** FR-16-06: cycle trend, regression results, reopen rate and post-release defects, with definitions. */
  @Get('trends') async trends(@Param('projectId', ParseUUIDPipe) p: string, @Req() r: ActorRequest) {
    await this.scoped(p, r);
    const cycles = await this.db.item.findMany({ where: { projectId: p, kind: 'cycles', state: { notIn: ['Draft', 'Cancelled'] } }, orderBy: { createdAt: 'asc' } });
    // Equal slots are counted by the database; each group stands for its number of slots here.
    const slots = (await this.slotGroups(p)).flatMap(g => Array<Item>(g.n).fill(g as unknown as Item));
    const firstSlot = await this.db.item.aggregate({ where: { projectId: p, kind: 'slots' }, _min: { createdAt: true } });
    const defects = await bounded('defects', take => this.db.item.findMany({ where: { projectId: p, kind: 'defects' }, take }));
    const resolvedOnce = defects.filter(d => ['Verified', 'Closed', 'Reopened'].includes(d.state) || fields(d).reopenCount);
    const reopened = defects.filter(d => (fields(d).reopenCount || 0) > 0);
    const releases = await this.db.item.findMany({ where: { projectId: p, kind: 'releases' }, select: { id: true, key: true, state: true } });
    const times = [...cycles, ...defects].map(x => x.createdAt.getTime()).concat(firstSlot._min.createdAt?.getTime() ?? []);
    const from = times.reduce((a, b) => Math.min(a, b), Infinity);
    return {
      // All recorded work is included, from the first cycle, slot or defect until now.
      period: times.length ? { from: new Date(from), to: clock.date() } : { from: null, to: null },
      definitions: {
        completion: 'Accounted slots (Passed, Failed, Blocked, approved optional Skipped) / all slots in the cycle.',
        passRate: 'Passed / (all slots − approved optional Skipped). N/A when the denominator is zero.',
        reopenRate: 'Defects reopened at least once / defects that reached Verified, Closed or Reopened.',
        postRelease: 'Defects linked to a release after it was Released.',
      },
      cycles: cycles.map(c => ({ id: c.id, key: c.key, title: c.title, type: fields(c).type, state: c.state, createdAt: c.createdAt, ...distribution(slots.filter(s => fields(s).cycleId === c.id)) })),
      regression: distribution(slots.filter(s => fields(s).category === 'Regression')),
      reopenRate: { value: ratio(reopened.length, resolvedOnce.length), numerator: reopened.length, denominator: resolvedOnce.length, smallSample: resolvedOnce.length < 5 },
      postRelease: releases.map(rel => ({ ...rel, defects: defects.filter(d => fields(d).releaseId === rel.id && fields(d).postRelease).length })).filter(x => x.defects > 0),
    };
  }

  /** FR-08-09: defect aging from creation and from the last state change (UTC days). */
  @Get('defects/aging') async aging(@Param('projectId', ParseUUIDPipe) p: string, @Req() r: ActorRequest) {
    await this.scoped(p, r, readers);
    const defects = (await bounded('defects', take => this.db.item.findMany({ where: { projectId: p, kind: 'defects' }, include: { versions: { orderBy: { revision: 'desc' }, select: { state: true, createdAt: true } } }, take }))).filter(activeDefect);
    const now = clock.now();
    const day = 86400000;
    const rows = defects.map(d => {
      let since = d.createdAt;
      for (const v of d.versions) {
        if (v.state !== d.state) break;
        since = v.createdAt;
      }
      return { id: d.id, key: d.key, title: d.title, state: d.state, severity: fields(d).severity, priority: fields(d).priority, ageDays: Math.floor((now - d.createdAt.getTime()) / day), daysInState: Math.floor((now - since.getTime()) / day) };
    });
    const buckets = { '0-2': 0, '3-7': 0, '8-30': 0, '31+': 0 };
    for (const x of rows) buckets[x.ageDays <= 2 ? '0-2' : x.ageDays <= 7 ? '3-7' : x.ageDays <= 30 ? '8-30' : '31+']++;
    return { definition: 'Age counts whole UTC days since the defect was reported; days in state count from the version that entered the current state.', buckets, rows: rows.sort((a, b) => b.ageDays - a.ageDays) };
  }

  /** FR-15-07: flaky = both pass and fail among the last 5 accepted comparable automated runs, with at least 3 runs. */
  @Get('automation/flaky') async flaky(@Param('projectId', ParseUUIDPipe) p: string, @Req() r: ActorRequest) {
    await this.scoped(p, r, readers);
    const versions = await bounded('automated results', take => this.db.version.findMany({ where: { action: 'Automation accepted', item: { projectId: p, kind: 'slots' } }, orderBy: { createdAt: 'desc' }, select: { state: true, data: true, createdAt: true }, take }));
    const groups = new Map<string, { caseId: string; caseRevision: number; environmentId: string; dataset: string; outcomes: string[] }>();
    for (const v of versions) {
      const d = v.data as Fields;
      const dataset = d.dataset ?? 'default';
      const key = [d.caseId, d.caseRevision, d.environmentId, dataset].join('|');
      const g = groups.get(key) || { caseId: d.caseId, caseRevision: d.caseRevision, environmentId: d.environmentId, dataset, outcomes: [] as string[] };
      if (g.outcomes.length < 5) g.outcomes.push(v.state);
      groups.set(key, g);
    }
    const cases = await this.db.item.findMany({ where: { projectId: p, kind: 'cases', id: { in: [...groups.values()].map(g => g.caseId) } }, select: { id: true, key: true, title: true } });
    return {
      definition: 'A mapped case is flaky when its last 5 accepted automated results on the same case version, environment and dataset contain both Passed and Failed, with at least 3 results.',
      rows: [...groups.values()].map(g => ({
        ...g,
        case: cases.find(c => c.id === g.caseId) ?? null,
        samples: g.outcomes.length,
        flaky: g.outcomes.length >= 3 && g.outcomes.includes('Passed') && g.outcomes.includes('Failed'),
        insufficient: g.outcomes.length < 3,
      })),
    };
  }

  /** FR-11-09: compare two releases' candidate, policy and gate outcomes without mixing their evidence. */
  @Get('releases/compare') async compare(@Param('projectId', ParseUUIDPipe) p: string, @Req() r: ActorRequest, @Query() raw: unknown) {
    await this.scoped(p, r);
    const q = parse(z.strictObject({ a: uuid, b: uuid }), raw);
    const load = async (id: string) => {
      const rel = await this.db.item.findFirst({ where: { projectId: p, kind: 'releases', id } });
      if (!rel) throw new NotFoundException();
      const d = fields(rel);
      const report = d.finalReport ?? (d.baseline ? await this.db.$transaction(tx => evaluate(tx, rel), { isolationLevel: 'RepeatableRead' }) : null);
      return { id: rel.id, key: rel.key, title: rel.title, state: rel.state, version: d.version ?? null, buildId: d.buildId ?? null, policyRevision: d.policyRevision ?? null, historical: !!d.finalReport, readiness: report?.readiness ?? null, metrics: report?.metrics ?? null, gates: report?.gates ?? [] };
    };
    const [a, b] = await Promise.all([load(q.a), load(q.b)]);
    const keys = [...new Set([...a.gates, ...b.gates].map((g: Fields) => g.key))];
    return { a, b, gates: keys.map(key => ({ key, a: a.gates.find((g: Fields) => g.key === key)?.result ?? null, b: b.gates.find((g: Fields) => g.key === key)?.result ?? null })) };
  }

  /** FR-12-10: hypothetical inputs, evaluated in memory only; never stored and never usable for sign-off. */
  @Post('simulate') async simulate(@Param('projectId', ParseUUIDPipe) p: string, @Req() r: ActorRequest, @Body() raw: unknown) {
    await this.scoped(p, r, ['QL', 'RM', 'PM']);
    const count = z.number().int().nonnegative().max(1_000_000);
    const v = parse(
      z.strictObject({
        policyId: uuid.optional(),
        slots: z.strictObject({ total: count, passed: count, failed: count, blocked: count, approvedSkips: count, mandatoryFailing: count.default(0) }),
        requirements: z.strictObject({ total: count, designed: count, verified: count }),
        defects: z.strictObject({ critical: count, high: count }),
        categories: z.record(z.enum(['smoke', 'regression', 'automation']), z.strictObject({ total: count, passed: count, approvedSkips: count.default(0) })).optional(),
        candidateCurrent: z.boolean().default(true),
      }),
      raw,
    );
    const s = v.slots;
    if (s.passed + s.failed + s.blocked + s.approvedSkips > s.total || v.requirements.designed > v.requirements.total || v.requirements.verified > v.requirements.designed)
      throw new BadRequestException('Hypothetical counts are inconsistent.');
    const policy = v.policyId
      ? await this.db.item.findFirst({ where: { projectId: p, kind: 'policies', id: v.policyId } })
      : await this.db.item.findFirst({ where: { projectId: p, kind: 'policies', state: 'Published' } });
    if (!policy) throw new NotFoundException('Choose a gate policy.');
    const rules = fields(policy);
    const cat = (name: 'smoke' | 'regression' | 'automation'): Rational => {
      const x = v.categories?.[name];
      return x ? percent(x.passed, x.total - x.approvedSkips) : { n: 0, d: 0 };
    };
    const values = {
      completion: percent(s.passed + s.failed + s.blocked + s.approvedSkips, s.total),
      passRate: percent(s.passed, s.total - s.approvedSkips),
      design: percent(v.requirements.designed, v.requirements.total),
      verification: percent(v.requirements.verified, v.requirements.total),
      openHigh: { n: v.defects.high, d: 1 },
      smoke: cat('smoke'),
      regression: cat('regression'),
      automation: cat('automation'),
    };
    const gates: Fields[] = [
      { key: 'PG-01', result: v.candidateCurrent ? 'PASS' : 'FAIL' },
      { key: 'PG-02', result: v.requirements.total > 0 && s.total > s.approvedSkips ? 'PASS' : 'FAIL' },
      { key: 'PG-03', result: s.mandatoryFailing === 0 ? 'PASS' : 'FAIL' },
      { key: 'PG-04', result: v.defects.critical === 0 ? 'PASS' : 'FAIL' },
      { key: 'QG-01', result: decide(values.completion, rules.completion ?? 100, '>=') },
      { key: 'QG-02', result: decide(values.passRate, rules.passRate ?? 95, '>=') },
      { key: 'QG-03', result: decide(values.openHigh, rules.high ?? 2, '<=') },
      { key: 'QG-04', result: decide(values.design, rules.design ?? 100, '>=') },
    ];
    for (const [key, metric] of [
      ['QG-05', 'smoke'],
      ['QG-06', 'regression'],
      ['QG-07', 'automation'],
    ] as const)
      if (rules[metric] !== undefined) gates.push({ key, result: decide(values[metric], rules[metric], '>=') });
    gates.push({ key: 'QG-08', result: decide(values.verification, 100, '>='), advisory: true });
    for (const field of ['blockingGroup', 'advisoryGroup']) if (rules[field] !== undefined) gates.push({ key: field, result: assess(readGroup(rules[field]), values), advisory: field === 'advisoryGroup' });
    return {
      simulated: true,
      notice: 'Simulation only. No evidence was changed and this result cannot be used for QA sign-off or release authorization.',
      policy: { id: policy.id, key: policy.key, revision: policy.revision, state: policy.state },
      readiness: gates.every(g => g.advisory || g.result === 'PASS') ? 'Eligible' : 'Blocked',
      gates,
    };
  }
}

function coverage(c: { requirements: number; designed: number; executed: number; verified: number }) {
  // FR-09-05: numerator, denominator and N/A for an empty scope.
  const of = (n: number) => ({ value: ratio(n, c.requirements), numerator: n, denominator: c.requirements });
  return { design: of(c.designed), execution: of(c.executed), verification: of(c.verified) };
}
