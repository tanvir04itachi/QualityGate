import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { Db } from './db';

const folder = resolve(__dirname, '..', '..', 'prisma', 'migrations');

/**
 * NFR-21: names of migrations that failed, or that this build expects and the database does not have.
 * A deployment with any of them is not ready to receive traffic or an authorization.
 */
export async function unfinishedMigrations(db: Pick<Db, '$queryRaw'>, expected = known()): Promise<string[]> {
  const rows = await db.$queryRaw<{ name: string; done: boolean }[]>`
    SELECT migration_name AS name, finished_at IS NOT NULL AS done FROM "_prisma_migrations" WHERE rolled_back_at IS NULL`;
  const done = new Set(rows.filter(r => r.done).map(r => r.name));
  const failed = rows.filter(r => !r.done).map(r => r.name);
  return [...new Set([...failed, ...expected])].filter(name => !done.has(name)).sort();
}

function known() {
  return existsSync(folder) ? readdirSync(folder, { withFileTypes: true }).filter(x => x.isDirectory()).map(x => x.name) : [];
}
