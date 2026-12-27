import { Prisma } from '@prisma/client';
import { Tx } from './db';

/** FR-18-01: organization-level audit entry, written inside the caller's transaction. */
export function orgEvent(tx: Tx, orgId: string, actorId: string, action: string, target: string, extra: { reason?: string; detail?: Prisma.InputJsonObject } = {}) {
  return tx.orgEvent.create({ data: { orgId, actorId, action, target: target.slice(0, 160), ...extra } });
}
