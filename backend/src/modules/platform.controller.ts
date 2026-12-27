import { Body, ConflictException, Controller, ForbiddenException, Get, NotFoundException, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { Db } from '../common/db';
import { ActorRequest, SessionGuard } from '../common/guard';
import { orgEvent } from '../common/org-audit';
import { cleanupExpiredDemos } from './demo';
import { parse, title } from '../common/validation';
import { revokeDecisions } from './workflow.service';

/**
 * Platform operations (UI/UX §8 Platform Administrator). Platform administrators manage
 * organization and account status but receive no implicit access to tenant evidence:
 * nothing here returns requirements, cases, defects, releases or audit details.
 */
@Controller('platform')
@UseGuards(SessionGuard)
export class PlatformController {
  constructor(readonly db: Db) {}

  private guard(r: ActorRequest) {
    if (!r.actor.platformAdmin) throw new ForbiddenException();
  }

  @Get('organizations')
  async organizations(@Req() r: ActorRequest, @Query() raw: unknown) {
    this.guard(r);
    const q = parse(z.strictObject({ page: z.coerce.number().int().min(1).max(10000).default(1), demo: z.enum(['true', 'false']).optional() }), raw);
    const where = q.demo === 'true' ? { demoExpiresAt: { not: null } } : q.demo === 'false' ? { demoExpiresAt: null } : {};
    const [total, items] = await this.db.$transaction([
      this.db.organization.count({ where }),
      this.db.organization.findMany({
        where,
        skip: (q.page - 1) * 50,
        take: 50,
        orderBy: { name: 'asc' },
        select: { id: true, name: true, slug: true, active: true, demoExpiresAt: true, _count: { select: { memberships: true, projects: true } } },
      }),
    ]);
    return { total, items };
  }

  @Post('organizations/:id/status')
  async organizationStatus(@Param('id', ParseUUIDPipe) id: string, @Req() r: ActorRequest, @Body() raw: unknown) {
    this.guard(r);
    const v = parse(z.strictObject({ active: z.boolean(), reason: title }), raw);
    return this.db.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "Organization" WHERE id=${id}::uuid FOR UPDATE`;
      const org = await tx.organization.findUnique({ where: { id }, include: { projects: { select: { id: true } } } });
      if (!org) throw new NotFoundException();
      await tx.organization.update({ where: { id }, data: { active: v.active } });
      await orgEvent(tx, id, r.actor.id, v.active ? 'Organization restored' : 'Organization suspended', org.slug, { reason: v.reason });
      // FR-02-01: a suspended organization cannot be opened or mutated; its history is kept.
      for (const p of org.projects)
        await tx.event.create({ data: { projectId: p.id, actorId: r.actor.id, action: v.active ? 'Organization restored' : 'Organization suspended', target: org.slug, reason: v.reason } });
      return { ok: true };
    });
  }

  /** DEMO-05: bounded maintenance; run again while it reports a full batch. */
  @Post('demo/cleanup')
  async cleanup(@Req() r: ActorRequest) {
    this.guard(r);
    return { removed: await cleanupExpiredDemos(this.db, 20, 0) };
  }

  @Get('users')
  async users(@Req() r: ActorRequest, @Query() raw: unknown) {
    this.guard(r);
    const q = parse(z.strictObject({ q: z.string().max(200).default(''), page: z.coerce.number().int().min(1).max(10000).default(1) }), raw);
    const where = { OR: [{ email: { contains: q.q, mode: 'insensitive' as const } }, { name: { contains: q.q, mode: 'insensitive' as const } }] };
    const [total, items] = await this.db.$transaction([
      this.db.user.count({ where }),
      this.db.user.findMany({ where, skip: (q.page - 1) * 50, take: 50, orderBy: { email: 'asc' }, select: { id: true, name: true, email: true, active: true, platformAdmin: true, mfaEnabled: true } }),
    ]);
    return { total, items };
  }

  /** FR-01-07: account suspension ends every session and invalidates the account's pending decisions. */
  @Post('users/:id/status')
  async userStatus(@Param('id', ParseUUIDPipe) id: string, @Req() r: ActorRequest, @Body() raw: unknown) {
    this.guard(r);
    const v = parse(z.strictObject({ active: z.boolean(), reason: title }), raw);
    if (id === r.actor.id) throw new ConflictException('You cannot change your own account status.');
    return this.db.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(89003)`;
      const user = await tx.user.findUnique({ where: { id }, include: { grants: { select: { projectId: true } } } });
      if (!user) throw new NotFoundException();
      if (user.platformAdmin && !v.active && (await tx.user.count({ where: { platformAdmin: true, active: true } })) <= 1)
        throw new ConflictException('An active platform administrator is required.');
      await tx.user.update({ where: { id }, data: { active: v.active } });
      if (!v.active) {
        await tx.session.deleteMany({ where: { userId: id } });
        const projects = [...new Set(user.grants.map(g => g.projectId))].sort();
        for (const p of projects) {
          await tx.$queryRaw`SELECT id FROM "Project" WHERE id=${p}::uuid FOR UPDATE`;
          await revokeDecisions(tx, p, r.actor.id, id, 'Account suspended');
        }
      }
      await tx.securityEvent.create({ data: { userId: id, actorId: r.actor.id, action: v.active ? 'Account restored' : 'Account suspended', detail: { reason: v.reason } } });
      return { ok: true };
    });
  }
}
