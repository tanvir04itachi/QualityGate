import { BadRequestException, Body, Controller, Get, Headers, HttpException, NotFoundException, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Item, Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { Db } from '../common/db';
import { ActorRequest, SessionGuard } from '../common/guard';
import { note, parse, uuid } from '../common/validation';
import { readers } from './project.controller';
import { computeSlots, fields } from './readiness';
import { requireRole, scope, WorkflowService } from './workflow.service';

const bulkItem = z.strictObject({
  slotId: uuid,
  revision: z.number().int().positive(),
  action: z.enum(['record', 'reassign']),
  outcome: z.enum(['Passed', 'Failed', 'Blocked', 'Skipped']).optional(),
  notes: note.optional(),
  assigneeId: uuid.optional(),
});
type Outcome = { slotId: string; status: 'accepted' | 'rejected'; key?: string; state?: string; revision?: number; code?: number; reason?: string };

@Controller('projects/:projectId')
@UseGuards(SessionGuard)
export class ExecutionsController {
  constructor(
    readonly db: Db,
    readonly flow: WorkflowService,
  ) {}

  /**
   * FR-07-10: bulk results and assignment. Every row runs the normal single-slot command inside
   * its own savepoint, so a refused row changes nothing and never affects the others.
   */
  @Post('slots/bulk') async bulk(@Param('projectId', ParseUUIDPipe) p: string, @Body() raw: unknown, @Req() r: ActorRequest, @Headers('idempotency-key') key?: string) {
    if (!key) throw new BadRequestException('An idempotency key is required.');
    const v = parse(z.strictObject({ items: z.array(bulkItem).min(1).max(100) }), raw);
    if (new Set(v.items.map(i => i.slotId)).size !== v.items.length) throw new BadRequestException('Each slot may appear once per batch.');
    return this.flow.mutate(p, r.actor.id, key, { bulk: v }, async c => {
      requireRole(c.roles, ['QA', 'AE', 'QL']);
      const batchId = randomUUID();
      const results: Outcome[] = [];
      for (const { slotId, ...command } of v.items) {
        await c.tx.$executeRaw`SAVEPOINT bulk_row`;
        try {
          const item = await this.flow.command(c, 'slots', slotId, command);
          results.push({ slotId, status: 'accepted', key: item.key, state: item.state, revision: item.revision });
        } catch (error) {
          await c.tx.$executeRaw`ROLLBACK TO SAVEPOINT bulk_row`;
          if (!(error instanceof HttpException)) throw error;
          results.push({ slotId, status: 'rejected', code: error.getStatus(), reason: error.message });
        }
        await c.tx.$executeRaw`RELEASE SAVEPOINT bulk_row`;
      }
      const accepted = results.filter(x => x.status === 'accepted').length;
      await c.tx.event.create({
        data: { projectId: p, actorId: c.actor, action: 'bulk-execution', target: 'BATCH-' + batchId.slice(0, 8), detail: { batchId, accepted, rejected: results.length - accepted, slots: results.map(x => ({ id: x.slotId, status: x.status })) } },
      });
      return { batchId, accepted, rejected: results.length - accepted, results };
    });
  }

  /** FR-07-10 / FR-14-04: compare two cycles case by case; their metrics are never combined. */
  @Get('cycles/compare') async compare(@Param('projectId', ParseUUIDPipe) p: string, @Query() raw: unknown, @Req() r: ActorRequest) {
    const c = await scope(this.db, p, r.actor.id);
    requireRole(c.roles, readers);
    const q = parse(z.strictObject({ a: uuid, b: uuid }), raw);
    const load = async (id: string) => {
      const cycle = await this.db.item.findFirst({ where: { projectId: p, kind: 'cycles', id } });
      if (!cycle) throw new NotFoundException();
      const slots = await this.db.item.findMany({ where: { projectId: p, kind: 'slots', data: { path: ['cycleId'], equals: id } } });
      const m = computeSlots(slots);
      const summary = { id, key: cycle.key, title: cycle.title, state: cycle.state, buildId: fields(cycle).buildId, environmentId: fields(cycle).environmentId };
      return { cycle: { ...summary, total: m.total, completion: m.completion, passRate: m.passRate }, slots };
    };
    const [a, b] = await Promise.all([load(q.a), load(q.b)]);
    const identity = (s: Item) => [fields(s).caseId, fields(s).dataset, fields(s).category].join('|');
    const [left, right] = [a, b].map(x => new Map(x.slots.map(s => [identity(s), s])));
    const ids = [...new Set([...left.keys(), ...right.keys()])];
    const cases = await this.db.item.findMany({ where: { projectId: p, kind: 'cases', id: { in: [...new Set(ids.map(i => i.split('|')[0]))] } }, select: { id: true, key: true, title: true } });
    const caseById = new Map(cases.map(x => [x.id, x]));
    const side = (s?: Item) => (s ? { slotId: s.id, state: s.state, caseRevision: fields(s).caseRevision } : null);
    const rows = ids.map(id => {
      const [x, y] = [left.get(id), right.get(id)];
      const [caseId, dataset, category] = id.split('|');
      const change = !x ? 'added' : !y ? 'removed' : x.state === y.state ? 'unchanged' : x.state === 'Passed' && y.state === 'Failed' ? 'regressed' : x.state === 'Failed' && y.state === 'Passed' ? 'fixed' : 'changed';
      return { case: caseById.get(caseId) ?? { id: caseId }, dataset, category, a: side(x), b: side(y), change };
    });
    rows.sort((x, y) => String((x.case as any).key).localeCompare(String((y.case as any).key)) || x.category.localeCompare(y.category) || x.dataset.localeCompare(y.dataset));
    return { a: a.cycle, b: b.cycle, note: 'Outcomes are shown side by side. Results from one cycle never count toward the other.', rows };
  }

  /** FR-04-07 / BR-05: what archiving or retiring a record would affect, before it happens. */
  @Get('records/:kind/:id/impact') async impact(@Param('projectId', ParseUUIDPipe) p: string, @Param('kind') kind: string, @Param('id', ParseUUIDPipe) id: string, @Req() r: ActorRequest) {
    const c = await scope(this.db, p, r.actor.id);
    requireRole(c.roles, readers);
    const item = await this.db.item.findFirst({ where: { projectId: p, kind, id } });
    if (!item) throw new NotFoundException();
    const field = ({ cases: 'caseId', cycles: 'cycleId', builds: 'buildId', environments: 'environmentId', modules: 'moduleId', suites: 'suiteId', plans: 'planId', requirements: 'requirementId' } as Record<string, string>)[kind];
    if (!field) throw new BadRequestException('Impact is available for design records, cycles, builds and environments.');
    const brief = { id: true, kind: true, key: true, title: true, state: true } as const;
    const where: Prisma.ItemWhereInput = { projectId: p, data: { path: [field], equals: id } };
    const [links, counts, samples, releases] = await Promise.all([
      this.db.link.findMany({ where: { projectId: p, removedAt: null, OR: [{ sourceId: id }, { targetId: id }] }, select: { source: { select: brief }, target: { select: brief } } }),
      this.db.item.groupBy({ by: ['kind', 'state'], where, _count: { _all: true } }),
      this.db.item.findMany({ where: { ...where, kind: { not: 'slots' } }, select: brief, take: 50, orderBy: { key: 'asc' } }),
      this.db.item.findMany({ where: { projectId: p, kind: 'releases', state: { in: ['Ready for QA', 'Testing', 'QA Review', 'Release Review', 'Authorized'] } } }),
    ]);
    const slots = new Set((await this.db.item.findMany({ where: { ...where, kind: 'slots' }, select: { id: true } })).map(s => s.id));
    const affected = releases.filter(rel => {
      const d = fields(rel);
      return d.buildId === id || d.environmentId === id || (d.requirements || []).some((x: { id: string }) => x.id === id) || (d.slots || []).some((s: string) => slots.has(s));
    });
    const linked = [...new Map(links.map(l => (l.source.id === id ? l.target : l.source)).map(x => [x.id, x])).values()];
    return {
      record: { id: item.id, key: item.key, title: item.title, state: item.state },
      linked,
      references: counts.map(g => ({ kind: g.kind, state: g.state, count: g._count._all })),
      examples: samples,
      pendingReleases: affected.map(x => ({ id: x.id, key: x.key, title: x.title, state: x.state })),
      warning: affected.length ? 'Pending releases depend on this record. Changing it invalidates their evaluation and approvals until they are reconciled.' : null,
    };
  }
}
