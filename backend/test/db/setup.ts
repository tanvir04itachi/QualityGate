import { prepareTestDatabase, testDatabaseUrl } from './database';

/**
 * Each run gets its own empty database, removed by teardown.ts. Rows left by earlier runs made the
 * volume tests slower every time. An explicit TEST_DATABASE_URL is used as given and never removed.
 */
export default async function globalSetup() {
  if (!process.env.TEST_DATABASE_URL) {
    const url = new URL(testDatabaseUrl());
    url.pathname = `/qualitygate_run_${Date.now()}_${process.pid}_test`;
    process.env.TEST_DATABASE_URL = url.toString();
    process.env.QG_OWN_TEST_DATABASE = url.pathname.slice(1);
  }
  await prepareTestDatabase();
}
