import { BadRequestException, Body, Controller, Headers, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { parseCsv } from '../common/csv';
import { Db, Tx } from '../common/db';
import { ActorRequest, SessionGuard } from '../common/guard';
import { parse } from '../common/validation';
import { readXlsx } from '../common/xlsx';
import { config } from '../config/env';
import { kinds } from './catalog';
import { Fields } from './readiness';
import { requireRole, scope, WorkflowService } from './workflow.service';

const writers = kinds.cases.roles;
const upload = z.strictObject({
  format: z.enum(['csv', 'xlsx']),
  /** CSV text, or base64 for XLSX. */
  content: z.string().min(1).max(8 * 1024 * 1024),
  duplicates: z.enum(['skip', 'create']).default('skip'),
});

/** Accepted column headings (case-insensitive) → case form fields. */
const columns: Record<string, string> = {
  title: 'title',
  priority: 'priority',
  type: 'type',
  scenario: 'scenario',
  steps: 'steps',
  expected: 'expected',
  'expected result': 'expected',
  preconditions: 'preconditions',
  'test data': 'testData',
  tags: 'tags',
  mandatory: 'mandatory',
  module: 'module',
  suite: 'suite',
  notes: 'notes',
};

type Row = { line: number; title: string; data: Fields; status: 'valid' | 'invalid' | 'duplicate'; errors: string[]; duplicateOf?: string };

/**
 * FR-06-09: case import from CSV or XLSX. Preview validates every row and reports
 * duplicates without changing anything; commit requires an idempotency key, refuses a
 * file with invalid rows, and applies the chosen duplicate handling explicitly.
 */
@Controller('projects/:projectId/imports/cases')
@UseGuards(SessionGuard)
export class ImportsController {
  constructor(
    readonly db: Db,
    readonly flow: WorkflowService,
  ) {}

  @Post('preview') async preview(@Param('projectId', ParseUUIDPipe) p: string, @Body() raw: unknown, @Req() r: ActorRequest) {
    const c = await scope(this.db, p, r.actor.id);
    requireRole(c.roles, writers);
    const v = parse(upload, raw);
    const rows = await analyse(this.db, p, v);
    return summarise(rows, v.duplicates);
  }

  @Post('commit') async commit(@Param('projectId', ParseUUIDPipe) p: string, @Body() raw: unknown, @Req() r: ActorRequest, @Headers('idempotency-key') key?: string) {
    if (!key) throw new BadRequestException('Import requires an idempotency key.');
    const v = parse(upload, raw);
    return this.flow.mutate(p, r.actor.id, key, { import: 'cases', v }, async c => {
      requireRole(c.roles, writers);
      const rows = await analyse(c.tx, p, v);
      const invalid = rows.filter(x => x.status === 'invalid');
      if (invalid.length) throw new BadRequestException(`Fix ${invalid.length} invalid row(s) before importing; nothing was imported.`);
      const created: { line: number; id: string; key: string }[] = [];
      for (const row of rows) {
        if (row.status === 'duplicate' && v.duplicates === 'skip') continue;
        const item = await this.flow.create(c, 'cases', { title: row.title, data: row.data });
        created.push({ line: row.line, id: item.id, key: item.key });
      }
      return { ...summarise(rows, v.duplicates), created };
    });
  }
}

function summarise(rows: Row[], duplicates: 'skip' | 'create') {
  const count = (s: Row['status']) => rows.filter(x => x.status === s).length;
  return {
    total: rows.length,
    valid: count('valid'),
    invalid: count('invalid'),
    duplicates: count('duplicate'),
    duplicateHandling: duplicates,
    willCreate: count('valid') + (duplicates === 'create' ? count('duplicate') : 0),
    rows,
  };
}

async function analyse(tx: Tx | Db, projectId: string, v: z.infer<typeof upload>): Promise<Row[]> {
  const max = config().IMPORT_MAX_ROWS;
  let table: string[][];
  try {
    if (v.format === 'csv') table = parseCsv(v.content, max + 1);
    else {
      const buffer = Buffer.from(v.content, 'base64');
      if (!buffer.length) throw new Error('The workbook is empty.');
      table = readXlsx(buffer, max + 1);
    }
  } catch (error) {
    // Parser failures (malformed, oversized, encrypted, DOCTYPE) are the caller's input errors.
    if (error instanceof RangeError) throw new BadRequestException('Workbook content exceeds the size limit.');
    throw new BadRequestException(error instanceof Error ? error.message : 'Unreadable file.');
  }
  const [head, ...body] = table.filter(line => line.some(cell => cell.trim()));
  if (!head) throw new BadRequestException('The file has no header row.');
  if (body.length > max) throw new BadRequestException(`Import is limited to ${max} rows.`);
  const map = head.map(h => columns[h.trim().toLowerCase()]);
  const unknown = head.filter((h, i) => h.trim() && !map[i]);
  if (unknown.length) throw new BadRequestException('Unknown column(s): ' + unknown.slice(0, 10).join(', ') + '.');
  for (const needed of ['title', 'steps', 'expected']) if (!map.includes(needed)) throw new BadRequestException(`The "${needed}" column is required.`);

  const [modules, suites, existing] = await Promise.all([
    tx.item.findMany({ where: { projectId, kind: 'modules', state: { not: 'Archived' } }, select: { id: true, key: true, title: true } }),
    tx.item.findMany({ where: { projectId, kind: 'suites', state: { not: 'Archived' } }, select: { id: true, key: true, title: true } }),
    tx.item.findMany({ where: { projectId, kind: 'cases', state: { not: 'Archived' } }, select: { key: true, title: true } }),
  ]);
  const resolve = (list: { id: string; key: string; title: string }[], value: string) =>
    list.find(x => x.key.toLowerCase() === value.toLowerCase()) || list.filter(x => x.title.toLowerCase() === value.toLowerCase()).at(0);
  const seen = new Map<string, string>(existing.map(x => [normal(x.title), x.key]));
  const form = kinds.cases.form;

  return body.map((cells, index) => {
    const line = index + 2;
    const errors: string[] = [];
    const record: Fields = {};
    map.forEach((field, i) => {
      const value = (cells[i] ?? '').trim();
      if (field && value) record[field] = value;
    });
    const titleText = String(record.title || '');
    delete record.title;
    if (record.mandatory !== undefined) {
      const flag = String(record.mandatory).toLowerCase();
      if (!['true', 'false', 'yes', 'no', '1', '0'].includes(flag)) errors.push('Mandatory must be yes or no.');
      record.mandatory = ['true', 'yes', '1'].includes(flag);
    }
    for (const [field, list, label] of [
      ['module', modules, 'Module'],
      ['suite', suites, 'Case folder'],
    ] as const) {
      if (record[field] === undefined) continue;
      const found = resolve(list, record[field]);
      if (!found) errors.push(`${label} "${record[field]}" was not found.`);
      else record[field === 'module' ? 'moduleId' : 'suiteId'] = found.id;
      delete record[field];
    }
    if (!titleText) errors.push('Title is required.');
    else if (titleText.length > 160) errors.push('Title exceeds 160 characters.');
    const checked = form.safeParse(record);
    if (!checked.success) for (const issue of checked.error.issues.slice(0, 5)) errors.push(`${issue.path.join('.') || 'row'}: ${issue.message}`);
    const data = checked.success ? (checked.data as Fields) : record;
    if (errors.length) return { line, title: titleText, data, status: 'invalid', errors };
    const key = normal(titleText);
    const duplicateOf = seen.get(key);
    if (duplicateOf) return { line, title: titleText, data, status: 'duplicate', errors, duplicateOf };
    seen.set(key, `row ${line}`);
    return { line, title: titleText, data, status: 'valid', errors };
  });
}

const normal = (text: string) => text.trim().replace(/\s+/g, ' ').toLowerCase();
