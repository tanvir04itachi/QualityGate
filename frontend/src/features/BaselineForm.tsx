'use client';
import { useState } from 'react';
import { toast } from 'sonner';
import { Checklist } from '../components/Checklist';
import { ErrorState, Loading } from '../components/States';
import { Badge } from '../components/Status';
import { api } from '../services/api';
import { refreshAll, useAll } from '../services/query';
import { RecordItem } from './config';

const runsIn = (build: RecordItem | undefined, env: string) =>
  !!build && (Array.isArray(build.data.deployments) ? build.data.deployments.some((x: any) => x.environmentId === env && x.status === 'Available') : build.data.environmentId === env);

/** REL-02: offers only records the baseline can use, and starts from the previous scope. */
export function BaselineForm({ project, release, onDone, onCancel }: { project: string; release: RecordItem; onDone: () => void; onCancel: () => void }) {
  const d = release.data;
  const builds = useAll(project, 'builds', 'state=Available');
  const envs = useAll(project, 'environments', 'state=Active');
  const policies = useAll(project, 'policies', 'state=Published');
  const reqs = useAll(project, 'requirements', 'state=Approved');
  const [buildId, setBuild] = useState<string>(d.buildId || '');
  const [environmentId, setEnv] = useState<string>(d.environmentId || '');
  const [policyId, setPolicy] = useState<string>(d.policyId || '');
  const [requirements, setReqs] = useState<string[]>((d.requirements || []).map((r: any) => r.id));
  const [picked, setPicked] = useState<string[]>(d.slots || []);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const slots = useAll(project, 'slots', buildId && environmentId ? `buildId=${buildId}&environmentId=${environmentId}` : null);

  const failed = [builds, envs, policies, reqs].find(x => x.error);
  if (failed) return <ErrorState error={failed.error!} retry={() => failed.refetch()} />;
  if (!builds.data || !envs.data || !policies.data || !reqs.data) return <Loading label="Loading scope…" />;

  const build = builds.data.find(b => b.id === buildId);
  const places = envs.data.filter(e => runsIn(build, e.id));
  const offered = slots.data || [];
  // Only what is on screen is sent: a record that stopped being eligible drops out.
  const scope = requirements.filter(id => reqs.data.some(r => r.id === id));
  const chosen = picked.filter(id => offered.some(s => s.id === id));
  const dropped = requirements.length - scope.length;
  const identity = (s: RecordItem) => [s.data.caseId, s.data.caseRevision, s.data.dataset, s.data.category].join('|');
  const selected = offered.filter(s => chosen.includes(s.id));
  const repeated = selected.filter((s, i) => selected.findIndex(x => identity(x) === identity(s)) !== i);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!scope.length || !chosen.length) return setError('Select at least one requirement and one test slot.');
    if (repeated.length) return setError(`These slots repeat a case already selected: ${repeated.map(s => s.key).join(', ')}.`);
    setBusy(true);
    setError('');
    try {
      await api(`projects/${project}/records/releases/${release.id}/commands`, { action: 'baseline', revision: release.revision, buildId, environmentId, policyId, requirements: scope, slots: chosen });
      toast.success('Baseline frozen');
      void refreshAll();
      onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const pick = (label: string, value: string, set: (v: string) => void, options: RecordItem[], none: string) => (
    <label>
      {label}
      <select required value={options.some(o => o.id === value) ? value : ''} onChange={e => set(e.target.value)}>
        <option value="">{options.length ? 'Choose' : none}</option>
        {options.map(o => <option key={o.id} value={o.id}>{o.key} · {o.title}</option>)}
      </select>
    </label>
  );
  return (
    <form onSubmit={submit} onChange={() => setError('')} onClick={e => (e.target as HTMLElement).closest('fieldset') && setError('')} aria-label="Freeze baseline">
      <p>{d.baseline ? `This creates baseline ${d.baseline + 1}. The current evaluation, QA sign-off and authorization stop being valid, and earlier decisions stay in history.` : 'The baseline fixes the candidate, scope and policy that the gates will assess.'}</p>
      {pick('Candidate build', buildId, setBuild, builds.data, 'No build is deployed yet')}
      {pick('Environment', environmentId, setEnv, places, build ? 'This build is not deployed to an active environment' : 'Choose a build first')}
      {pick('Gate policy', policyId, setPolicy, policies.data, 'No policy is published yet')}
      <Checklist legend="Approved requirements" items={reqs.data.map(r => ({ id: r.id, label: `${r.key} · ${r.title}`, detail: `v${r.revision}` }))} value={scope} onChange={setReqs} empty="No requirement is approved yet." />
      {dropped > 0 && <p>{dropped} previously scoped requirements are no longer approved and will be left out.</p>}
      {slots.error ? <ErrorState error={slots.error} retry={() => slots.refetch()} /> : slots.isLoading ? <Loading label="Loading test slots…" /> : (
        <Checklist
          legend="Test slots"
          items={offered.map(s => ({
            id: s.id,
            label: `${s.key} · ${s.title}`,
            detail: <>{s.data.category}{s.data.dataset !== 'default' && ` · ${s.data.dataset}`} · {s.data.mandatory ? 'Mandatory' : 'Optional'} <Badge text={s.state} /></>,
          }))}
          value={chosen}
          onChange={setPicked}
          empty={buildId && environmentId ? 'No test slots exist for this build and environment.' : 'Choose a build and an environment to see its test slots.'}
        />
      )}
      {error && <p role="alert">{error}</p>}
      <div className="actionRow">
        <button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Freeze baseline'}</button>
        <button type="button" disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
