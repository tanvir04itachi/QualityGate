import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, NotFoundException, Param, ParseUUIDPipe, Post, Req, Res, ServiceUnavailableException, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Response } from 'express';
import { z } from 'zod';
import { Db } from '../common/db';
import { ActorRequest, SessionGuard } from '../common/guard';
import { sha256 } from '../common/secrets';
import { note, parse, title } from '../common/validation';
import { config } from '../config/env';
import { readers } from './project.controller';
import { requireRole, scope } from './workflow.service';
import { clock } from '../common/clock';

/** Kinds that accept evidence files (FR-04-08 requirements, FR-07-07 executions, defects). */
const targets = ['requirements', 'cases', 'slots', 'defects', 'releases'];
const writers = ['PM', 'DEV', 'QA', 'AE', 'QL', 'RM'];

/** Allowed types, identified by content (magic bytes), never by the client's claim alone. */
const types: { mime: string; ext: string[]; sniff: (b: Buffer) => boolean }[] = [
  { mime: 'image/png', ext: ['png'], sniff: b => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { mime: 'image/jpeg', ext: ['jpg', 'jpeg'], sniff: b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: 'application/pdf', ext: ['pdf'], sniff: b => b.subarray(0, 5).toString('latin1') === '%PDF-' },
  {
    mime: 'text/plain',
    ext: ['txt', 'log'],
    // Plain UTF-8 text without NUL bytes or other binary control characters.
    sniff: b => {
      if (b.includes(0)) return false;
      const text = b.toString('utf8');
      // eslint-disable-next-line no-control-regex
      return Buffer.from(text, 'utf8').equals(b) && !/[\x01-\x08\x0b\x0e-\x1f]/.test(text);
    },
  },
];

function enabled() {
  const cfg = config();
  if (!cfg.ATTACHMENTS_ENABLED) throw new ServiceUnavailableException('Attachments are disabled on this server.');
  return cfg;
}

/** Display names are reduced to a safe file name; storage uses a random key, never the name. */
const safeName = (name: string) => name.normalize('NFKC').replace(/[^\p{L}\p{N}._ -]/gu, '_').replace(/^\.+/, '').slice(0, 120) || 'file';

@Controller('projects/:projectId')
@UseGuards(SessionGuard)
export class AttachmentsController {
  constructor(readonly db: Db) {}

  @Get('records/:kind/:id/attachments') async list(@Param('projectId', ParseUUIDPipe) p: string, @Param('kind') kind: string, @Param('id', ParseUUIDPipe) id: string, @Req() r: ActorRequest) {
    const c = await scope(this.db, p, r.actor.id);
    requireRole(c.roles, readers);
    await this.target(p, kind, id);
    return this.db.attachment.findMany({ where: { projectId: p, itemId: id, removedAt: null }, orderBy: { createdAt: 'asc' }, select: { id: true, name: true, mime: true, size: true, sha256: true, uploaderId: true, createdAt: true } });
  }

  // NFR-04: uploads are limited more strictly than other requests.
  @Post('records/:kind/:id/attachments') @Throttle({ default: { limit: 30, ttl: 60000 } }) async upload(@Param('projectId', ParseUUIDPipe) p: string, @Param('kind') kind: string, @Param('id', ParseUUIDPipe) id: string, @Body() raw: unknown, @Req() r: ActorRequest) {
    const cfg = enabled();
    const v = parse(z.strictObject({ name: title, content: z.string().min(1).max(Math.ceil(cfg.ATTACHMENT_MAX_BYTES * 1.37) + 8) }), raw);
    const c = await scope(this.db, p, r.actor.id);
    requireRole(c.roles, writers);
    if (c.demo) throw new ForbiddenException('Files cannot be uploaded in the demo workspace.');
    const item = await this.target(p, kind, id);
    if (['Archived', 'Closed', 'Released', 'Completed'].includes(item.state)) throw new BadRequestException('Files cannot be added to a closed record.');
    await this.writable(p);
    if ((await this.db.attachment.count({ where: { projectId: p, itemId: id, removedAt: null } })) >= 5) throw new BadRequestException('A record can hold up to five files.');
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(v.content)) throw new BadRequestException('Content must be base64.');
    const bytes = Buffer.from(v.content, 'base64');
    if (!bytes.length || bytes.length > cfg.ATTACHMENT_MAX_BYTES) throw new BadRequestException(`Files must be between 1 byte and ${cfg.ATTACHMENT_MAX_BYTES} bytes.`);
    const name = safeName(v.name);
    const ext = name.split('.').pop()!.toLowerCase();
    const type = types.find(t => t.ext.includes(ext));
    if (!type || !type.sniff(bytes)) throw new BadRequestException('Only PNG, JPEG, PDF and plain-text files are accepted, and the content must match the file type.');
    const storageKey = randomUUID();
    const dir = join(cfg.ATTACHMENTS_DIR, p);
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, storageKey), bytes, { flag: 'wx' });
    const digest = sha256(bytes);
    return this.db.$transaction(async tx => {
      const row = await tx.attachment.create({ data: { projectId: p, itemId: id, uploaderId: c.actor, name, mime: type.mime, size: bytes.length, sha256: digest, storageKey } });
      await tx.event.create({ data: { projectId: p, actorId: c.actor, action: 'attach', target: item.key, targetId: item.id, detail: { attachmentId: row.id, name, mime: type.mime, size: bytes.length, sha256: digest } } });
      return { id: row.id, name: row.name, mime: row.mime, size: row.size, sha256: row.sha256, createdAt: row.createdAt };
    });
  }

  @Get('attachments/:attachmentId') async download(@Param('projectId', ParseUUIDPipe) p: string, @Param('attachmentId', ParseUUIDPipe) id: string, @Req() r: ActorRequest, @Res() res: Response) {
    const cfg = enabled();
    const c = await scope(this.db, p, r.actor.id);
    requireRole(c.roles, readers);
    const row = await this.db.attachment.findFirst({ where: { projectId: p, id, removedAt: null } });
    if (!row) throw new NotFoundException();
    const bytes = await readFile(join(cfg.ATTACHMENTS_DIR, p, row.storageKey)).catch(() => {
      throw new NotFoundException('File content is unavailable.');
    });
    if (sha256(bytes) !== row.sha256) throw new NotFoundException('File content failed its integrity check.');
    res.setHeader('content-type', row.mime);
    res.setHeader('content-length', String(bytes.length));
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('content-security-policy', "default-src 'none'; sandbox");
    // Images may be previewed inline; every other type is offered as a download.
    const inline = row.mime.startsWith('image/');
    res.setHeader('content-disposition', `${inline ? 'inline' : 'attachment'}; filename="${row.name.replace(/"/g, '')}"; filename*=UTF-8''${encodeURIComponent(row.name)}`);
    res.send(bytes);
  }

  /** Soft removal keeps the audit trail; the stored bytes stay until retention cleanup. */
  @Post('attachments/:attachmentId/remove') async remove(@Param('projectId', ParseUUIDPipe) p: string, @Param('attachmentId', ParseUUIDPipe) id: string, @Body() raw: unknown, @Req() r: ActorRequest) {
    enabled();
    const { reason } = parse(z.strictObject({ reason: note }), raw);
    const c = await scope(this.db, p, r.actor.id);
    const row = await this.db.attachment.findFirst({ where: { projectId: p, id, removedAt: null }, include: { item: { select: { key: true } } } });
    if (!row) throw new NotFoundException();
    if (row.uploaderId !== c.actor) requireRole(c.roles, ['PM', 'QL']);
    await this.writable(p);
    return this.db.$transaction(async tx => {
      await tx.attachment.update({ where: { id }, data: { removedAt: clock.date() } });
      await tx.event.create({ data: { projectId: p, actorId: c.actor, action: 'detach', target: row.item.key, targetId: row.itemId, reason, detail: { attachmentId: id, name: row.name, sha256: row.sha256 } } });
      return { id, removed: true };
    });
  }

  /** FR-03-04: On Hold, Completed and Archived projects are read-only. */
  private async writable(p: string) {
    const project = await this.db.project.findUniqueOrThrow({ where: { id: p }, select: { state: true } });
    if (!['Active', 'Draft'].includes(project.state)) throw new ConflictException('Project is read-only.');
  }

  private async target(p: string, kind: string, id: string) {
    if (!targets.includes(kind)) throw new BadRequestException('Files can be attached to requirements, cases, executions, defects and releases.');
    const item = await this.db.item.findFirst({ where: { projectId: p, kind, id } });
    if (!item) throw new NotFoundException();
    return item;
  }
}
