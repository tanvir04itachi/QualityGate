import { BadRequestException } from '@nestjs/common';
import { SaxesParser } from 'saxes';
import { z } from 'zod';
import { note, title, uuid } from '../common/validation';
import { config } from '../config/env';

const outcome = z.enum(['Passed', 'Failed', 'Blocked', 'Skipped']);
export const result = z.strictObject({
  name: title,
  outcome,
  observation: note,
  duration: z.number().finite().nonnegative().default(0),
  attempts: z.number().int().min(1).default(1),
});
export type RunResult = z.infer<typeof result>;

/**
 * Automation run record (FR-15-02). buildId/environmentId are optional: a run whose
 * candidate cannot be resolved is stored as Unmatched and can never become evidence.
 */
export const runForm = z.strictObject({
  buildId: uuid.optional(),
  environmentId: uuid.optional(),
  provider: title.default('local'),
  externalId: title,
  suite: title.default('default'),
  commit: z.string().max(80).optional(),
  results: z.array(result).min(1).max(5000),
});

function bounded(text: string) {
  if (Buffer.byteLength(text) > config().REPORT_MAX_BYTES) throw new BadRequestException('Report exceeds the configured size limit.');
}

function capped(rows: RunResult[]) {
  if (rows.length > config().REPORT_MAX_RESULTS) throw new BadRequestException('Report contains too many results.');
  return rows;
}

/** JUnit XML. DOCTYPE (and therefore external entities) is rejected; depth and size are bounded. */
export function parseReport(xml: string) {
  bounded(xml);
  const rows: RunResult[] = [];
  let current: RunResult | null = null,
    depth = 0;
  const parser = new SaxesParser();
  parser.on('doctype', () => {
    throw Error();
  });
  parser.on('opentag', tag => {
    if (++depth > 24 || (depth === 1 && !['testsuites', 'testsuite'].includes(tag.name))) throw Error();
    if (tag.name === 'testcase') {
      if (current || rows.length >= config().REPORT_MAX_RESULTS) throw Error();
      const name = String(tag.attributes.name || ''),
        suite = String(tag.attributes.classname || '');
      current = { name: suite ? suite + '.' + name : name, outcome: 'Passed', observation: 'JUnit testcase completed', duration: Number(tag.attributes.time || 0), attempts: 1 };
    } else if (current && ['failure', 'error', 'skipped'].includes(tag.name)) {
      current.outcome = tag.name === 'skipped' ? 'Skipped' : 'Failed';
      current.observation = String(tag.attributes.message || tag.name).slice(0, 4000) || tag.name;
    }
  });
  parser.on('closetag', tag => {
    depth--;
    if (tag.name === 'testcase' && current) {
      rows.push(result.parse(current));
      current = null;
    }
  });
  try {
    parser.write(xml).close();
    if (!rows.length) throw Error();
  } catch {
    throw new BadRequestException('Invalid or unsupported JUnit report.');
  }
  return rows;
}

/**
 * Playwright JSON reporter output (FR-15-08). Only the static result data is read;
 * nothing in the report is executed. Retries are reported as attempts; the final
 * result decides the outcome.
 */
export function parsePlaywright(raw: string) {
  bounded(raw);
  let doc: unknown;
  try {
    doc = JSON.parse(raw);
  } catch {
    throw new BadRequestException('Invalid Playwright JSON report.');
  }
  const rows: RunResult[] = [];
  const status: Record<string, RunResult['outcome']> = { passed: 'Passed', expected: 'Passed', failed: 'Failed', unexpected: 'Failed', timedOut: 'Failed', interrupted: 'Blocked', skipped: 'Skipped' };
  function walk(suite: any, path: string[], depth: number) {
    if (depth > 20 || !suite || typeof suite !== 'object') return;
    const here = suite.title ? [...path, String(suite.title)] : path;
    for (const spec of Array.isArray(suite.specs) ? suite.specs : []) {
      for (const test of Array.isArray(spec.tests) ? spec.tests : []) {
        const results = Array.isArray(test.results) ? test.results : [];
        const last = results[results.length - 1] || {};
        const name = [...here, String(spec.title || ''), test.projectName ? '[' + test.projectName + ']' : ''].filter(Boolean).join(' › ');
        const message = String(last.error?.message || last.status || test.status || 'completed').slice(0, 4000);
        rows.push(
          result.parse({
            name: name.slice(0, 160) || 'unnamed',
            outcome: status[String(last.status || test.status)] || 'Blocked',
            observation: message || 'completed',
            duration: Math.max(0, Number(last.duration || 0) / 1000),
            attempts: Math.max(1, results.length),
          }),
        );
        if (rows.length > config().REPORT_MAX_RESULTS) throw new BadRequestException('Report contains too many results.');
      }
    }
    for (const child of Array.isArray(suite.suites) ? suite.suites : []) walk(child, here, depth + 1);
  }
  for (const suite of Array.isArray((doc as any)?.suites) ? (doc as any).suites : []) walk(suite, [], 1);
  if (!rows.length) throw new BadRequestException('Playwright report contains no tests.');
  return capped(rows);
}

/**
 * Documented QualityGate JSON format (docs/api/automation-report.md):
 * { "results": [ { "name": "...", "outcome": "Passed|Failed|Blocked|Skipped", "observation": "...", "duration": 1.2, "attempts": 1 } ] }
 */
export function parseQualityGate(raw: string) {
  bounded(raw);
  let doc: unknown;
  try {
    doc = JSON.parse(raw);
  } catch {
    throw new BadRequestException('Invalid QualityGate JSON report.');
  }
  const parsed = z.strictObject({ results: z.array(result).min(1) }).safeParse(doc);
  if (!parsed.success) throw new BadRequestException('QualityGate JSON report does not match the documented format.');
  return capped(parsed.data.results);
}

export function parseAny(format: 'junit' | 'playwright' | 'qualitygate', content: string) {
  return format === 'junit' ? parseReport(content) : format === 'playwright' ? parsePlaywright(content) : parseQualityGate(content);
}
