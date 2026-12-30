import { Item, PrismaClient } from '@prisma/client';
import { Tx } from '../common/db';
import { config } from '../config/env';

/** Categories users may never mute (FR-17-05: preferences apply to non-critical categories only). */
export const criticalCategories = ['approval', 'invalidation', 'gate'];
export const categories = ['assignment', 'review', 'retest', 'requirement-change', 'mention', 'general', ...criticalCategories];

type Plan = { roles: string[]; category: string };

function plan(item: Item, action: string): Plan {
  const d = item.data as Record<string, any>;
  if (action === 'submit') return { roles: ['QL', ...(item.kind === 'requirements' ? ['PM'] : [])], category: 'review' };
  if (action === 'request-retest') return { roles: ['QA', 'QL'], category: 'retest' };
  if (action === 'approve' && item.kind === 'requirements') return { roles: ['QA', 'QL'], category: 'requirement-change' };
  if (action === 'requirement-change') return { roles: ['QA', 'QL'], category: 'requirement-change' };
  if (action === 'review') return { roles: ['QL'], category: 'approval' };
  if (action === 'signoff') return { roles: ['RM'], category: 'approval' };
  if (action === 'authorize') return { roles: ['RM', 'QL'], category: 'approval' };
  if (action === 'evaluate' && (d.evaluation?.gates || []).some((g: any) => !g.advisory && g.result !== 'PASS')) return { roles: ['QL', 'RM'], category: 'gate' };
  return { roles: [], category: ['assign', 'reassign', 'Created'].includes(action) && d.assigneeId ? 'assignment' : 'general' };
}

async function activeMembers(tx: Tx, projectId: string, where: Record<string, unknown>) {
  return tx.grant.findMany({
    where: { projectId, ...where, user: { active: true, memberships: { some: { active: true, org: { projects: { some: { id: projectId } } } } } } },
    select: { userId: true, user: { select: { preferences: true } } },
  });
}

async function deliver(tx: Tx, projectId: string, actor: string, recipients: { userId: string; preferences: unknown }[], text: string, category: string, eventKey: string, targetId?: string) {
  // DEMO-06: a fictional workspace never sends real mail.
  const email = config().EMAIL_ENABLED && !(await tx.project.count({ where: { id: projectId, org: { demoExpiresAt: { not: null } } } }));
  const rows = recipients
    .filter(r => r.userId !== actor)
    .filter(r => {
      const muted = ((r.preferences as any)?.muted as string[]) || [];
      return criticalCategories.includes(category) || !muted.includes(category);
    })
    .map(r => ({
      projectId,
      userId: r.userId,
      text,
      category,
      targetId,
      eventKey,
      emailStatus: email && (r.preferences as any)?.email !== false ? 'pending' : null,
    }));
  // FR-17-01: the same event is delivered at most once per recipient.
  if (rows.length) await tx.notice.createMany({ data: rows, skipDuplicates: true });
}

export async function notify(tx: Tx, projectId: string, actor: string, item: Item, action: string) {
  const { roles, category } = plan(item, action);
  const d = item.data as Record<string, any>;
  const byUser = new Map<string, { userId: string; preferences: unknown }>();
  if (d.assigneeId && d.assigneeId !== actor) {
    for (const g of await activeMembers(tx, projectId, { userId: d.assigneeId })) byUser.set(g.userId, { userId: g.userId, preferences: g.user.preferences });
  }
  if (roles.length) for (const g of await activeMembers(tx, projectId, { role: { in: roles } })) byUser.set(g.userId, { userId: g.userId, preferences: g.user.preferences });
  await deliver(tx, projectId, actor, [...byUser.values()], `${item.key} · ${action} · ${item.state}`, category, `${item.id}:${item.revision}:${action}`, item.id);
}

/** Invalidation of pending sign-off/authorization (FR-17-01). */
export async function notifyInvalidation(tx: Tx, projectId: string, actor: string, release: Item, reason: string) {
  const recipients = await activeMembers(tx, projectId, { role: { in: ['QL', 'RM'] } });
  await deliver(
    tx,
    projectId,
    actor,
    recipients.map(g => ({ userId: g.userId, preferences: g.user.preferences })),
    `${release.key} · readiness invalidated · ${reason}`.slice(0, 500),
    'invalidation',
    `${release.id}:${release.revision}:invalidated`,
    release.id,
  );
}

/** FR-17-05: mention only active members of the same project. Returns the ids actually notified. */
export async function notifyMentions(tx: Tx, projectId: string, actor: string, item: Item, userIds: string[]) {
  if (!userIds.length) return [];
  const members = await activeMembers(tx, projectId, { userId: { in: userIds } });
  const unique = [...new Map(members.map(g => [g.userId, { userId: g.userId, preferences: g.user.preferences }])).values()];
  await deliver(tx, projectId, actor, unique, `${item.key} · you were mentioned`, 'mention', `${item.id}:${item.revision}:mention`, item.id);
  return unique.map(u => u.userId).filter(id => id !== actor);
}

/**
 * FR-17-06: optional email through a local or free SMTP relay (e.g. Mailpit). Runs after
 * the business transaction commits, sends a bounded batch once, and records sent/failed
 * per notice. Email failure never blocks or rolls back the workflow.
 */
let sending = false;
export async function sendPendingEmail(db: PrismaClient) {
  const cfg = config();
  if (!cfg.EMAIL_ENABLED || sending) return;
  sending = true;
  try {
    const nodemailer = await import('nodemailer');
    const transport = nodemailer.createTransport({ host: cfg.SMTP_HOST, port: cfg.SMTP_PORT, secure: false, ignoreTLS: cfg.SMTP_HOST === '127.0.0.1' || cfg.SMTP_HOST === 'localhost' });
    const batch = await db.notice.findMany({ where: { emailStatus: 'pending' }, take: 20, orderBy: { createdAt: 'asc' }, include: { user: { select: { email: true } } } });
    for (const n of batch) {
      let status = 'sent';
      try {
        await transport.sendMail({ from: cfg.EMAIL_FROM, to: n.user.email, subject: 'QualityGate notification', text: n.text + '\n\nOpen QualityGate to review this item.' });
      } catch {
        status = 'failed';
      }
      await db.notice.update({ where: { id: n.id }, data: { emailStatus: status } });
    }
  } finally {
    sending = false;
  }
}
