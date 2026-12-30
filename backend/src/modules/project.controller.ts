import { BadRequestException, Body, Controller, Get, Headers, NotFoundException, Param, ParseUUIDPipe, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Response } from 'express';
import { z } from 'zod';
import { Db } from '../common/db';
import { ActorRequest, SessionGuard } from '../common/guard';
import { parse, title, uuid } from '../common/validation';
import { command } from './catalog';
import { evaluate, fields } from './readiness';
import { kindOf, requireRole, scope, WorkflowService } from './workflow.service';

export const readers = ['PM', 'DEV', 'QA', 'QL', 'AE', 'RM', 'AU'];
/** Data fields that list queries may filter on with exact equality. */
const filterable = ['moduleId', 'priority', 'severity', 'assigneeId', 'type', 'buildId', 'cycleId', 'environmentId', 'planId', 'caseId', 'category', 'releaseId', 'suiteId', 'rootCause', 'role', 'targetId', 'ownerId', 'requirementId', 'slotId', 'provider'] as const;
const sorts = { created: Prisma.sql`"createdAt"`, updated: Prisma.sql`"updatedAt"`, key: Prisma.sql`key`, title: Prisma.sql`title`, state: Prisma.sql`state`, priority: Prisma.sql`data->>'priority'` } as const;

@Controller('projects/:projectId')
@UseGuards(SessionGuard)
export class ProjectController {
  constructor(
    readonly db: Db,
    readonly flow: WorkflowService,
  ) {}

  @Get('directory') async directory(@Param('projectId', ParseUUIDPipe) p: string, @Req() r: ActorRequest) {
    const c = await scope(this.db, p, r.actor.id);
    requireRole(c.roles, readers);
    return this.db.grant.findMany({
      where: { projectId: p, user: { active: true, memberships: { some: { active: true, org: { projects: { some: { id: p } } } } } } },
      select: { userId: true, role: true, user: { select: { name: true } } },
      orderBy: { role: 'asc' },
    });
  }

  /**
   * KL-08: the name behind an id that this project's own history holds, so that decisions stay attributed after
   * a grant or membership ends. The directory stays the only source for choosing people.
   * Ids typed into free text do not count, or a member could look up any account.
   */
  @Get('people/:userId') async person(@Param('projectId', ParseUUIDPipe) p: string, @Param('userId', ParseUUIDPipe) id: string, @Req() r: ActorRequest) {
    const c = await scope(this.db, p, r.actor.id);
    requireRole(c.roles, readers);
    const held = (data: Prisma.Sql) => Prisma.sql`(${id} IN (${data}->>'assigneeId', ${data}->>'ownerId', ${data}->>'delegateId', ${data}->>'fixerId') OR ${data}->'testers' @> to_jsonb(${id}::text))`;
    const [person] = await this.db.$queryRaw<{ userId: string; name: string }[]>`
      SELECT u.id AS "userId", u.name FROM "User" u WHERE u.id = ${id}::uuid AND (
        EXISTS (SELECT 1 FROM "Grant" g WHERE g."projectId" = ${p}::uuid AND g."userId" = u.id)
        OR EXISTS (SELECT 1 FROM "Event" e WHERE e."projectId" = ${p}::uuid AND e."actorId" = u.id)
        OR EXISTS (SELECT 1 FROM "Item" i WHERE i."projectId" = ${p}::uuid AND (i."authorId" = u.id OR ${held(Prisma.sql`i.data`)}))
        OR EXISTS (SELECT 1 FROM "Version" v JOIN "Item" i ON i.id = v."itemId" WHERE i."projectId" = ${p}::uuid AND (v."actorId" = u.id OR ${held(Prisma.sql`v.data`)})))`;
    if (!person) throw new NotFoundException('Record unavailable.');
    return person;
  }

