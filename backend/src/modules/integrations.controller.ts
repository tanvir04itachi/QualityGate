import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Headers, Param, ParseUUIDPipe, Post, Req, UnauthorizedException, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IntegrationToken } from '@prisma/client';
import { z } from 'zod';
import { Db } from '../common/db';
import { ActorRequest, SessionGuard } from '../common/guard';
import { sha256, token as randomToken } from '../common/secrets';
import { note, parse, title, uuid } from '../common/validation';
import { deployedTo } from './deployments';
import { fields } from './readiness';
import { requireRole, scope, WorkflowService } from './workflow.service';
import { clock } from '../common/clock';

/** Each scope is bounded by the creator's own role: a token never exceeds its creator's rights. */
export const tokenScopes = { runs: ['AE', 'QL'], builds: ['DEV'], deployments: ['RM'] } as const;
type Scope = keyof typeof tokenScopes;
const PREFIX = 'qgt_';

/**
 * FR-15-06 token administration (browser session, project PM/QL/AE/DEV/RM) and the
 * machine ingestion endpoints (FR-15-01, FR-10-07, FR-11-09) authenticated by a scoped,
 * revocable bearer token. Tokens are stored as SHA-256 hashes; the value is shown once.
 */
@Controller()
export class IntegrationsController {
  constructor(
    readonly db: Db,
    readonly flow: WorkflowService,
  ) {}

  @Get('projects/:projectId/integrations/tokens') @UseGuards(SessionGuard) async list(@Param('projectId', ParseUUIDPipe) p: string, @Req() r: ActorRequest) {
    const c = await scope(this.db, p, r.actor.id);
    requireRole(c.roles, ['PM', 'QL', 'AE', 'DEV', 'RM']);
    const rows = await this.db.integrationToken.findMany({ where: { projectId: p }, orderBy: { createdAt: 'desc' }, select: { id: true, name: true, prefix: true, scopes: true, createdBy: true, expiresAt: true, revokedAt: true, lastUsedAt: true, createdAt: true } });
    const now = clock.now();
    return rows.map(t => ({ ...t, status: t.revokedAt ? 'Revoked' : t.expiresAt.getTime() <= now ? 'Expired' : 'Active' }));
  }

  @Post('projects/:projectId/integrations/tokens') @UseGuards(SessionGuard) async create(@Param('projectId', ParseUUIDPipe) p: string, @Body() raw: unknown, @Req() r: ActorRequest) {
    const v = parse(z.strictObject({ name: title, scopes: z.array(z.enum(['runs', 'builds', 'deployments'])).min(1).max(3), expiresInDays: z.number().int().min(1).max(90).default(30) }), raw);
    return this.db.$transaction(async tx => {
      const c = await scope(tx, p, r.actor.id);
      if (c.demo) throw new ForbiddenException('Integration tokens are not available in the demo workspace.');
      for (const s of v.scopes) requireRole(c.roles, tokenScopes[s]);
      const active = await tx.integrationToken.count({ where: { projectId: p, revokedAt: null, expiresAt: { gt: clock.date() } } });
      if (active >= 20) throw new BadRequestException('Revoke an unused token first (limit 20 active tokens per project).');
      const value = PREFIX + randomToken(32);
      const row = await tx.integrationToken.create({
        data: { projectId: p, name: v.name, hash: sha256(value), prefix: value.slice(0, 12), scopes: [...new Set(v.scopes)], createdBy: c.actor, expiresAt: new Date(clock.now() + v.expiresInDays * 86400000) },
      });
      await tx.event.create({ data: { projectId: p, actorId: c.actor, action: 'token-create', target: row.prefix, targetId: row.id, detail: { name: row.name, scopes: row.scopes, expiresAt: row.expiresAt.toISOString() } } });
      return { id: row.id, name: row.name, prefix: row.prefix, scopes: row.scopes, expiresAt: row.expiresAt, token: value, notice: 'Copy this token now. It is not shown again.' };
    });
  }

