import { BadRequestException, Body, Controller, Get, Headers, NotFoundException, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Item } from '@prisma/client';
import { z } from 'zod';
import { Db, Tx } from '../common/db';
import { ActorRequest, SessionGuard } from '../common/guard';
import { parse, title, uuid } from '../common/validation';
import { bounded } from '../common/bounded';
import { config } from '../config/env';
import { readers } from './project.controller';
import { fields, Fields } from './readiness';
import { requireRole, scope, WorkflowService } from './workflow.service';

/** FR-14-06: published, deterministic weights. No code analysis is implied. */
export const weights = {
  priority: { P0: 8, P1: 4, P2: 2, P3: 1 } as Record<string, number>,
  reason: { 'requirement-revised': 6, 'defect-fixed': 5, 'needs-review': 4, dependency: 3, module: 1 } as Record<string, number>,
  mandatory: 3,
  recentFailure: 2,
};

type Reason = { type: keyof typeof weights.reason; source: string; path: string[]; depth: number; text: string };
type Suggestion = { caseId: string; key: string; title: string; revision: number; priority: string; mandatory: boolean; moduleId: string | null; reasons: Reason[]; score: number; decision: Fields | null };

/** Shared by the controller and the DB tests: suggestions for one project, as of now. */
export async function suggest(tx: Tx | Db, projectId: string, since?: Date) {
  const maxDepth = config().REGRESSION_MAX_DEPTH;
  const [requirements, cases, links, defects, modules, slots, decisions] = await Promise.all([
    bounded('requirements', take => tx.item.findMany({ take, where: { projectId, kind: 'requirements', state: { not: 'Archived' } } })),
    bounded('test cases', take => tx.item.findMany({ take, where: { projectId, kind: 'cases', state: { notIn: ['Archived', 'Rejected'] } }, orderBy: { key: 'asc' } })),
    bounded('links', take => tx.link.findMany({ take, where: { projectId, removedAt: null } })),
    bounded('defects', take => tx.item.findMany({ take, where: { projectId, kind: 'defects', state: { in: ['Fixed', 'Ready for Retest', 'Verified'] } } })),
    tx.item.findMany({ where: { projectId, kind: 'modules' } }),
    bounded('failed slots', take => tx.item.findMany({ take, where: { projectId, kind: 'slots', state: 'Failed' }, select: { data: true } })),
    tx.item.findMany({ where: { projectId, kind: 'regressions' }, orderBy: { createdAt: 'desc' } }),
  ]);
  const reqById = new Map(requirements.map(r => [r.id, r]));
  const caseById = new Map(cases.map(c => [c.id, c]));
  const modById = new Map(modules.map(m => [m.id, m]));
  const found = new Map<string, Reason[]>();
  const add = (caseId: string, reason: Reason) => {
    if (!caseById.has(caseId)) return;
    const list = found.get(caseId) || [];
    // One reason per (type, source): repeated or cyclic paths never duplicate a suggestion.
    if (!list.some(x => x.type === reason.type && x.source === reason.source)) list.push(reason);
    found.set(caseId, list);
  };

  // FR-14-01/02: an approved revision newer than the revision a case is linked to.
  const changed = requirements.filter(
    r => r.state === 'Approved' && (links.some(l => l.targetId === r.id && l.targetRevision < r.revision) || (since && r.updatedAt >= since && r.revision > 1)),
  );
  for (const req of changed)
    for (const l of links.filter(l => l.targetId === req.id && l.targetRevision < req.revision))
      add(l.sourceId, { type: 'requirement-revised', source: req.key, path: [req.key], depth: 0, text: `${req.key} revised to r${req.revision}; case linked at r${l.targetRevision}.` });

  for (const c of cases.filter(c => c.state === 'Needs Review')) add(c.id, { type: 'needs-review', source: c.key, path: [c.key], depth: 0, text: `${c.key} is flagged for review after a requirement change.` });

  for (const d of defects) {
    const f = fields(d);
    if (since && d.updatedAt < since) continue;
    const caseId = f.caseId as string | undefined;
    if (caseId) add(caseId, { type: 'defect-fixed', source: d.key, path: [d.key], depth: 0, text: `${d.key} is ${d.state}; its failing case should be re-run.` });
    if (f.requirementId)
      for (const l of links.filter(l => l.targetId === f.requirementId))
        add(l.sourceId, { type: 'defect-fixed', source: d.key, path: [d.key, reqById.get(f.requirementId)?.key ?? '?'], depth: 1, text: `${d.key} fix touches a requirement this case covers.` });
  }

  // FR-14-05: requirements and modules that depend on a changed requirement/module,
  // breadth-first with a visited set and the configured maximum depth.
  const dependents = (items: Item[]) => {
    const map = new Map<string, Item[]>();
    for (const item of items) for (const on of (fields(item).dependsOn as string[]) || []) map.set(on, [...(map.get(on) || []), item]);
    return map;
  };
  const reqDependents = dependents(requirements);
  const modDependents = dependents(modules);
  const changedModules = new Set<string>();
  for (const root of changed) {
    if (fields(root).moduleId) changedModules.add(fields(root).moduleId);
    const visited = new Set([root.id]);
    let frontier: { item: Item; path: string[] }[] = [{ item: root, path: [root.key] }];
    for (let depth = 1; depth <= maxDepth && frontier.length; depth++) {
      const next: typeof frontier = [];
      for (const { item, path } of frontier)
        for (const dep of reqDependents.get(item.id) || []) {
          if (visited.has(dep.id)) continue;
          visited.add(dep.id);
          const route = [...path, dep.key];
          next.push({ item: dep, path: route });
          for (const l of links.filter(l => l.targetId === dep.id && l.targetRevision === dep.revision))
            add(l.sourceId, { type: 'dependency', source: root.key, path: route, depth, text: `${dep.key} depends on changed ${root.key} (${route.join(' → ')}).` });
        }
      frontier = next;
    }
  }
  // Modules: the changed requirement's module and modules depending on it (same bounded traversal).
  const moduleReasons = new Map<string, string[]>();
  for (const start of changedModules) {
    const visited = new Set([start]);
    let frontier: { id: string; path: string[] }[] = [{ id: start, path: [modById.get(start)?.key ?? start] }];
    moduleReasons.set(start, frontier[0].path);
    for (let depth = 1; depth <= maxDepth && frontier.length; depth++) {
      const next: typeof frontier = [];
      for (const { id, path } of frontier)
        for (const dep of modDependents.get(id) || []) {
          if (visited.has(dep.id)) continue;
          visited.add(dep.id);
          next.push({ id: dep.id, path: [...path, dep.key] });
          if (!moduleReasons.has(dep.id)) moduleReasons.set(dep.id, [...path, dep.key]);
        }
      frontier = next;
    }
  }
  for (const c of cases) {
    const path = fields(c).moduleId ? moduleReasons.get(fields(c).moduleId) : undefined;
    if (path) add(c.id, { type: 'module', source: path[0], path, depth: path.length - 1, text: `In module ${path.at(-1)}, affected by a change in ${path[0]}.` });
  }

  const failing = new Set(slots.map(s => (s.data as Fields).caseId));
  const suggestions: Suggestion[] = [...found].map(([caseId, reasons]) => {
    const c = caseById.get(caseId)!;
    const f = fields(c);
    const priority = f.priority || 'P2';
    const best = Math.max(...reasons.map(r => weights.reason[r.type] / (1 + r.depth)));
    const score = Math.round((weights.priority[priority] ?? 1) * best + (f.mandatory ? weights.mandatory : 0) + (failing.has(caseId) ? weights.recentFailure : 0));
    const decision = decisions.find(d => fields(d).caseId === caseId);
    return {
      caseId,
      key: c.key,
      title: c.title,
      revision: c.revision,
      priority,
      mandatory: !!f.mandatory,
      moduleId: f.moduleId ?? null,
      reasons,
      score,
      decision: decision ? { id: decision.id, key: decision.key, decision: fields(decision).decision, state: decision.state, caseRevision: fields(decision).caseRevision, current: fields(decision).caseRevision === c.revision } : null,
    };
  });
  // Deterministic order: score, then priority, then key.
  suggestions.sort((a, b) => b.score - a.score || a.priority.localeCompare(b.priority) || a.key.localeCompare(b.key));
  return {
    method: 'Score = priority weight × strongest reason weight ÷ (1 + dependency depth), + mandatory bonus, + recent-failure bonus. Only explicit links, module assignments and declared dependencies are used.',
    weights,
    maxDepth,
    changedRequirements: changed.map(r => ({ id: r.id, key: r.key, revision: r.revision })),
    suggestions,
  };
}