  @Get('records/:kind') async list(@Param('projectId', ParseUUIDPipe) p: string, @Param('kind') k: string, @Query() raw: unknown, @Req() r: ActorRequest) {
    const c = await scope(this.db, p, r.actor.id);
    requireRole(c.roles, readers);
    const kind = kindOf(k);
    const shape: Record<string, z.ZodType> = {
      q: z.string().max(200).default(''),
      page: z.coerce.number().int().min(1).max(100000).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(25),
      mine: z.enum(['true', 'false']).optional(),
      state: title.optional(),
      archived: z.enum(['true', 'false']).optional(),
      sort: z.enum(Object.keys(sorts) as [keyof typeof sorts]).default('created'),
      order: z.enum(['asc', 'desc']).default('desc'),
    };
    for (const f of filterable) shape[f] = z.string().min(1).max(200).optional();
    const q = parse(z.strictObject(shape), raw) as Record<string, any>;
    const like = '%' + q.q.replace(/[\\%_]/g, '\\$&') + '%';
    const conditions = [Prisma.sql`"projectId" = ${p}::uuid`, Prisma.sql`kind = ${kind}`, Prisma.sql`(key ILIKE ${like} OR title ILIKE ${like})`];
    if (q.state) conditions.push(Prisma.sql`state = ${q.state}`);
    if (q.archived === 'false') conditions.push(Prisma.sql`state <> 'Archived'`);
    if (q.mine === 'true') conditions.push(Prisma.sql`data->>'assigneeId' = ${c.actor}`);
    // FR-08-02: a defect belongs to every attempt it is linked to, not only to the one it was reported from.
    const linked = kind === 'defects' && q.slotId ? Prisma.sql` OR data->'attempts' @> ${JSON.stringify([{ slotId: q.slotId }])}::jsonb` : Prisma.empty;
    for (const f of filterable) if (q[f]) conditions.push(Prisma.sql`(data->>${f} = ${q[f]}${f === 'slotId' ? linked : Prisma.empty})`);
    const where = Prisma.join(conditions, ' AND ');
    const direction = q.order === 'asc' ? Prisma.sql`ASC` : Prisma.sql`DESC`;
    const [{ count }] = await this.db.$queryRaw<{ count: bigint }[]>`SELECT count(*)::bigint AS count FROM "Item" WHERE ${where}`;
    const ids = await this.db.$queryRaw<{ id: string }[]>`SELECT id FROM "Item" WHERE ${where} ORDER BY ${sorts[q.sort as keyof typeof sorts]} ${direction} NULLS LAST, id ASC LIMIT ${q.limit} OFFSET ${(q.page - 1) * q.limit}`;
    const items = await this.db.item.findMany({ where: { id: { in: ids.map(x => x.id) } } });
    const order = new Map(ids.map((x, i) => [x.id, i]));
    return { total: Number(count), items: items.sort((a, b) => order.get(a.id)! - order.get(b.id)!) };
  }

  @Get('records/:kind/:id') async detail(@Param('projectId', ParseUUIDPipe) p: string, @Param('kind') k: string, @Param('id', ParseUUIDPipe) id: string, @Req() r: ActorRequest) {
    const c = await scope(this.db, p, r.actor.id);
    requireRole(c.roles, readers);
    const item = await this.db.item.findFirst({
      where: { kind: kindOf(k), projectId: p, id },
      include: {
        versions: { orderBy: { revision: 'desc' } },
        outgoing: { include: { target: { select: { key: true, title: true, state: true, revision: true } } } },
        incoming: { include: { source: { select: { key: true, title: true, state: true, revision: true } } } },
      },
    });
    if (!item) throw new NotFoundException();
    return item;
  }

  /** FR-04-06: compare two stored revisions of one record. */
  @Get('records/:kind/:id/compare') async compare(@Param('projectId', ParseUUIDPipe) p: string, @Param('kind') k: string, @Param('id', ParseUUIDPipe) id: string, @Query() raw: unknown, @Req() r: ActorRequest) {
    const c = await scope(this.db, p, r.actor.id);
    requireRole(c.roles, readers);
    const v = parse(z.strictObject({ from: z.coerce.number().int().min(1), to: z.coerce.number().int().min(1) }), raw);
    const item = await this.db.item.findFirst({ where: { kind: kindOf(k), projectId: p, id }, select: { id: true } });
    if (!item) throw new NotFoundException();
    const [a, b] = await Promise.all([v.from, v.to].map(revision => this.db.version.findUnique({ where: { itemId_revision: { itemId: id, revision } } })));
    if (!a || !b) throw new NotFoundException('Revision unavailable.');
    const left = { title: a.title, state: a.state, ...(a.data as object) } as Record<string, unknown>,
      right = { title: b.title, state: b.state, ...(b.data as object) } as Record<string, unknown>;
    const changes = [...new Set([...Object.keys(left), ...Object.keys(right)])]
      .filter(key => JSON.stringify(left[key]) !== JSON.stringify(right[key]))
      .map(field => ({ field, from: left[field] ?? null, to: right[field] ?? null }));
    return { from: { revision: a.revision, action: a.action, actorId: a.actorId, createdAt: a.createdAt }, to: { revision: b.revision, action: b.action, actorId: b.actorId, createdAt: b.createdAt }, changes };
  }

