import { randomUUID } from 'node:crypto';
import { clock } from '../common/clock';

export type Fields = Record<string, any>;
export type DecisionType = 'signoff' | 'authorization' | 'deployment' | 'rejection';
export type Decision = {
  id: string;
  type: DecisionType;
  status: 'Active' | 'Invalidated' | 'Consumed' | 'Recorded';
  actor: string;
  delegatedFrom?: string | null;
  time: string;
  evaluationId: string | null;
  fingerprint: string | null;
  readiness: number;
  baseline: number;
  policyRevision: number;
  remarks?: string | null;
  invalidatedAt?: string;
  invalidatedReason?: string;
};

/**
 * FR-13-04 / BR-20. Every sign-off, authorization, rejection and deployment decision is
 * appended to the release decision history. Material evidence changes mark the active
 * decisions Invalidated with a reason; nothing is removed.
 */
export function appendDecision(d: Fields, decision: Omit<Decision, 'id' | 'time' | 'status'> & { status?: Decision['status'] }): Decision {
  const entry: Decision = { id: randomUUID(), time: clock.date().toISOString(), status: 'Active', ...decision };
  d.decisions = [...((d.decisions as Decision[]) || []), entry];
  return entry;
}

/** True while the release holds a current evaluation or approval that an evidence change would withdraw. */
export const hasCurrentDecision = (d: Fields) => !!(d.evaluation || d.signoff || d.authorization);

/** Clear current evaluation and approvals, keeping an Invalidated record of each active decision. */
export function invalidateDecisions(d: Fields, reason: string): Fields {
  const now = clock.date().toISOString();
  const decisions = ((d.decisions as Decision[]) || []).map(x =>
    x.status === 'Active' ? { ...x, status: 'Invalidated' as const, invalidatedAt: now, invalidatedReason: reason } : x,
  );
  return { ...d, decisions, evaluation: null, signoff: null, authorization: null };
}

/** Mark active approvals as consumed once the deployment they authorized is recorded. */
export function consumeDecisions(d: Fields) {
  d.decisions = ((d.decisions as Decision[]) || []).map(x => (x.status === 'Active' ? { ...x, status: 'Consumed' as const } : x));
}
