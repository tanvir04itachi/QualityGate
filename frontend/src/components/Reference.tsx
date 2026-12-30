'use client';
import { createContext, useContext } from 'react';
import { useApi } from '../services/query';

/** Set where a named record should open on click. */
export const OpenRecord = createContext<((kind: string, id: string) => void) | null>(null);

/** Kind of the record on screen: a module depends on modules, a requirement on requirements. */
export const OwnerKind = createContext('');

/** The signed-in person, for forms that must not offer them. */
export const Me = createContext('');

/** Which records an id field points to. */
export const resources: Record<string, string> = {
  parentId: 'suites', sharedSteps: 'steps', clonedFrom: 'cases', retestSlotId: 'slots', duplicateId: 'defects', canonicalId: 'defects', defectId: 'defects', fixedDefects: 'defects',
  buildId: 'builds', fixedBuildId: 'builds', environmentId: 'environments', planId: 'plans', caseId: 'cases',
  cycleId: 'cycles', slotId: 'slots', slots: 'slots', retiredSlots: 'slots', policyId: 'policies',
  requirementId: 'requirements', requirementIds: 'requirements', requirements: 'requirements', dependsOn: 'requirements',
  moduleId: 'modules', modules: 'modules', suiteId: 'suites', releaseId: 'releases',
};
export const people = ['assigneeId', 'authorId', 'editorId', 'ownerId', 'actor', 'actorId', 'delegatedFrom', 'testers', 'delegateId', 'fixerId', 'mentions'];

/** Human key and title of a linked record. Names rarely change, so they stay cached for a minute. */
export function Reference({ project, kind, id }: { project: string; kind: string; id: string }) {
  // One list read names most rows of a table; only a record outside it costs its own request.
  const list = useApi<{ items: { id: string; key: string; title: string }[] }>(`projects/${project}/records/${kind}?limit=100`, 60000);
  const found = list.data?.items.find(r => r.id === id);
  const single = useApi(!found && (list.data || list.isError) ? `projects/${project}/records/${kind}/${id}` : null, 60000);
  const data = found ?? single.data;
  if (single.isError) return <>Unavailable record</>;
  return <>{data ? `${data.key} · ${data.title}` : '…'}</>;
}

/** A linked record that opens when the surrounding screen allows it. */
export function RecordLink({ project, kind, id }: { project: string; kind: string; id: string }) {
  const open = useContext(OpenRecord);
  const name = <Reference project={project} kind={kind} id={id} />;
  return open ? <button type="button" className="link inline" onClick={() => open(kind, id)}>{name}</button> : name;
}

/** Current members come from the directory. Someone who has left is looked up in the project's own history. */
export function usePersonName(project: string, id: string) {
  const directory = useApi<{ userId: string; user: { name: string } }[]>(`projects/${project}/directory`, 60000);
  const member = directory.data?.find(m => m.userId === id);
  const former = useApi<{ name: string }>(!member && (directory.data || directory.isError) ? `projects/${project}/people/${id}` : null, 60000);
  return member?.user.name ?? former.data?.name ?? (former.isError ? 'Unknown member' : '…');
}
export function Person({ project, id }: { project: string; id: string }) {
  return <>{usePersonName(project, id)}</>;
}
