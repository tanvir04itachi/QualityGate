import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Post, Req, Res, ServiceUnavailableException, UnauthorizedException, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtService } from '@nestjs/jwt';
import { verify as verifyPassword } from '@node-rs/argon2';
import { Response } from 'express';
import { z } from 'zod';
import { Db } from '../common/db';
import { ActorRequest, SessionGuard } from '../common/guard';
import { seal, sha256, token, unseal } from '../common/secrets';
import { newSecret, otpauth, verify as verifyTotp } from '../common/totp';
import { parse, uuid } from '../common/validation';
import { config } from '../config/env';
import { AuthController } from './auth.controller';
import { categories, criticalCategories } from './notifications';
import { clock } from '../common/clock';

type Sealed = { secret: string; lastStep: number };
const factor = z.strictObject({ code: z.string().regex(/^\d{6}$/).optional(), recoveryCode: z.string().regex(/^[0-9a-f]{10}$/).optional() });

@Controller()
export class SecurityController {
  private readonly auth: AuthController;
  constructor(
    private readonly db: Db,
    jwt: JwtService,
  ) {
    this.auth = new AuthController(db, jwt);
  }

  private async account(id: string) {
    const user = await this.db.user.findUniqueOrThrow({ where: { id } });
    if (!user.passwordHash) throw new ForbiddenException('Fictional demo identities cannot change account security.');
    return user;
  }

