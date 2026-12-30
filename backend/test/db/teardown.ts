import { PrismaClient } from '@prisma/client';
import { testDatabaseUrl } from './database';

/** Removes only the database that this run's setup created. */
export default async function globalTeardown() {
  const name = process.env.QG_OWN_TEST_DATABASE;
  if (!name || !/^qualitygate_run_\d+_\d+_test$/.test(name)) return;
  const admin = new URL(testDatabaseUrl());
  admin.pathname = '/postgres';
  const server = new PrismaClient({ datasources: { db: { url: admin.toString() } } });
  try {
    await server.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
  } finally {
    await server.$disconnect();
  }
}
