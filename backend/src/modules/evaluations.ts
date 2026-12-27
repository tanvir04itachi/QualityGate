import { Item, Prisma } from '@prisma/client';
import { Tx } from '../common/db';
import { evaluate, fields } from './readiness';

export type EvaluationResult = Awaited<ReturnType<typeof evaluate>>;

/**
 * FR-12-04 / FR-12-06: every evaluation (manual or as part of an approval command) is
 * stored as an immutable snapshot bound to baseline, readiness revision, policy version
 * and evidence fingerprint. Re-evaluating unchanged evidence produces an identical result
 * and a new record; historical snapshots are read back without recomputation.
 */
export async function recordEvaluation(tx: Tx, release: Item, actorId: string | null, trigger: string) {
  const d = fields(release);
  const result = await evaluate(tx, release);
  const row = await tx.evaluation.create({
    data: {
      projectId: release.projectId,
      releaseId: release.id,
      baseline: d.baseline,
      readiness: d.readiness || 0,
      policyId: d.policyId,
      policyRevision: d.policyRevision,
      fingerprint: result.fingerprint,
      outcome: result.readiness,
      result: JSON.parse(JSON.stringify(result)) as Prisma.InputJsonValue,
      trigger,
      actorId,
    },
  });
  return { id: row.id, createdAt: row.createdAt, ...result };
}