  /** Checks a TOTP code (each 30-second step accepted once) or consumes one recovery code. */
  private async secondFactor(userId: string, input: z.infer<typeof factor>, allowPending = false) {
    const user = await this.db.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.mfaSecret || (!user.mfaEnabled && !allowPending)) throw new ConflictException('Multi-factor authentication is not set up.');
    if (input.recoveryCode) {
      const digest = sha256(input.recoveryCode);
      if (!user.recoveryCodes.includes(digest)) return false;
      // Compare-and-set on the whole list so concurrent uses can neither reuse a code nor restore a spent one.
      const used = await this.db.user.updateMany({ where: { id: userId, recoveryCodes: { equals: user.recoveryCodes } }, data: { recoveryCodes: user.recoveryCodes.filter(c => c !== digest) } });
      if (used.count) await this.db.securityEvent.create({ data: { userId, actorId: userId, action: 'Recovery code used' } });
      return used.count === 1;
    }
    if (!input.code) return false;
    const sealed = JSON.parse(unseal(user.mfaSecret)) as Sealed;
    const step = verifyTotp(sealed.secret, input.code);
    if (step === null || step <= sealed.lastStep) return false;
    // Compare-and-set on the sealed value so two concurrent uses of one code cannot both succeed.
    const updated = await this.db.user.updateMany({ where: { id: userId, mfaSecret: user.mfaSecret }, data: { mfaSecret: seal(JSON.stringify({ ...sealed, lastStep: step })) } });
    return updated.count === 1;
  }

  private recoveryCodes() {
    const plain = Array.from({ length: 10 }, () => token(5));
    return { plain, hashed: plain.map(sha256) };
  }

  @Throttle({ default: { limit: config().LOGIN_RATE_LIMIT_PER_MINUTE, ttl: 60000 } })
  @Post('auth/mfa')
  async completeLogin(@Body() raw: unknown, @Res({ passthrough: true }) res: Response) {
    const v = parse(factor.extend({ challenge: z.string().length(64) }), raw);
    const ticket = await this.db.ticket.findUnique({ where: { hash: sha256(v.challenge) }, include: { user: true } });
    if (!ticket || ticket.kind !== 'mfa' || ticket.expiresAt <= clock.date() || !ticket.user.active) throw new UnauthorizedException('Sign-in challenge expired. Sign in again.');
    if (!(await this.secondFactor(ticket.userId, v))) throw new UnauthorizedException('Invalid verification code.');
    const session = await this.db.$transaction(async tx => {
      const removed = await tx.ticket.deleteMany({ where: { hash: ticket.hash } });
      if (!removed.count) throw new UnauthorizedException('Sign-in challenge expired. Sign in again.');
      return this.auth.issue(tx, ticket.userId);
    });
    this.auth.attach(res, session);
    return { ok: true };
  }

  @Post('me/mfa/setup')
  @UseGuards(SessionGuard)
  async setup(@Req() req: ActorRequest) {
    const user = await this.account(req.actor.id);
    if (user.mfaEnabled) throw new ConflictException('Multi-factor authentication is already enabled.');
    const secret = newSecret();
    await this.db.user.update({ where: { id: user.id }, data: { mfaSecret: seal(JSON.stringify({ secret, lastStep: 0 })), mfaEnabled: false, recoveryCodes: [] } });
    // The secret is shown once to enrol an authenticator app; only its sealed form is stored.
    return { secret, uri: otpauth(config().MFA_ISSUER, user.email, secret) };
  }

  @Post('me/mfa/enable')
  @UseGuards(SessionGuard)
  async enable(@Req() req: ActorRequest, @Body() raw: unknown) {
    const { code } = parse(z.strictObject({ code: z.string().regex(/^\d{6}$/) }), raw);
    const user = await this.account(req.actor.id);
    if (user.mfaEnabled) throw new ConflictException('Multi-factor authentication is already enabled.');
    if (!(await this.secondFactor(user.id, { code }, true))) throw new BadRequestException('Invalid verification code.');
    const codes = this.recoveryCodes();
    await this.db.$transaction([
      this.db.user.update({ where: { id: user.id }, data: { mfaEnabled: true, recoveryCodes: codes.hashed } }),
      this.db.securityEvent.create({ data: { userId: user.id, actorId: user.id, action: 'MFA enabled' } }),
    ]);
    return { recoveryCodes: codes.plain };
  }

  @Post('me/mfa/disable')
  @UseGuards(SessionGuard)
  async disable(@Req() req: ActorRequest, @Body() raw: unknown) {
    const v = parse(factor.extend({ password: z.string().min(1).max(128) }), raw);
    const user = await this.account(req.actor.id);
    if (!(await verifyPassword(user.passwordHash!, v.password))) throw new BadRequestException('Current password is incorrect.');
    if (!(await this.secondFactor(user.id, v))) throw new BadRequestException('Invalid verification code.');
    await this.db.$transaction([
      this.db.user.update({ where: { id: user.id }, data: { mfaEnabled: false, mfaSecret: null, recoveryCodes: [] } }),
      this.db.securityEvent.create({ data: { userId: user.id, actorId: user.id, action: 'MFA disabled' } }),
    ]);
    return { ok: true };
  }

  @Post('me/mfa/recovery-codes')
  @UseGuards(SessionGuard)
  async regenerate(@Req() req: ActorRequest, @Body() raw: unknown) {
    const { code } = parse(z.strictObject({ code: z.string().regex(/^\d{6}$/) }), raw);
    const user = await this.account(req.actor.id);
    if (!(await this.secondFactor(user.id, { code }))) throw new BadRequestException('Invalid verification code.');
    const codes = this.recoveryCodes();
    await this.db.$transaction([
      this.db.user.update({ where: { id: user.id }, data: { recoveryCodes: codes.hashed } }),
      this.db.securityEvent.create({ data: { userId: user.id, actorId: user.id, action: 'Recovery codes regenerated' } }),
    ]);
    return { recoveryCodes: codes.plain };
  }

  /**
   * FR-01-09 email verification. With EMAIL_ENABLED the link goes through the configured
   * local/free SMTP relay. Without email, local development returns the single-use token
   * to the signed-in owner of the address (documented fixture delivery); production refuses.
   */
  @Post('me/email/verification')
  @UseGuards(SessionGuard)
  async requestVerification(@Req() req: ActorRequest) {
    const user = await this.account(req.actor.id);
    if (user.emailVerifiedAt) return { verified: true };
    const value = token();
    await this.db.$transaction([
      this.db.ticket.deleteMany({ where: { userId: user.id, kind: 'verify-email' } }),
      this.db.ticket.create({ data: { hash: sha256(value), kind: 'verify-email', userId: user.id, expiresAt: new Date(clock.now() + 86400000) } }),
    ]);
    const cfg = config();
    if (cfg.EMAIL_ENABLED) {
      try {
        const nodemailer = await import('nodemailer');
        await nodemailer
          .createTransport({ host: cfg.SMTP_HOST, port: cfg.SMTP_PORT, secure: false })
          .sendMail({ from: cfg.EMAIL_FROM, to: user.email, subject: 'Verify your QualityGate email', text: `Verification code: ${value}\nIt expires in 24 hours.` });
      } catch {
        throw new ServiceUnavailableException('Email delivery is unavailable. Try again later.');
      }
      return { sent: true };
    }
    if (cfg.NODE_ENV === 'production') throw new ServiceUnavailableException('Email delivery is not configured.');
    return { sent: false, localDelivery: true, token: value };
  }

  @Post('auth/email/verify')
  async verifyEmail(@Body() raw: unknown) {
    const { token: value } = parse(z.strictObject({ token: z.string().length(64) }), raw);
    await this.db.$transaction(async tx => {
      const t = await tx.ticket.findUnique({ where: { hash: sha256(value) } });
      if (!t || t.kind !== 'verify-email' || t.expiresAt <= clock.date()) throw new ForbiddenException('Verification link unavailable.');
      await tx.ticket.delete({ where: { hash: t.hash } });
      await tx.user.update({ where: { id: t.userId }, data: { emailVerifiedAt: clock.date() } });
      await tx.securityEvent.create({ data: { userId: t.userId, action: 'Email verified' } });
    });
    return { ok: true };
  }

  /** FR-01-06 / FR-17-05: preferences; critical notification categories cannot be muted. */
  @Post('me/preferences')
  @UseGuards(SessionGuard)
  async preferences(@Req() req: ActorRequest, @Body() raw: unknown) {
    const v = parse(
      z.strictObject({
        muted: z.array(z.enum(categories as [string, ...string[]])).max(20).optional(),
        email: z.boolean().optional(),
        timezone: z.string().min(1).max(64).optional(),
      }),
      raw,
    );
    if (v.muted?.some(c => criticalCategories.includes(c))) throw new BadRequestException('Approval, gate and invalidation notifications cannot be muted.');
    if (v.timezone) {
      try {
        new Intl.DateTimeFormat('en', { timeZone: v.timezone });
      } catch {
        throw new BadRequestException('Unknown time zone.');
      }
    }
    const user = await this.db.user.findUniqueOrThrow({ where: { id: req.actor.id } });
    const preferences = { ...((user.preferences as object) || {}), ...v };
    await this.db.user.update({ where: { id: user.id }, data: { preferences } });
    return { preferences };
  }

  @Get('me/sessions')
  @UseGuards(SessionGuard)
  async sessions(@Req() req: ActorRequest) {
    const rows = await this.db.session.findMany({ where: { userId: req.actor.id, expiresAt: { gt: clock.date() } }, select: { id: true, expiresAt: true }, orderBy: { expiresAt: 'desc' } });
    return rows.map(s => ({ ...s, current: s.id === req.sid }));
  }

  @Post('me/sessions/revoke')
  @UseGuards(SessionGuard)
  async revoke(@Req() req: ActorRequest, @Body() raw: unknown) {
    const v = parse(z.strictObject({ id: uuid.optional(), others: z.literal(true).optional() }), raw);
    if (!v.id && !v.others) throw new BadRequestException('Choose a session or all other sessions.');
    const where = v.others ? { userId: req.actor.id, id: { not: req.sid } } : { userId: req.actor.id, id: v.id };
    const removed = await this.db.session.deleteMany({ where });
    await this.db.securityEvent.create({ data: { userId: req.actor.id, actorId: req.actor.id, action: 'Sessions revoked', detail: { count: removed.count } } });
    return { revoked: removed.count };
  }

  @Get('me/security-events')
  @UseGuards(SessionGuard)
  events(@Req() req: ActorRequest) {
    return this.db.securityEvent.findMany({ where: { userId: req.actor.id }, orderBy: { createdAt: 'desc' }, take: 100, select: { action: true, createdAt: true, detail: true } });
  }
}