@Controller('projects/:projectId/regression')
@UseGuards(SessionGuard)
export class RegressionController {
  constructor(
    readonly db: Db,
    readonly flow: WorkflowService,
  ) {}

  @Get('suggestions') async suggestions(@Param('projectId', ParseUUIDPipe) p: string, @Req() r: ActorRequest, @Query('since') since?: string) {
    const c = await scope(this.db, p, r.actor.id);
    requireRole(c.roles, readers);
    return suggest(this.db, p, since ? new Date(parse(z.iso.date(), since) + 'T00:00:00Z') : undefined);
  }

  /** FR-14-03: QL creates a regression cycle from accepted suggestions; mandatory cases cannot be left out. */
  @Post('cycles') async cycle(@Param('projectId', ParseUUIDPipe) p: string, @Body() raw: unknown, @Req() r: ActorRequest, @Headers('idempotency-key') key?: string) {
    if (!key) throw new BadRequestException('An idempotency key is required.');
    const v = parse(z.strictObject({ title, planId: uuid, buildId: uuid, environmentId: uuid, assigneeId: uuid, caseIds: z.array(uuid).min(1).max(500) }), raw);
    return this.flow.mutate(p, r.actor.id, key, { regressionCycle: v }, async c => {
      requireRole(c.roles, ['QL']);
      const { suggestions } = await suggest(c.tx, p);
      const chosen = new Set(v.caseIds);
      const missing = suggestions.filter(s => s.mandatory && !chosen.has(s.caseId));
      if (missing.length) throw new BadRequestException('Mandatory regression cases cannot be excluded: ' + missing.map(s => s.key).join(', ') + '.');
      const excluded = suggestions.filter(s => chosen.has(s.caseId) && s.decision?.decision === 'exclude' && s.decision.current);
      if (excluded.length) throw new BadRequestException('These cases were excluded by a review decision: ' + excluded.map(s => s.key).join(', ') + '.');
      const cycle = await this.flow.create(c, 'cycles', { title: v.title, data: { planId: v.planId, buildId: v.buildId, environmentId: v.environmentId, type: 'Regression', notes: 'Created from regression suggestions.' } });
      const slots = [];
      for (const caseId of v.caseIds) {
        const test = await c.tx.item.findFirst({ where: { projectId: p, kind: 'cases', id: caseId } });
        if (!test) throw new NotFoundException('Case not found.');
        // FR-06-08: a case with datasets needs one slot per dataset.
        const datasets = (fields(test).datasets as string[] | undefined) ?? [];
        for (const dataset of datasets.length ? datasets : [undefined])
          slots.push(await this.flow.create(c, 'slots', { title: test.title, data: { caseId, cycleId: cycle.id, assigneeId: v.assigneeId, category: 'Regression', mandatory: !!fields(test).mandatory, dataset } }));
      }
      return { cycle, slots: slots.map(s => ({ id: s.id, key: s.key })) };
    });
  }

