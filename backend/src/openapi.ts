import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { build, openapi } from './main';

/** §8.1: writes docs/api/openapi.json, or with --check fails when the committed contract is out of date. */
async function run() {
  const file = resolve(__dirname, '..', '..', 'docs', 'api', 'openapi.json');
  const app = await build();
  await app.init();
  const text = JSON.stringify(openapi(app), null, 2) + '\n';
  await app.close();
  if (process.argv.includes('--check')) {
    let current = '';
    try {
      current = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
    } catch {
      // A missing file is reported as out of date below.
    }
    if (current !== text) throw new Error('docs/api/openapi.json is out of date. Run npm --prefix backend run build, then npm --prefix backend run openapi.');
    console.log('OpenAPI contract is current.');
  } else {
    writeFileSync(file, text);
    console.log('Wrote docs/api/openapi.json');
  }
}
run().catch(e => {
  console.error(e.message);
  process.exitCode = 1;
});