  @Post('projects/:projectId/integrations/tokens/:tokenId/revoke') @UseGuards(SessionGuard) async revoke(
    @Param('projectId', ParseUUIDPipe) p: string,
    @Param('tokenId', ParseUUIDPipe) id: string,
    @Body() raw: unknown,
    @Req() r: ActorRequest,
  ) {
    const { reason } = parse(z.strictObject({ reason: note }), raw);
    return this.db.$transaction(async tx => {
      const c = await scope(tx, p, r.actor.id);
      const row = await tx.integrationToken.findFirst({ where: { projectId: p, id } });
      if (!row) throw new BadRequestException('Token not found.');
      // The creator, or a PM/QL, may revoke.
      if (row.createdBy !== c.actor) requireRole(c.roles, ['PM', 'QL']);
      if (row.revokedAt) return { id, revokedAt: row.revokedAt };
      const updated = await tx.integrationToken.update({ where: { id }, data: { revokedAt: clock.date() } });
      await tx.event.create({ data: { projectId: p, actorId: c.actor, action: 'token-revoke', target: row.prefix, targetId: id, reason } });
      return { id, revokedAt: updated.revokedAt };
    });
  }

  /** Import history and errors for the project's machine callers. */
  @Get('projects/:projectId/integrations/history') @UseGuards(SessionGuard) async history(@Param('projectId', ParseUUIDPipe) p: string, @Req() r: ActorRequest) {
    const c = await scope(this.db, p, r.actor.id);
    requireRole(c.roles, ['PM', 'QL', 'AE', 'DEV', 'RM', 'AU']);
    return this.db.event.findMany({ where: { projectId: p, action: { startsWith: 'integration' } }, orderBy: { createdAt: 'desc' }, take: 100, select: { id: true, action: true, target: true, reason: true, detail: true, createdAt: true } });
  }

  // ---- Machine endpoints (bearer token; no cookies; exempt from browser CSRF) ----

  @Post('integrations/runs') @Throttle({ default: { limit: 60, ttl: 60000 } }) async runs(@Headers('authorization') auth: string | undefined, @Headers('idempotency-key') key: string | undefined, @Body() raw: unknown) {
    const t = await this.authenticate(auth, 'runs');
    const v = parse(
      z.strictObject({
        title: title.default('CI run'),
        provider: title.default('ci'),
        externalId: title,
        suite: title.default('default'),
        buildId: uuid.optional(),
        environmentId: uuid.optional(),
        commit: z.string().max(80).optional(),
        report: z.strictObject({ format: z.enum(['junit', 'playwright', 'qualitygate']), content: z.string().min(1) }),
      }),
      raw,
    );
    const { title: name, ...data } = v;
    return this.ingest(t, 'integration-run', v.externalId, key, { runs: v }, c => this.flow.create(c, 'automation', { title: name, data }));
  }

  @Post('integrations/builds') @Throttle({ default: { limit: 60, ttl: 60000 } }) async builds(@Headers('authorization') auth: string | undefined, @Headers('idempotency-key') key: string | undefined, @Body() raw: unknown) {
    const t = await this.authenticate(auth, 'builds');
    const v = parse(
      z.strictObject({
        title,
        reference: title,
        branch: title.optional(),
        commit: z.string().regex(/^[0-9a-f]{7,40}$/).optional(),
        artifact: title.optional(),
        environmentId: uuid.optional(),
      }),
      raw,
    );
    return this.ingest(t, 'integration-build', v.reference, key, { builds: v }, async c => {
      const prior = await c.tx.item.findFirst({ where: { projectId: c.projectId, kind: 'builds', data: { path: ['reference'], equals: v.reference } } });
      let build = prior;
      if (prior) {
        const d = fields(prior);
        // FR-10-07: a replayed event returns the existing build; conflicting metadata is refused.
        if (prior.title !== v.title || (d.commit ?? null) !== (v.commit ?? null)) throw new ConflictException('Build reference already registered with different metadata.');
      } else {
        build = await this.flow.create(c, 'builds', { title: v.title, data: { reference: v.reference, branch: v.branch, commit: v.commit, artifact: v.artifact } });
      }
      if (v.environmentId && !deployedTo(build!, v.environmentId))
        build = await this.flow.command(c, 'builds', build!.id, { action: 'deploy', revision: build!.revision, environmentId: v.environmentId, notes: 'Recorded by CI integration.' });
      return { build: { id: build!.id, key: build!.key, state: build!.state, revision: build!.revision }, replayed: !!prior };
    });
  }

