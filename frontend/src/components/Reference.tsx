'use client';
import { useApi } from '../services/query';

/** Which records an id field points to. */
export const resources: Record<string, string> = {
  duplicateId: 'defects', canonicalId: 'defects', defectId: 'defects', fixedDefects: 'defects',
  buildId: 'builds', fixedBuildId: 'builds', environmentId: 'environments', planId: 'plans', caseId: 'cases',
  cycleId: 'cycles', slotId: 'slots', slots: 'slots', retiredSlots: 'slots', policyId: 'policies',
  requirementId: 'requirements', requirementIds: 'requirements', requirements: 'requirements', dependsOn: 'requirements',
  moduleId: 'modules', modules: 'modules', suiteId: 'suites', releaseId: 'releases',
};
export const people = ['assigneeId', 'authorId', 'editorId', 'ownerId', 'actor', 'actorId', 'delegatedFrom', 'testers', 'delegateId'];

/** Human key and title of a linked record. Names rarely change, so they stay cached for a minute. */
export function Reference({ project, kind, id }: { project: string; kind: string; id: string }) {
  const { data, isError } = useApi(`projects/${project}/records/${kind}/${id}`, 60000);
  if (isError) return <>Unavailable record</>;
  return <>{data ? `${data.key} · ${data.title}` : '…'}</>;
}

export function Person({ project, id }: { project: string; id: string }) {
  const { data, isError } = useApi<{ userId: string; user: { name: string } }[]>(`projects/${project}/directory`, 60000);
  if (!data) return <>{isError ? 'Unknown member' : '…'}</>;
  return <>{data.find(m => m.userId === id)?.user.name ?? 'Former member'}</>;
}