  @Post('records/:kind') async create(@Param('projectId', ParseUUIDPipe) p: string, @Param('kind') k: string, @Body() raw: unknown, @Req() r: ActorRequest, @Headers('idempotency-key') key?: string) {
    if (k === 'automation' && !key) throw new BadRequestException('Import requires an idempotency key.');
    return this.flow.mutate(p, r.actor.id, key, { k, raw }, c => this.flow.create(c, kindOf(k), raw));
  }

  @Post('records/:kind/:id/commands') async change(
    @Param('projectId', ParseUUIDPipe) p: string,
    @Param('kind') k: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() raw: unknown,
    @Req() r: ActorRequest,
    @Headers('idempotency-key') key?: string,
  ) {
    const v = parse(command, raw);
    if (['record', 'deploy', 'accept', 'accept-mapped', 'correct'].includes(v.action) && !key) throw new BadRequestException('An idempotency key is required.');
    return this.flow.mutate(p, r.actor.id, key, { k, id, v }, c => this.flow.command(c, kindOf(k), id, v));
  }

  @Get('summary') async summary(@Param('projectId', ParseUUIDPipe) p: string, @Query('release') rid: string | undefined, @Req() r: ActorRequest) {
    await scope(this.db, p, r.actor.id);
    if (rid) parse(uuid, rid);
    const releases = await this.db.item.findMany({ where: { projectId: p, kind: 'releases' }, select: { id: true, key: true, title: true, state: true }, orderBy: { createdAt: 'desc' } });
    const current = releases.find(r => ['Ready for QA', 'Testing', 'QA Review', 'Release Review', 'Authorized'].includes(r.state))
      ?? releases.find(r => ['Draft', 'In Development'].includes(r.state))
      ?? releases[0];
    const item = await this.db.item.findFirst({ where: { projectId: p, kind: 'releases', id: rid || current?.id } });
    if (rid && !item) throw new NotFoundException();
    const d = item ? fields(item) : null;
    const report =
      d?.finalReport ? (d.finalReport as Awaited<ReturnType<typeof evaluate>>) : item && d?.baseline ? await this.db.$transaction(tx => evaluate(tx, item), { isolationLevel: 'RepeatableRead' }) : null;
    // FR-12-05: the stored evaluation is stale once its fingerprint or readiness revision no longer matches.
    const stale = !!(d && !d.finalReport && d.evaluation && (d.evaluation.readinessRevision !== d.readiness || d.evaluation.fingerprint !== report?.fingerprint));
    return { releases, selected: item?.id, report, evaluation: d?.evaluation ? { id: d.evaluation.id, createdAt: d.evaluation.createdAt, readiness: d.evaluation.readiness, stale } : null };
  }

  /** FR-13-07: pending approver, decision history, invalidation reasons and current gate readiness together. */
  @Get('releases/:releaseId/approvals') async approvals(@Param('projectId', ParseUUIDPipe) p: string, @Param('releaseId', ParseUUIDPipe) id: string, @Req() r: ActorRequest) {
    const c = await scope(this.db, p, r.actor.id);
    requireRole(c.roles, readers);
    const release = await this.db.item.findFirst({ where: { projectId: p, kind: 'releases', id } });
    if (!release) throw new NotFoundException();
    const d = fields(release);
    const report = d.finalReport || (d.baseline ? await this.db.$transaction(tx => evaluate(tx, release), { isolationLevel: 'RepeatableRead' }) : null);
    const current = !!(d.evaluation && d.evaluation.readinessRevision === d.readiness && d.evaluation.fingerprint === report?.fingerprint);
    const pending: Record<string, string> = {
      Testing: 'QA Lead: evaluate and request QA review',
      'QA Review': 'QA Lead: sign off or reject',
      'Release Review': 'Release Manager: authorize or reject',
      Authorized: 'Release Manager: record deployment',
    };
    const blocking = (report?.gates || []).filter((g: any) => !g.advisory && g.result !== 'PASS').map((g: any) => ({ key: g.key, label: g.label, result: g.result }));
    return {
      release: { id: release.id, key: release.key, title: release.title, state: release.state, revision: release.revision, baseline: d.baseline ?? null, readiness: d.readiness ?? null },
      pendingApprover: pending[release.state] ?? null,
      evaluation: d.evaluation ? { id: d.evaluation.id, readiness: d.evaluation.readiness, fingerprint: d.evaluation.fingerprint, current } : null,
      currentReadiness: report?.readiness ?? null,
      blocking,
      signoff: d.signoff ?? null,
      authorization: d.authorization ?? null,
      deployment: d.deployment ?? null,
      decisions: d.decisions ?? [],
      acknowledgements: d.acknowledgements ?? [],
    };
  }

