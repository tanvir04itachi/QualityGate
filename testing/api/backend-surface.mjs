// Lane D developer check: exercises the reporting, export, import, regression and
// simulation endpoints against a running local API using a disposable demo workspace.
// Usage: node testing/api/backend-surface.mjs   (API on 127.0.0.1:4000, origin localhost:3000)
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
const origin = process.env.APP_ORIGIN || 'http://localhost:3000';
const base = process.env.API_ORIGIN || 'http://127.0.0.1:4000';
if (new URL(base).hostname !== '127.0.0.1' || new URL(origin).hostname !== 'localhost') throw Error('Use an isolated local app.');
const jar = new Map();
let count = 0;
async function raw(path, body) {
  const res = await fetch(base + '/api/v1/' + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'content-type': 'application/json', origin, cookie: [...jar].map(([k, v]) => k + '=' + v).join('; '), 'x-csrf-token': jar.get('qg_csrf') || '', 'idempotency-key': randomUUID() },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  for (const c of res.headers.getSetCookie()) {
    const [k, v] = c.split(';')[0].split('=');
    jar.set(k, v);
  }
  count++;
  return res;
}
async function req(path, body, status) {
  const res = await raw(path, body);
  const data = await res.json();
  if (status) assert.equal(res.status, status, path + ' · ' + data.message);
  else assert.ok(res.ok, path + ' · ' + res.status + ' ' + data.message);
  return data;
}
const role = r => req('demo/role', { role: r });

await req('demo/sessions', { role: 'QL' });
const me = await req('me');
const project = me.organizations[0].projects[0].id;
const p = 'projects/' + project + '/';
const releases = (await req(p + 'records/releases?limit=100')).items;
const release = releases.find(r => r.state === 'Testing') || releases[0];

// Overview, dashboard, RTM, progress, trends, aging, flaky, compare (FR-03-05, FR-16, FR-09, FR-07-09).
const overview = await req(p + 'overview');
assert.ok(overview.project.id === project && overview.counts.requirements);
const dash = await req(p + 'dashboard?release=' + release.id);
assert.ok('completion' in dash.execution && typeof dash.execution.completion.denominator === 'number');
const rtm = await req(p + 'rtm');
assert.ok(rtm.rows.length && rtm.coverage.design.denominator === rtm.rows.filter(r => r.state === 'Approved').length);
for (const row of rtm.rows) assert.ok(['Uncovered', 'Stale', 'Untested', 'Failed', 'Blocked', 'Passed', 'Incomplete'].includes(row.status));
const cycles = (await req(p + 'records/cycles?limit=100')).items;
if (cycles[0]) {
  const progress = await req(p + 'cycles/' + cycles[0].id + '/progress');
  assert.equal(progress.total, Object.values(progress.counts).reduce((a, b) => a + b, 0));
}
const plans = (await req(p + 'records/plans?limit=100')).items;
if (plans[0]) await req(p + 'plans/' + plans[0].id + '/progress');
const trends = await req(p + 'trends');
assert.ok(trends.definitions.reopenRate);
const aging = await req(p + 'defects/aging');
assert.equal(Object.values(aging.buckets).reduce((a, b) => a + b, 0), aging.rows.length);
await req(p + 'automation/flaky');
await req(p + 'workload');
if (releases.length > 1) {
  const cmp = await req(p + 'releases/compare?a=' + releases[0].id + '&b=' + releases[1].id);
  assert.ok(Array.isArray(cmp.gates));
}
const approvals = await req(p + 'releases/' + release.id + '/approvals');
assert.ok(Array.isArray(approvals.decisions));
await req(p + 'releases/' + release.id + '/evaluations');
await req(p + 'notifications/count');

// List filters, sorting and version compare (FR-16-04, FR-04-06).
const sorted = await req(p + 'records/requirements?sort=key&order=asc&limit=100');
const keys = sorted.items.map(i => i.key);
assert.deepEqual(keys, [...keys].sort());
const p1 = await req(p + 'records/requirements?priority=P1&limit=100');
assert.ok(p1.items.every(i => i.data.priority === 'P1'));
const revised = sorted.items.find(i => i.revision > 1);
if (revised) {
  const diff = await req(p + 'records/requirements/' + revised.id + '/compare?from=1&to=' + revised.revision);
  assert.ok(Array.isArray(diff.changes));
}

