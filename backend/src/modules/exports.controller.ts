import { Body, Controller, Get, NotFoundException, Param, ParseUUIDPipe, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import { Item, Prisma } from '@prisma/client';
import { Response } from 'express';
import PDFDocument from 'pdfkit';
import { z } from 'zod';
import { config } from '../config/env';
import { Cell, toCsv } from '../common/csv';
import { Db } from '../common/db';
import { ActorRequest, SessionGuard } from '../common/guard';
import { sha256 } from '../common/secrets';
import { parse, uuid } from '../common/validation';
import { Sheet, toXlsx } from '../common/xlsx';
import { InsightsController } from './insights.controller';
import { rateText } from './policy';
import { readers } from './project.controller';
import { evaluate, fields, Fields } from './readiness';
import { requireRole, scope } from './workflow.service';
import { clock } from '../common/clock';

const datasets = ['executions', 'defects', 'traceability', 'requirements', 'cases', 'audit'] as const;
type Dataset = (typeof datasets)[number];
const auditRoles = ['PM', 'QL', 'RM', 'AU'];
const format = z.enum(['csv', 'xlsx']).default('csv');
const mime = { csv: 'text/csv; charset=utf-8', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', pdf: 'application/pdf' };

/**
 * FR-09-06, FR-16-05, FR-18-06: exports. Every export is scoped to the actor's project,
 * neutralizes spreadsheet formulas, carries a SHA-256 checksum header, and is itself
 * recorded in the audit history so the checksum can be verified later.
 */
@Controller('projects/:projectId')
@UseGuards(SessionGuard)
export class ExportsController {
  readonly insights: InsightsController;
  constructor(readonly db: Db) {
    this.insights = new InsightsController(db);
  }

  private async send(res: Response, p: string, actor: string, dataset: string, kind: 'csv' | 'xlsx' | 'pdf', body: Buffer, rows: number, targetId?: string, truncated = false) {
    const checksum = sha256(body);
    await this.db.event.create({ data: { projectId: p, actorId: actor, action: 'export', target: dataset, targetId, detail: { format: kind, rows, truncated, sha256: checksum, bytes: body.length } } });
    const stamp = clock.date().toISOString().slice(0, 10);
    res.setHeader('content-type', mime[kind]);
    res.setHeader('content-disposition', `attachment; filename="${dataset}-${stamp}${truncated ? `-first-${rows}-rows` : ''}.${kind}"`);
    res.setHeader('x-content-sha256', checksum);
    // The list is longer than the row limit. The file name says so, because a person never sees the header.
    if (truncated) res.setHeader('x-export-truncated', 'true');
    res.setHeader('x-content-type-options', 'nosniff');
    res.send(body);
  }

  private encode(kind: 'csv' | 'xlsx', name: string, header: string[], rows: Cell[][]) {
    return kind === 'csv' ? Buffer.from(toCsv(header, rows), 'utf8') : toXlsx([{ name, header, rows }]);
  }

  /** Contract endpoint kept for compatibility: the release readiness summary as CSV. */
  @Get('reports/summary.csv') async summary(@Param('projectId', ParseUUIDPipe) p: string, @Query('release') releaseId: string, @Req() r: ActorRequest, @Res() res: Response) {
    const c = await scope(this.db, p, r.actor.id);
    requireRole(c.roles, [...readers, 'ST']);
    const release = await this.release(p, parse(uuid, releaseId));
    const report = await this.report(release);
    const rows: Cell[][] = report ? report.gates.map((g: Fields) => [release.key, g.key, g.label, g.actual, g.threshold, g.numerator, g.denominator, g.result, g.advisory ? 'Advisory' : 'Blocking']) : [];
    await this.send(res, p, c.actor, 'release-summary', 'csv', this.encode('csv', 'Summary', ['Release', 'Gate', 'Label', 'Actual', 'Threshold', 'Numerator', 'Denominator', 'Result', 'Type'], rows), rows.length, release.id);
  }

  @Get('exports/:dataset') async dataset(@Param('projectId', ParseUUIDPipe) p: string, @Param('dataset') raw: string, @Query() query: unknown, @Req() r: ActorRequest, @Res() res: Response) {
    const c = await scope(this.db, p, r.actor.id);
    const dataset = parse(z.enum(datasets), raw) as Dataset;
    requireRole(c.roles, dataset === 'audit' ? auditRoles : readers);
    const q = parse(z.strictObject({ format, release: uuid.optional(), from: z.iso.date().optional(), to: z.iso.date().optional() }), query);
    const max = config().EXPORT_MAX_ROWS;
    const limit = max + 1; // One more row than allowed tells a full export from a cut one.
    let header: string[] = [];
    let rows: Cell[][] = [];
    if (dataset === 'executions') {
      const slots = await this.items(p, 'slots', limit, q.release);
      header = ['Key', 'Case', 'Case revision', 'Cycle', 'Build', 'Environment', 'Assignee', 'Category', 'Mandatory', 'State', 'Attempts', 'Updated'];
      const cases = await this.db.item.findMany({ where: { projectId: p, kind: 'cases', id: { in: [...new Set(slots.map(s => fields(s).caseId as string))] } }, select: { id: true, key: true } });
      const caseKeys = new Map(cases.map(x => [x.id, x.key]));
      rows = slots.map(s => {
        const d = fields(s);
        return [s.key, caseKeys.get(d.caseId) ?? d.caseId, d.caseRevision, d.cycleId, d.buildId, d.environmentId, d.assigneeId, d.category, !!d.mandatory, s.state, d.attempt ?? 0, s.updatedAt];
      });
    } else if (dataset === 'defects') {
      const defects = await this.items(p, 'defects', limit);
      header = ['Key', 'Title', 'Severity', 'Priority', 'State', 'Assignee', 'Build', 'Environment', 'Root cause', 'Reopened', 'Release', 'Created'];
      rows = defects.map(x => {
        const d = fields(x);
        return [x.key, x.title, d.severity, d.priority, x.state, d.assigneeId, d.buildId, d.environmentId, d.rootCause, d.reopenCount ?? 0, d.releaseId, x.createdAt];
      });
    } else if (dataset === 'traceability') {
      const rtm = q.release ? await this.insights.rtm(p, r, q.release) : await this.insights.projectRtm(p);
      header = ['Requirement', 'Title', 'Revision', 'Status', 'Design', 'Executed', 'Verified', 'Cases', 'Slots', 'Defects', 'Release', 'Build', 'Policy'];
      // FR-09-06: every row names the release, candidate and policy version it was computed for.
      const about = (rtm as Fields).release as Fields | undefined;
      const named = about ? await this.db.item.findMany({ where: { projectId: p, id: { in: [about.buildId, about.policyId].filter(Boolean) } }, select: { id: true, key: true, title: true } }) : [];
      const label = (id?: string) => named.filter(x => x.id === id).map(x => `${x.key} · ${x.title}`)[0] ?? null;
      const context: Cell[] = about ? [about.key, label(about.buildId), about.policyId ? `${label(about.policyId)} r${about.policyRevision}` : null] : ['Project (no release)', null, null];
      rows = (rtm.rows as Fields[]).map(x => [
        x.key,
        x.title,
        x.revision,
        x.status,
        x.design,
        x.executed,
        x.verified,
        (x.cases || []).map((k: Fields) => `${k.key ?? k.id}@${k.revision}`).join('; '),
        (x.slots || []).map((s: Fields) => `${s.key}:${s.state}`).join('; '),
        (x.defects || []).map((d: Fields) => `${d.key}:${d.state}`).join('; '),
        ...context,
      ]);
    } else if (dataset === 'requirements' || dataset === 'cases') {
      const list = await this.items(p, dataset, limit);
      header = ['Key', 'Title', 'State', 'Revision', 'Priority', 'Module', 'Updated'];
      rows = list.map(x => [x.key, x.title, x.state, x.revision, fields(x).priority, fields(x).moduleId, x.updatedAt]);
    } else {
      const where: Prisma.EventWhereInput = {
        projectId: p,
        ...(q.from || q.to ? { createdAt: { ...(q.from ? { gte: new Date(q.from + 'T00:00:00Z') } : {}), ...(q.to ? { lt: new Date(new Date(q.to + 'T00:00:00Z').getTime() + 86400000) } : {}) } } : {}),
      };
      const events = await this.db.event.findMany({ where, take: limit, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], include: { actor: { select: { name: true } } } });
      // FR-18-06: the exported file itself states its range and when it was generated.
      const generated = clock.date();
      header = ['Id', 'Time', 'Actor', 'Action', 'Target', 'Reason', 'Detail', 'Range from', 'Range to', 'Generated'];
      rows = events.map(e => [e.id, e.createdAt, e.actor.name, e.action, e.target, e.reason, e.detail ? JSON.stringify(e.detail) : '', q.from ?? 'Start', q.to ?? 'Now', generated]);
    }
    await this.send(res, p, c.actor, dataset, q.format, this.encode(q.format, dataset, header, rows.slice(0, max)), Math.min(rows.length, max), undefined, rows.length > max);
  }

  /** FR-16-05: release evidence package as PDF or a multi-sheet XLSX workbook. */
  @Get('releases/:releaseId/evidence') async evidence(@Param('projectId', ParseUUIDPipe) p: string, @Param('releaseId', ParseUUIDPipe) id: string, @Query('format') raw: string | undefined, @Req() r: ActorRequest, @Res() res: Response) {
    const c = await scope(this.db, p, r.actor.id);
    requireRole(c.roles, [...readers, 'ST']);
    const kind = parse(z.enum(['pdf', 'xlsx']).default('pdf'), raw);
    const release = await this.release(p, id);
    const d = fields(release);
    const report = await this.report(release);
    const project = await this.db.project.findUniqueOrThrow({ where: { id: p }, select: { key: true, name: true } });
    const gates: Cell[][] = (report?.gates || []).map((g: Fields) => [g.key, g.label, g.actual, g.threshold, g.numerator, g.denominator, g.result, g.advisory ? 'Advisory' : 'Blocking']);
    const rtm: Cell[][] = (report?.rows || []).map((x: Fields) => [x.key, x.title, x.revision, x.status, x.design, x.executed, x.verified]);
    const decisions: Cell[][] = ((d.decisions as Fields[]) || []).map(x => [x.type, x.status, x.actor, x.delegatedFrom, x.time, x.remarks, x.evaluationId, x.invalidatedReason]);
    const m = (report?.metrics || {}) as Fields;
    const rate = (v: unknown) => (typeof v === 'number' ? rateText(v) : 'N/A');
    const distribution: Cell[][] = report
      ? [['Total slots', m.total], ...Object.entries((m.outcomes as Record<string, number>) || {}), ['Approved optional skips', m.skipped], ['Completion', rate(m.completion)], ['Pass rate', rate(m.passRate)], ['Design coverage', rate(m.design)], ['Verification coverage', rate(m.verification)]]
      : [];
    const defects: Cell[][] = ((report?.defects ?? d.defects ?? []) as Fields[]).map(x => [x.key, x.severity, x.priority, x.state]);
    const evaluationStatus = d.finalReport
      ? 'Final (recorded at deployment)'
      : !d.evaluation
        ? 'Not evaluated'
        : d.evaluation.readinessRevision === d.readiness && d.evaluation.fingerprint === report?.fingerprint
          ? 'Current'
          : 'STALE: evidence changed after the last evaluation';
    const limitations: Cell[][] = [
      ['Recorded evidence only. QualityGate does not run tests or deploy software.'],
      ['Results from other builds or environments are not included.'],
      [d.finalReport ? 'Figures are the snapshot stored at deployment. Later defects are not reflected.' : 'Figures are live as of the generated time and may change until deployment.'],
      ['Decisions marked Invalidated do not authorize this release.'],
    ];
    const meta: Cell[][] = [
      ['Project', `${project.key} · ${project.name}`],
      ['Release', `${release.key} · ${release.title}`],
      ['State', release.state],
      ['Version', d.version],
      ['Baseline', d.baseline],
      ['Readiness revision', d.readiness],
      ['Build', d.buildId],
      ['Environment', d.environmentId],
      ['Policy revision', d.policyRevision],
      ['Readiness', report?.readiness ?? 'Not baselined'],
      ['Evaluation', evaluationStatus],
      ['Fingerprint', report?.fingerprint],
      ['Historical (frozen at deployment)', !!d.finalReport],
      ['Generated', clock.date().toISOString()],
    ];
    if (kind === 'xlsx') {
      const sheets: Sheet[] = [
        { name: 'Release', header: ['Field', 'Value'], rows: meta },
        { name: 'Gates', header: ['Gate', 'Label', 'Actual', 'Threshold', 'Numerator', 'Denominator', 'Result', 'Type'], rows: gates },
        { name: 'Test distribution', header: ['Measure', 'Value'], rows: distribution },
        { name: 'Defects', header: ['Defect', 'Severity', 'Priority', 'State'], rows: defects },
        { name: 'Traceability', header: ['Requirement', 'Title', 'Revision', 'Status', 'Design', 'Executed', 'Verified'], rows: rtm },
        { name: 'Decisions', header: ['Type', 'Status', 'Actor', 'Delegated from', 'Time', 'Remarks', 'Evaluation', 'Invalidated because'], rows: decisions },
        { name: 'Limitations', header: ['Limitation'], rows: limitations },
      ];
      return this.send(res, p, c.actor, 'release-evidence-' + release.key, 'xlsx', toXlsx(sheets), gates.length + rtm.length + decisions.length, release.id);
    }
    const pdf = await renderPdf(`Release evidence · ${release.key}`, [
      { heading: 'Release', rows: meta },
      { heading: 'Gates', header: ['Gate', 'Actual', 'Threshold', 'Result'], rows: gates.map(g => [g[0], g[2], g[3], g[6] + (g[7] === 'Advisory' ? ' (advisory)' : '')]) },
      { heading: 'Test distribution', rows: distribution },
      { heading: 'Unresolved relevant defects', header: ['Defect', 'Severity', 'Priority', 'State'], rows: defects },
      { heading: 'Traceability', header: ['Requirement', 'Revision', 'Status'], rows: rtm.map(x => [x[0], x[2], x[3]]) },
      { heading: 'Decisions', header: ['Type', 'Status', 'Time', 'Remarks'], rows: decisions.map(x => [x[0], x[1], x[4], x[1] === 'Invalidated' ? x[7] : x[5]]) },
      { heading: 'Limitations', rows: limitations },
    ]);
    return this.send(res, p, c.actor, 'release-evidence-' + release.key, 'pdf', pdf, gates.length + rtm.length + decisions.length, release.id);
  }

  /** FR-18-06: confirm that an export checksum was produced by this project and when. */
  @Post('exports/verify') async verify(@Param('projectId', ParseUUIDPipe) p: string, @Body() raw: unknown, @Req() r: ActorRequest) {
    const c = await scope(this.db, p, r.actor.id);
    requireRole(c.roles, readers);
    const { sha256: checksum } = parse(z.strictObject({ sha256: z.string().regex(/^[a-f0-9]{64}$/) }), raw);
    const event = await this.db.event.findFirst({ where: { projectId: p, action: 'export', detail: { path: ['sha256'], equals: checksum } }, include: { actor: { select: { name: true } } } });
    return event ? { verified: true, dataset: event.target, exportedAt: event.createdAt, exportedBy: event.actor.name, detail: event.detail } : { verified: false };
  }

  private async items(p: string, kind: string, limit: number, releaseId?: string) {
    let ids: string[] | undefined;
    if (releaseId) ids = (fields(await this.release(p, releaseId)).slots as string[]) || [];
    return this.db.item.findMany({ where: { projectId: p, kind, ...(ids ? { id: { in: ids } } : {}) }, orderBy: { key: 'asc' }, take: limit });
  }

  private async release(p: string, id: string) {
    const release = await this.db.item.findFirst({ where: { projectId: p, kind: 'releases', id } });
    if (!release) throw new NotFoundException();
    return release;
  }

  private async report(release: Item) {
    const d = fields(release);
    if (d.finalReport) return d.finalReport as Fields;
    return d.baseline ? ((await this.db.$transaction(tx => evaluate(tx, release), { isolationLevel: 'RepeatableRead' })) as Fields) : null;
  }
}

type Section = { heading: string; header?: string[]; rows: Cell[][] };

/** A plain, text-only PDF built with the bundled standard fonts (no external assets). */
function renderPdf(title: string, sections: Section[]): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 48, info: { Title: title, Producer: 'QualityGate' } });
    const chunks: Buffer[] = [];
    doc.on('data', chunk => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    const text = (v: Cell) => (v === null || v === undefined ? '—' : v instanceof Date ? v.toISOString() : String(v));
    doc.font('Helvetica-Bold').fontSize(16).text(title);
    doc.moveDown();
    for (const s of sections) {
      doc.font('Helvetica-Bold').fontSize(12).text(s.heading);
      doc.moveDown(0.3);
      if (s.header) doc.font('Helvetica-Bold').fontSize(9).text(s.header.join('  |  '));
      doc.font('Helvetica').fontSize(9);
      if (!s.rows.length) doc.text('None recorded.');
      for (const row of s.rows) doc.text(row.map(text).join('  |  '), { width: 499 });
      doc.moveDown();
    }
    doc.end();
  });
}