  /** FR-12-04: immutable evaluation history, reopened exactly as stored. */
  @Get('releases/:releaseId/evaluations') async evaluations(@Param('projectId', ParseUUIDPipe) p: string, @Param('releaseId', ParseUUIDPipe) id: string, @Req() r: ActorRequest, @Query('page') raw?: string) {
    const c = await scope(this.db, p, r.actor.id);
    requireRole(c.roles, readers);
    const page = parse(z.coerce.number().int().min(1).max(100000), raw || 1);
    return this.db.evaluation.findMany({
      where: { projectId: p, releaseId: id },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * 25,
      take: 25,
      select: { id: true, baseline: true, readiness: true, policyRevision: true, fingerprint: true, outcome: true, trigger: true, actorId: true, createdAt: true },
    });
  }

  @Get('evaluations/:evaluationId') async evaluation(@Param('projectId', ParseUUIDPipe) p: string, @Param('evaluationId', ParseUUIDPipe) id: string, @Req() r: ActorRequest) {
    const c = await scope(this.db, p, r.actor.id);
    requireRole(c.roles, readers);
    const row = await this.db.evaluation.findFirst({ where: { projectId: p, id } });
    if (!row) throw new NotFoundException();
    return row;
  }

  /** FR-18-03/04: scoped, read-only, filterable audit history. */
  @Get('audit') async audit(@Param('projectId', ParseUUIDPipe) p: string, @Req() r: ActorRequest, @Query() raw: unknown, @Res({ passthrough: true }) res: Response) {
    const c = await scope(this.db, p, r.actor.id);
    requireRole(c.roles, ['PM', 'QL', 'RM', 'AU']);
    const q = parse(
      z.strictObject({
        page: z.coerce.number().int().min(1).max(100000).default(1),
        action: z.string().max(100).optional(),
        target: z.string().max(100).optional(),
        actorId: uuid.optional(),
        from: z.iso.date().optional(),
        to: z.iso.date().optional(),
      }),
      raw,
    );
    const where: Prisma.EventWhereInput = {
      projectId: p,
      ...(q.action ? { action: { contains: q.action, mode: 'insensitive' } } : {}),
      ...(q.target ? { target: { contains: q.target, mode: 'insensitive' } } : {}),
      ...(q.actorId ? { actorId: q.actorId } : {}),
      ...(q.from || q.to ? { createdAt: { ...(q.from ? { gte: new Date(q.from + 'T00:00:00Z') } : {}), ...(q.to ? { lt: new Date(new Date(q.to + 'T00:00:00Z').getTime() + 86400000) } : {}) } } : {}),
    };
    const [total, items] = await this.db.$transaction([
      this.db.event.count({ where }),
      this.db.event.findMany({ where, include: { actor: { select: { name: true } } }, take: 50, skip: (q.page - 1) * 50, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] }),
    ]);
    res.setHeader('x-total-count', String(total));
    return items;
  }

  @Get('notifications') async inbox(@Param('projectId', ParseUUIDPipe) p: string, @Req() r: ActorRequest, @Query() raw: unknown, @Res({ passthrough: true }) res: Response) {
    await scope(this.db, p, r.actor.id);
    const q = parse(z.strictObject({ page: z.coerce.number().int().min(1).max(10000).default(1), unread: z.enum(['true', 'false']).optional() }), raw);
    const where = { projectId: p, userId: r.actor.id, ...(q.unread === 'true' ? { read: false } : {}) };
    const [total, unread, items] = await this.db.$transaction([
      this.db.notice.count({ where }),
      this.db.notice.count({ where: { projectId: p, userId: r.actor.id, read: false } }),
      this.db.notice.findMany({ where, take: 50, skip: (q.page - 1) * 50, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] }),
    ]);
    res.setHeader('x-total-count', String(total));
    res.setHeader('x-unread-count', String(unread));
    return items;
  }

  @Get('notifications/count') async unread(@Param('projectId', ParseUUIDPipe) p: string, @Req() r: ActorRequest) {
    await scope(this.db, p, r.actor.id);
    return { unread: await this.db.notice.count({ where: { projectId: p, userId: r.actor.id, read: false } }) };
  }

  @Post('notifications/read') async read(@Param('projectId', ParseUUIDPipe) p: string, @Body() body: unknown, @Req() r: ActorRequest) {
    await scope(this.db, p, r.actor.id);
    const { id } = parse(z.strictObject({ id: uuid.optional() }), body);
    return this.db.notice.updateMany({ where: { projectId: p, userId: r.actor.id, id, read: false }, data: { read: true } });
  }
}
