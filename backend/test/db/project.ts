import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { Db } from '../../src/common/db';
import { ActorRequest } from '../../src/common/guard';

/** A fictional, non-demo project with one member per requested role. Items are authored by the first role listed. */
export async function createProject(db: Db, roles: string[]) {
  const tag = randomUUID();
  const org = await db.organization.create({ data: { name: 'Service fixture', slug: 'svc-' + tag } });
  const p = await db.project.create({ data: { orgId: org.id, key: 'SVC', name: 'Service fixture', state: 'Active' } });
  const people: Record<string, string> = {};
  for (const role of roles) {
    const user = await db.user.create({ data: { email: `${role.toLowerCase()}-${tag}@qualitygate.test`, name: role + ' fixture' } });
    await db.membership.create({ data: { orgId: org.id, userId: user.id } });
    await db.grant.create({ data: { projectId: p.id, userId: user.id, role } });
    people[role] = user.id;
  }
  let n = 0;
  const item = (kind: string, prefix: string, state: string, data: Prisma.InputJsonObject = {}, revision = 1, title = kind) =>
    db.item.create({ data: { projectId: p.id, authorId: Object.values(people)[0], kind, key: `${prefix}-${++n}`, title, state, revision, data } });
  return { id: p.id, orgId: org.id, people, item };
}
export type Fixture = Awaited<ReturnType<typeof createProject>>;

export const as = (id: string) => ({ actor: { id, name: 'x', email: 'x', platformAdmin: false } }) as unknown as ActorRequest;