// Simulation stores nothing (FR-12-10).
const before = await req(p + 'audit');
const sim = await req(p + 'simulate', {
  slots: { total: 10, passed: 9, failed: 1, blocked: 0, approvedSkips: 0 },
  requirements: { total: 4, designed: 4, verified: 3 },
  defects: { critical: 0, high: 1 },
});
assert.equal(sim.simulated, true);
assert.equal(sim.gates.find(g => g.key === 'QG-02').result, 'FAIL'); // 90 % < 95 %
const after = await req(p + 'audit');
assert.equal(after[0]?.id, before[0]?.id, 'Simulation must not write audit or evidence.');

// Exports: formula neutralized, checksum header, verified, and audited (FR-09-06, FR-16-05, FR-18-06).
const csv = await raw(p + 'exports/defects?format=csv');
assert.equal(csv.status, 200);
const bytes = Buffer.from(await csv.arrayBuffer());
assert.ok(bytes.toString('utf8').startsWith('\uFEFF"Key"'));
const sum = csv.headers.get('x-content-sha256');
assert.equal(sum, createHash('sha256').update(bytes).digest('hex'));
assert.equal((await req(p + 'exports/verify', { sha256: sum })).verified, true);
assert.equal((await req(p + 'exports/verify', { sha256: '0'.repeat(64) })).verified, false);
const xlsx = await raw(p + 'exports/traceability?format=xlsx');
assert.equal(xlsx.status, 200);
assert.equal(Buffer.from(await xlsx.arrayBuffer()).subarray(0, 2).toString(), 'PK');
const pdf = await raw(p + 'releases/' + release.id + '/evidence?format=pdf');
assert.equal(pdf.status, 200);
assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString(), '%PDF-');
const summary = await raw(p + 'reports/summary.csv?release=' + release.id);
assert.equal(summary.status, 200);
await role('QL');
const audit = await req(p + 'audit?action=export');
assert.ok(audit.length >= 3 && audit.every(e => e.action === 'export'));

// Case import preview and commit, with duplicate handling (FR-06-09).
await role('QA');
const existing = (await req(p + 'records/cases?limit=1')).items[0];
const rows = [
  ['Title', 'Priority', 'Steps', 'Expected', 'Mandatory'],
  ['Imported login check ' + randomUUID().slice(0, 8), 'P1', 'Open the login page', 'Form is shown', 'no'],
  [existing.title, 'P2', 'Repeat', 'Same', 'no'],
  ['=HYPERLINK("http://x")', 'P9', 'x', 'y', 'maybe'],
];
const content = rows.map(r => r.map(c => '"' + c.replace(/"/g, '""') + '"').join(',')).join('\r\n');
const preview = await req(p + 'imports/cases/preview', { format: 'csv', content });
assert.deepEqual([preview.valid, preview.duplicates, preview.invalid], [1, 1, 1]);
await req(p + 'imports/cases/commit', { format: 'csv', content }, 400);
const clean = rows.slice(0, 3).map(r => r.map(c => '"' + c.replace(/"/g, '""') + '"').join(',')).join('\r\n');
const committed = await req(p + 'imports/cases/commit', { format: 'csv', content: clean, duplicates: 'skip' });
assert.equal(committed.created.length, 1);

// Regression suggestions are deterministic (FR-14-01/05/06).
assert.ok(Array.isArray(await req(p + 'impact')));
const s1 = await req(p + 'regression/suggestions');
const s2 = await req(p + 'regression/suggestions');
assert.deepEqual(s1.suggestions.map(s => s.caseId), s2.suggestions.map(s => s.caseId));
for (const s of s1.suggestions) assert.ok(s.reasons.length && s.reasons.every(r => r.text));
if (existing) await req(p + 'regression/cases/' + existing.id + '/history' + '?release=' + release.id);

// Demo workspaces cannot mint integration tokens.
await role('QL');
await req(p + 'integrations/tokens', { name: 'ci', scopes: ['runs'] }, 403);

console.log(`PASS · Developer API surface check · ${count} HTTP responses checked. Insights, exports, import, regression and simulation.`);