  /** FR-11-09: CI may record a deployment only for the exact authorized candidate. */
  @Post('integrations/deployments') @Throttle({ default: { limit: 30, ttl: 60000 } }) async deployments(@Headers('authorization') auth: string | undefined, @Headers('idempotency-key') key: string | undefined, @Body() raw: unknown) {
    if (!key) throw new BadRequestException('An idempotency key is required.');
    const t = await this.authenticate(auth, 'deployments');
    const v = parse(z.strictObject({ releaseId: uuid, buildId: uuid, environmentId: uuid, notes: note.default('Deployment recorded by CI integration.') }), raw);
    return this.ingest(t, 'integration-deployment', v.releaseId, key, { deployments: v }, async c => {
      const release = await c.tx.item.findFirst({ where: { projectId: c.projectId, kind: 'releases', id: v.releaseId } });
      if (!release) throw new BadRequestException('Release not found in this project.');
      const d = fields(release);
      if (release.state !== 'Authorized') throw new ConflictException('Release is not authorized for deployment.');
      if (d.buildId !== v.buildId || d.environmentId !== v.environmentId) throw new ConflictException('Deployment does not match the authorized candidate build and environment.');
      const next = await this.flow.command(c, 'releases', release.id, { action: 'deploy', revision: release.revision, notes: v.notes });
      return { release: { id: next.id, key: next.key, state: next.state, revision: next.revision } };
    });
  }

  private async authenticate(auth: string | undefined, needed: Scope): Promise<IntegrationToken> {
    const value = /^Bearer (qgt_[0-9a-f]{64})$/.exec(auth || '')?.[1];
    if (!value) throw new UnauthorizedException('A valid integration token is required.');
    const row = await this.db.integrationToken.findUnique({ where: { hash: sha256(value) } });
    if (!row || row.revokedAt || row.expiresAt.getTime() <= clock.now()) throw new UnauthorizedException('A valid integration token is required.');
    if (!row.scopes.includes(needed)) throw new ForbiddenException('This token is not allowed to ' + needed + '.');
    await this.db.integrationToken.update({ where: { id: row.id }, data: { lastUsedAt: clock.date() } });
    return row;
  }

  /**
   * Runs the command as the token's creator inside the normal locked, idempotent mutation,
   * so every role, scope and separation-of-duty rule still applies. Failures are recorded
   * in the project's integration history without request contents.
   */
  private async ingest(t: IntegrationToken, action: string, target: string, key: string | undefined, payload: unknown, run: Parameters<WorkflowService['mutate']>[4]) {
    try {
      const result = await this.flow.mutate(t.projectId, t.createdBy, key ? 'int:' + t.id + ':' + key : undefined, payload, async c => {
        const value = await run(c);
        await c.tx.event.create({ data: { projectId: t.projectId, actorId: t.createdBy, action, target: target.slice(0, 160), detail: { token: t.prefix, outcome: 'accepted' } } });
        return value;
      });
      return result;
    } catch (error) {
      const message = error instanceof Error ? error.message.slice(0, 300) : 'Rejected';
      await this.db.event
        .create({ data: { projectId: t.projectId, actorId: t.createdBy, action: action + '-rejected', target: target.slice(0, 160), reason: message, detail: { token: t.prefix, outcome: 'rejected' } } })
        .catch(() => undefined);
      throw error;
    }
  }
}
