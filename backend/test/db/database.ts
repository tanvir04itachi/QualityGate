import 'dotenv/config';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { PrismaClient } from '@prisma/client';

const loopback = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);

/**
 * Resolve the disposable Lane D database. TEST_DATABASE_URL wins; otherwise the
 * developer DATABASE_URL is reused with its database name replaced by qualitygate_test.
 * Anything other than a loopback database whose name ends in _test is refused so the
 * suite can never write fixtures into a developer, QA or hosted database.
 */
export function testDatabaseUrl(): string {
  const raw = process.env.TEST_DATABASE_URL;
  let url: URL;
  if (raw) url = new URL(raw);
  else {
    if (!process.env.DATABASE_URL) throw new Error('Set TEST_DATABASE_URL or DATABASE_URL before running database tests.');
    url = new URL(process.env.DATABASE_URL);
    url.pathname = '/qualitygate_test';
  }
  const name = url.pathname.slice(1);
  if (!loopback.has(url.hostname)) throw new Error('Database tests only run against a loopback host.');
  if (!/^[a-z][a-z0-9_]*_test$/.test(name)) throw new Error('Database tests require a database name ending in _test.');
  return url.toString();
}

export async function prepareTestDatabase() {
  const target = new URL(testDatabaseUrl());
  const name = target.pathname.slice(1);
  const admin = new URL(target.toString());
  admin.pathname = '/postgres';
  const server = new PrismaClient({ datasources: { db: { url: admin.toString() } } });
  try {
    const found = await server.$queryRaw<{ n: number }[]>`SELECT 1 AS n FROM pg_database WHERE datname = ${name}`;
    // The name is validated by testDatabaseUrl, so quoting it as an identifier is safe.
    if (!found.length) await server.$executeRawUnsafe(`CREATE DATABASE "${name}"`);
  } finally {
    await server.$disconnect();
  }
  const prisma = join(__dirname, '..', '..', 'node_modules', 'prisma', 'build', 'index.js');
  execFileSync(process.execPath, [prisma, 'migrate', 'deploy'], {
    cwd: join(__dirname, '..', '..'),
    env: { ...process.env, DATABASE_URL: target.toString() },
    stdio: 'pipe',
  });
}

export function testClient() {
  return new PrismaClient({ datasources: { db: { url: testDatabaseUrl() } } });
}