  /** FR-14-04: historical outcomes per build; only the selected release's slots count as current evidence. */
  @Get('cases/:caseId/history') async history(@Param('projectId', ParseUUIDPipe) p: string, @Param('caseId', ParseUUIDPipe) caseId: string, @Req() r: ActorRequest, @Query('release') releaseId?: string) {
    const c = await scope(this.db, p, r.actor.id);
    requireRole(c.roles, readers);
    const test = await this.db.item.findFirst({ where: { projectId: p, kind: 'cases', id: caseId } });
    if (!test) throw new NotFoundException();
    const release = releaseId ? await this.db.item.findFirst({ where: { projectId: p, kind: 'releases', id: parse(uuid, releaseId) } }) : null;
    if (releaseId && !release) throw new NotFoundException();
    const current = new Set<string>(release ? (fields(release).slots as string[]) || [] : []);
    const slots = await this.db.item.findMany({ where: { projectId: p, kind: 'slots', data: { path: ['caseId'], equals: caseId } }, orderBy: { updatedAt: 'desc' } });
    const builds = await this.db.item.findMany({ where: { projectId: p, kind: 'builds', id: { in: [...new Set(slots.map(s => fields(s).buildId))] } }, select: { id: true, key: true, title: true } });
    return {
      case: { id: test.id, key: test.key, title: test.title, revision: test.revision },
      note: 'Historical outcomes are shown for comparison only. Only slots in the selected release scope count toward its gates.',
      runs: slots.map(s => ({
        slotId: s.id,
        key: s.key,
        state: s.state,
        caseRevision: fields(s).caseRevision,
        build: builds.find(b => b.id === fields(s).buildId) ?? null,
        environmentId: fields(s).environmentId,
        cycleId: fields(s).cycleId,
        category: fields(s).category,
        updatedAt: s.updatedAt,
        countsForRelease: current.has(s.id),
        sameCaseVersion: fields(s).caseRevision === test.revision,
      })),
    };
  }
}
