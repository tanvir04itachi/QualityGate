#!/usr/bin/env node
/**
 * FR-16-08 static fallback: fetch a published aggregate snapshot from a running local
 * API and write it as a self-contained HTML page (for cold-start or offline hosting).
 *
 *   node scripts/public-snapshot.mjs <publicKey> [apiOrigin] [outDir]
 *
 * Only the aggregate public endpoint is read; no credentials are used or stored.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const [key, origin = 'http://127.0.0.1:4000', out = '.local/public'] = process.argv.slice(2);
if (!/^[0-9a-f]{40}$/.test(key || '')) {
  console.error('Usage: node scripts/public-snapshot.mjs <publicKey> [apiOrigin] [outDir]');
  process.exit(2);
}
const response = await fetch(`${origin.replace(/\/$/, '')}/api/v1/public/projects/${key}/summary`);
if (!response.ok) {
  console.error(`Snapshot unavailable (HTTP ${response.status}).`);
  process.exit(1);
}
const s = await response.json();
const esc = v => String(v ?? '—').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const pct = v => (v === null || v === undefined ? 'N/A' : `${Number(v).toFixed(1)}%`);
const m = s.metrics || {};
const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(s.project?.name)} · ${esc(s.release?.key)} release summary</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:40rem;margin:2rem auto;padding:0 1rem;color:#1b1f24}dl{display:grid;grid-template-columns:auto 1fr;gap:.25rem 1rem}dt{font-weight:600}.note{color:#57606a;font-size:.9rem}</style>
</head><body>
<h1>${esc(s.project?.name)} — ${esc(s.release?.title)}</h1>
<p class="note">Static snapshot generated ${esc(s.generatedAt)} for release ${esc(s.release?.key)}${s.release?.version ? ' (version ' + esc(s.release.version) + ')' : ''}. This page is a copy of the published aggregate and is not updated automatically.</p>
<dl>
<dt>Release state</dt><dd>${esc(s.release?.state)}</dd>
<dt>Readiness at deployment</dt><dd>${esc(s.readiness)}</dd>
<dt>Execution slots</dt><dd>${esc(m.slots)}</dd>
<dt>Passed</dt><dd>${esc(m.passed)}</dd>
<dt>Completion</dt><dd>${pct(m.completion)}</dd>
<dt>Pass rate</dt><dd>${pct(m.passRate)}</dd>
<dt>Requirement verification</dt><dd>${pct(m.verification)}</dd>
</dl>
<p class="note">${esc(s.notice)}</p>
</body></html>
`;
const dir = resolve(out);
await mkdir(dir, { recursive: true });
const file = join(dir, `${key.slice(0, 12)}.html`);
await writeFile(file, html, 'utf8');
console.log(`Wrote ${file}`);
