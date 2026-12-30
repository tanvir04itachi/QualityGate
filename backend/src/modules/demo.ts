import { Db } from '../common/db';
import { clock } from '../common/clock';

/**
 * DEMO-05: opportunistic, bounded removal of expired demo workspaces. Correctness never
 * depends on it running: every request already checks demo expiry. The append-only triggers
 * permit deletes only for organizations whose demo period has ended.
 */
export async function cleanupExpiredDemos(db: Db, limit = 3, graceMinutes = 60) {
  const expired = await db.organization.findMany({
    where: { demoExpiresAt: { lt: new Date(clock.now() - graceMinutes * 60000) } },
    select: { id: true },
    orderBy: { demoExpiresAt: 'asc' },
    take: limit,
  });
  let removed = 0;
  for (const { id } of expired) {
    const done = await db.$transaction(
      async tx => {
        const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Organization" WHERE id=${id}::uuid AND "demoExpiresAt" IS NOT NULL FOR UPDATE SKIP LOCKED`;
        if (!locked.length) return false;
        const projects = (await tx.project.findMany({ where: { orgId: id }, select: { id: true } })).map(p => p.id);
        const members = (await tx.membership.findMany({ where: { orgId: id }, select: { userId: true } })).map(m => m.userId);
        const scope = { projectId: { in: projects } };
        await tx.attachment.deleteMany({ where: scope });
        await tx.evaluation.deleteMany({ where: scope });
        await tx.integrationToken.deleteMany({ where: scope });
        await tx.publicSnapshot.deleteMany({ where: scope });
        await tx.replay.deleteMany({ where: scope });
        await tx.notice.deleteMany({ where: scope });
        await tx.event.deleteMany({ where: scope });
        await tx.link.deleteMany({ where: scope });
        await tx.version.deleteMany({ where: { item: scope } });
        await tx.item.deleteMany({ where: scope });
        // Only passwordless identities that exist solely for this demo are removed.
        const demoUsers = { id: { in: members }, passwordHash: null, memberships: { every: { orgId: id } } };
        await tx.securityEvent.deleteMany({ where: { user: demoUsers } });
        await tx.grant.deleteMany({ where: scope });
        const users = (await tx.user.findMany({ where: demoUsers, select: { id: true } })).map(u => u.id);
        await tx.project.deleteMany({ where: { orgId: id } });
        await tx.user.deleteMany({ where: { id: { in: users } } });
        await tx.organization.delete({ where: { id } });
        return true;
      },
      { timeout: 20000 },
    );
    if (done) removed++;
  }
  return removed;
}
