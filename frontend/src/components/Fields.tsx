'use client';
import { ReactNode, useContext, useId, useState } from 'react';
import { human, RecordItem } from '../features/config';
import { useAll, useApi } from '../services/query';
import { Checklist } from './Checklist';
import { Me } from './Reference';
import { RuleBuilder } from './RuleBuilder';

type Select = { kind: string; states?: string[]; category?: string };
type Spec =
  | { as: 'text'; hint?: string; pattern?: string; type?: string; max?: number }
  | { as: 'area'; hint?: string; rows?: number }
  | { as: 'choice'; options: string[]; first?: string; hint?: string }
  | ({ as: 'record'; hint?: string } & Select)
  | ({ as: 'records'; hint?: string } & Select)
  | { as: 'person'; roles: string[]; hint?: string }
  | { as: 'people'; roles: string[]; hint?: string }
  | { as: 'date' | 'moment'; hint?: string }
  | { as: 'number'; max: number; step?: string; first?: number; hint?: string }
  | { as: 'check'; text: string; on?: boolean }
  | { as: 'lines' | 'steps' | 'results' | 'custom' | 'target'; hint?: string }
  | { as: 'rules'; hint?: string };

const testers = ['QA', 'AE'];
const open = ['New', 'Triaged', 'Assigned', 'In Progress', 'Fixed', 'Ready for Retest', 'Reopened'];
export const categories = ['Functional', 'Smoke', 'Regression', 'Automation'];
export const severities = ['Critical', 'Major', 'Minor', 'Trivial'];
export const priorities = ['P0', 'P1', 'P2', 'P3'];
export const causes = ['Requirements', 'Design', 'Code', 'Configuration', 'Data', 'Environment', 'Test', 'Other'];

/** How each field is entered. A `kind.field` entry wins over the general one. */
const specs: Record<string, Spec> = {
  title: { as: 'text' },
  version: { as: 'text', max: 40, pattern: '[0-9A-Za-z][0-9A-Za-z._\\-]*', hint: 'Letters, digits, dots and dashes, for example 2.4.0.' },
  reference: { as: 'text', hint: 'The identifier your build system uses.' },
  branch: { as: 'text' },
  commit: { as: 'text', max: 40, pattern: '[0-9a-f]{7,40}', hint: '7 to 40 lowercase hexadecimal characters.' },
  artifact: { as: 'text' },
  url: { as: 'text', type: 'url', max: 500, pattern: 'https://.*', hint: 'An https address without a user name or password.' },
  dataset: { as: 'text', hint: 'Leave empty to use the project default.' },
  tags: { as: 'text', max: 400, hint: 'Separate tags with commas.' },
  externalId: { as: 'text' },
  externalName: { as: 'text' },
  provider: { as: 'text' },
  suite: { as: 'text' },
  name: { as: 'text', max: 40, pattern: '[a-z][a-z0-9_]{1,39}', hint: 'Lowercase letters, digits and underscores, starting with a letter.' },
  'environments.type': { as: 'text', hint: 'For example QA, UAT or Staging.' },
  severity: { as: 'choice', options: severities, first: 'Minor' },
  priority: { as: 'choice', options: priorities, first: 'P2' },
  category: { as: 'choice', options: categories, first: 'Functional' },
  outcome: { as: 'choice', options: ['Passed', 'Failed', 'Blocked', 'Skipped'] },
  rootCause: { as: 'choice', options: causes },
  type: { as: 'choice', options: ['Functional', 'Nonfunctional'], first: 'Functional' },
  'cases.type': { as: 'choice', options: ['Functional', 'Smoke', 'Regression', 'Integration', 'UAT', 'Nonfunctional', 'Exploratory'], first: 'Functional' },
  'cycles.type': { as: 'choice', options: ['Smoke', 'Functional', 'Regression', 'UAT', 'Release Candidate', 'Hotfix', 'Custom'], first: 'Functional' },
  'fields.type': { as: 'choice', options: ['text', 'number', 'boolean', 'choice'], first: 'text' },
  'fields.required': { as: 'check', text: 'Required on every new case', on: false },
  'delegations.role': { as: 'choice', options: ['QL', 'RM'] },
  likelihood: { as: 'choice', options: ['1', '2', '3', '4', '5'], hint: '1 is rare, 5 is almost certain.' },
  impact: { as: 'choice', options: ['1', '2', '3', '4', '5'], hint: '1 is negligible, 5 is severe. Risk score is likelihood times impact.' },
  mandatory: { as: 'check', text: 'Mandatory slot', on: true },
  'cases.mandatory': { as: 'check', text: 'Mandatory: a release cannot leave this case out', on: false },
  startDate: { as: 'date' },
  endDate: { as: 'date' },
  targetDate: { as: 'date' },
  date: { as: 'date' },
  reviewDate: { as: 'date' },
  expiresAt: { as: 'moment', hint: 'At most 30 days from now.' },
  completion: { as: 'number', max: 100, step: 'any', first: 100 },
  passRate: { as: 'number', max: 100, step: 'any', first: 95 },
  design: { as: 'number', max: 100, step: 'any', first: 100 },
  high: { as: 'number', max: 9999, first: 2 },
  smoke: { as: 'number', max: 100, step: 'any', hint: 'Leave empty for no smoke gate.' },
  regression: { as: 'number', max: 100, step: 'any', hint: 'Leave empty for no regression gate.' },
  automation: { as: 'number', max: 100, step: 'any', hint: 'Leave empty for no automation gate.' },
  blockingGroup: { as: 'rules', hint: 'An extra condition that must hold before sign-off.' },
  advisoryGroup: { as: 'rules', hint: 'An extra condition that warns but never blocks.' },
  steps: { as: 'steps' },
  'defects.steps': { as: 'area', rows: 4 },
  datasets: { as: 'lines', hint: 'One per line. Each dataset is executed separately.' },
  options: { as: 'lines', hint: 'One per line. Used only by the choice type.' },
  results: { as: 'results', hint: 'JUnit XML, a Playwright JSON report, or a JSON list of { "name", "outcome", "observation" }.' },
  custom: { as: 'custom' },
  targetId: { as: 'target' },
  requirements: { as: 'records', kind: 'requirements', states: ['Draft', 'In Review', 'Approved'] },
  'releases.requirements': { as: 'records', kind: 'requirements', states: ['Approved'], hint: 'The planned scope. You confirm or change it when you freeze the baseline.' },
  modules: { as: 'records', kind: 'modules', states: ['Active'] },
  'requirements.dependsOn': { as: 'records', kind: 'requirements', states: ['Draft', 'In Review', 'Approved'] },
  'modules.dependsOn': { as: 'records', kind: 'modules', states: ['Active'] },
  sharedSteps: { as: 'records', kind: 'steps', states: ['Active'], hint: 'The case keeps the version chosen now, even if the set changes later.' },
  moduleId: { as: 'record', kind: 'modules', states: ['Active'] },
  suiteId: { as: 'record', kind: 'suites', states: ['Active'] },
  parentId: { as: 'record', kind: 'suites', states: ['Active'], hint: 'Leave empty for the top level.' },
  requirementId: { as: 'record', kind: 'requirements', states: ['Approved'] },
  releaseId: { as: 'record', kind: 'releases' },
  planId: { as: 'record', kind: 'plans', states: ['Approved', 'Active'] },
  caseId: { as: 'record', kind: 'cases', states: ['Approved'] },
  cycleId: { as: 'record', kind: 'cycles', states: ['Draft'] },
  buildId: { as: 'record', kind: 'builds', states: ['Registered', 'Available'] },
  environmentId: { as: 'record', kind: 'environments', states: ['Active'] },
  policyId: { as: 'record', kind: 'policies', states: ['Published'] },
  defectId: { as: 'record', kind: 'defects' },
  duplicateId: { as: 'record', kind: 'defects', states: open },
  slotId: { as: 'record', kind: 'slots' },
  'automation.slotId': { as: 'record', kind: 'slots', category: 'Automation' },
  assigneeId: { as: 'person', roles: testers },
  'defects.assigneeId': { as: 'person', roles: ['DEV'] },
  ownerId: { as: 'person', roles: ['PM', 'QL', 'QA', 'AE', 'RM', 'DEV'] },
  'releases.ownerId': { as: 'person', roles: ['PM', 'RM'] },
  delegateId: { as: 'person', roles: ['PM', 'DEV', 'QA', 'AE', 'QL', 'RM'] },
  testers: { as: 'people', roles: testers },
  mentions: { as: 'people', roles: ['PM', 'DEV', 'QA', 'AE', 'QL', 'RM', 'ST', 'AU'] },
};
const specOf = (kind: string, field: string): Spec => specs[kind + '.' + field] ?? specs[field] ?? { as: 'area' };

/** Fields the server accepts empty when a record is created. Notes are required where a command says so. */
const optional: Record<string, string[]> = {
  requirements: ['description', 'moduleId', 'ownerId'],
  suites: ['parentId', 'moduleId'],
  milestones: ['releaseId'],
  plans: ['inScope', 'outScope', 'testTypes', 'entry', 'exit', 'startDate', 'endDate', 'environmentId', 'ownerId', 'likelihood', 'impact', 'mitigation'],
  cases: ['scenario', 'moduleId', 'suiteId', 'preconditions', 'testData', 'tags', 'datasets'],
  fields: ['options'],
  environments: ['url'],
  builds: ['reference', 'branch', 'commit', 'artifact', 'requirementId', 'defectId'],
  slots: ['dataset'],
  defects: ['environmentId', 'moduleId', 'steps', 'preconditions', 'expected', 'actual', 'requirementId', 'releaseId', 'rootCause'],
  releases: ['version', 'targetDate', 'ownerId', 'requirements'],
  policies: ['smoke', 'regression', 'automation', 'blockingGroup', 'advisoryGroup'],
  automation: ['buildId', 'environmentId', 'suite', 'commit'],
};
const isOptional = (kind: string, field: string, needsNotes: boolean) => (field === 'notes' ? !needsNotes : !!optional[kind]?.includes(field));

/** Stored steps as editable text: one step per line, with "=> result" where a step has its own expectation. */
export const stepText = (steps: unknown): string =>
  Array.isArray(steps) ? steps.map(s => (s.expected ? `${s.action} => ${s.expected}` : s.action)).join('\n') : String(steps ?? '');
function readSteps(text: string) {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  if (!lines.some(l => l.includes('=>'))) return text.trim();
  return lines.map(l => {
    const [action, ...rest] = l.split('=>');
    const expected = rest.join('=>').trim();
    return { action: action.trim(), ...(expected ? { expected } : {}) };
  });
}
const readLines = (text: string) => [...new Set(text.split('\n').map(l => l.trim()).filter(Boolean))];
/** A stored moment as the local value that a datetime input shows. */
const localMoment = (iso?: string) => (iso ? new Date(new Date(iso).getTime() - new Date(iso).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '');

type FieldProps = { project: string; kind: string; initial: Record<string, any>; item?: RecordItem; required: boolean; label: string; field: string; action?: string };

/** A label tied to its control, with any hint described to assistive technology but kept out of the label. */
export function Field({ label, hint, optional, children }: { label: string; hint?: ReactNode; optional?: boolean; children: (ids: { id: string; 'aria-describedby'?: string }) => ReactNode }) {
  const id = useId();
  return (
    <div className="field">
      <div className="fieldHead"><label htmlFor={id}>{label}</label>{optional && <span className="muted">Optional</span>}</div>
      {children({ id, ...(hint ? { 'aria-describedby': id + '-hint' } : {}) })}
      {hint && <small className="muted" id={id + '-hint'}>{hint}</small>}
    </div>
  );
}

function RecordSelect({ project, spec, field, kind, initial, item, required, label, action }: FieldProps & { spec: { hint?: string } & Select }) {
  const one = spec.states?.length === 1 && spec.kind !== 'environments' ? `state=${spec.states[0]}` : 'archived=false';
  const list = useAll(project, spec.kind, one + (spec.category ? `&category=${spec.category}` : ''));
  const d = item?.data;
  // Some commands accept only records that belong to this one; the server checks the same rules.
  const fits = (r: RecordItem) => {
    if (r.id === item?.id) return false;
    if (kind === 'builds' && ['unavailable', 'remove'].includes(action || ''))
      return (d?.deployments || [{ environmentId: d?.environmentId, status: 'Available' }]).some((x: any) => x.environmentId === r.id && (x.status === 'Available' || (action === 'remove' && x.status !== 'Removed')));
    if (kind === 'defects' && ['verify', 'reopen'].includes(action || '')) {
      const onFix = action === 'verify' || item?.state === 'Ready for Retest';
      return r.state === (action === 'verify' ? 'Passed' : 'Failed') && (!onFix || r.data.buildId === d?.fixedBuildId) && (!d?.caseId || r.data.caseId === d.caseId)
        && (action !== 'verify' || !d?.environmentId || d.postRelease || r.data.environmentId === d.environmentId);
    }
    return !spec.states || spec.states.includes(r.state);
  };
  const rows = (list.data || []).filter(fits);
  const value = initial[field] as string | undefined;
  const kept = value && list.data && !rows.some(r => r.id === value);
  if (list.error) return <p role="alert">{label}: {list.error.message} <button type="button" onClick={() => list.refetch()}>Retry</button></p>;
  return (
    <Field label={label} hint={list.data && !rows.length ? `No eligible ${human(spec.kind).toLowerCase()} exist yet.` : spec.hint} optional={!required}>
      {ids => (
        <select {...ids} key={list.data ? 'ready' : 'loading'} name={field} required={required} defaultValue={value ?? ''} disabled={!list.data}>
          {(!required || action !== 'revise' || !value) && <option value="">{!list.data ? 'Loading…' : required ? `Choose ${label.toLowerCase()}` : 'Not set'}</option>}
          {kept && <option value={value}>Keep the current record</option>}
          {rows.map(r => <option key={r.id} value={r.id}>{r.key} · {r.title} ({r.state})</option>)}
        </select>
      )}
    </Field>
  );
}

function RecordChecks({ project, spec, field, initial, item, label }: FieldProps & { spec: { hint?: string } & Select }) {
  const list = useAll(project, spec.kind, 'archived=false');
  const stored: string[] = (initial[field] || []).map((x: any) => x.id ?? x);
  const [ids, setIds] = useState(stored);
  if (list.error) return <p role="alert">{label}: {list.error.message}</p>;
  const rows = (list.data || []).filter(r => r.id !== item?.id && (!spec.states || spec.states.includes(r.state) || stored.includes(r.id)));
  return <Checklist legend={label} name={field} hint={spec.hint} items={rows.map(r => ({ id: r.id, label: `${r.key} · ${r.title}`, detail: r.state }))} value={ids} onChange={setIds} empty={list.data ? 'None exist yet.' : 'Loading…'} />;
}

type Member = { userId: string; role: string; user: { name: string } };
/** One row per person, with every matching role. */
export function membersWith(rows: Member[] | undefined, roles: string[]) {
  const found = new Map<string, { id: string; name: string; roles: string[] }>();
  for (const m of rows || []) if (roles.includes(m.role)) found.set(m.userId, { id: m.userId, name: m.user.name, roles: [...(found.get(m.userId)?.roles || []), m.role] });
  return [...found.values()];
}

function People({ project, kind, spec, field, initial, item, label, required, action }: FieldProps & { spec: { as: string; roles: string[]; hint?: string } }) {
  const directory = useApi<Member[]>(`projects/${project}/directory`, 60000);
  const [ids, setIds] = useState<string[]>(initial[field] || []);
  const me = useContext(Me);
  if (directory.error) return <p role="alert">{label}: {directory.error.message}</p>;
  // The server refuses a delegation to yourself, and a handover to the developer who already has the defect.
  const excluded = field === 'delegateId' ? me : kind === 'defects' && action === 'reassign' ? item?.data.assigneeId : undefined;
  const rows = membersWith(directory.data, spec.roles).filter(m => m.id !== excluded);
  if (spec.as === 'people') return <Checklist legend={label} name={field} items={rows.map(m => ({ id: m.id, label: m.name, detail: m.roles.join(', ') }))} value={ids} onChange={setIds} empty={directory.data ? 'No member has a matching role.' : 'Loading…'} />;
  const value = initial[field];
  return (
    <Field label={label} hint={spec.hint} optional={!required}>
      {a => (
        <select {...a} key={directory.data ? 'ready' : 'loading'} name={field} required={required} defaultValue={value ?? ''} disabled={!directory.data}>
          {(!required || action !== 'revise' || !value) && <option value="">{required ? `Choose ${label.toLowerCase()}` : 'Not set'}</option>}
          {value && directory.data && !rows.some(m => m.id === value) && <option value={value}>Keep the current member</option>}
          {rows.map(m => <option key={m.id} value={m.id}>{m.name} · {m.roles.join(', ')}</option>)}
        </select>
      )}
    </Field>
  );
}

/** Project-defined case fields. The type travels in the control name so that values() can restore it. */
function CustomFields({ project, initial }: FieldProps) {
  const defs = useAll(project, 'fields', 'state=Active');
  if (defs.error) return <p role="alert">Custom fields: {defs.error.message}</p>;
  return (
    <>
      {(defs.data || []).map(f => {
        const { name, type, options = [], required } = f.data;
        const value = initial.custom?.[name];
        const control = `custom:${type}:${name}`;
        return (
          <Field key={f.id} label={f.title} hint={f.data.notes} optional={!required}>
            {a => type === 'choice' || type === 'boolean' ? (
              <select {...a} name={control} required={required} defaultValue={value === undefined ? '' : String(value)}>
                <option value="">{required ? 'Choose' : 'Not set'}</option>
                {type === 'boolean' ? <><option value="true">Yes</option><option value="false">No</option></> : options.map((o: string) => <option key={o}>{o}</option>)}
              </select>
            ) : <input {...a} name={control} type={type === 'number' ? 'number' : 'text'} step="any" maxLength={400} required={required} defaultValue={value ?? ''} />}
          </Field>
        );
      })}
    </>
  );
}

const targetKinds = ['requirements', 'cases', 'defects', 'releases', 'plans', 'cycles', 'slots'];
function Target(props: FieldProps) {
  const [kind, setKind] = useState('requirements');
  return (
    <>
      <Field label="Record type">{a => <select {...a} value={kind} onChange={e => setKind(e.target.value)}>{targetKinds.map(k => <option key={k} value={k}>{human(k)}</option>)}</select>}</Field>
      <RecordSelect key={kind} {...props} spec={{ kind }} />
    </>
  );
}

/** A case with datasets runs once per dataset, so only those may be chosen. */
function Dataset({ project, caseId, ...p }: FieldProps & { caseId: string }) {
  const cases = useAll(project, 'cases', 'state=Approved');
  const sets: string[] = cases.data?.find(c => c.id === caseId)?.data.datasets || [];
  if (!sets.length) return <Control {...p} project={project} />;
  return <Field label={p.label}>{a => <select {...a} name={p.field} required defaultValue=""><option value="">Choose dataset</option>{sets.map(s => <option key={s}>{s}</option>)}</select>}</Field>;
}

/** A report can be pasted or read from a file; either way it is visible before it is sent. */
function ReportInput({ field, label, required, hint }: FieldProps & { hint?: string }) {
  const [text, setText] = useState('');
  return (
    <>
      <Field label="Report file" optional>{a => <input {...a} type="file" accept=".xml,.json" onChange={async e => { const file = e.target.files?.[0]; if (file) setText(await file.text()); }} />}</Field>
      <Field label={label} hint={hint} optional={!required}>{a => <textarea {...a} name={field} rows={6} required={required} value={text} onChange={e => setText(e.target.value)} />}</Field>
    </>
  );
}

function Control(p: FieldProps) {
  const { field, kind, initial, required, label, action } = p;
  const s = specOf(kind, field);
  const value = initial[field];
  const shell = (hint: string | undefined, children: (a: { id: string }) => ReactNode) => <Field label={label} hint={hint} optional={!required}>{children}</Field>;
  switch (s.as) {
    case 'record': return <RecordSelect {...p} spec={s} />;
    case 'records': return <RecordChecks {...p} spec={s} />;
    case 'person':
    case 'people': return <People {...p} spec={s} />;
    case 'custom': return <CustomFields {...p} />;
    case 'target': return <Target {...p} />;
    case 'rules': return <RuleBuilder name={field} label={label} hint={s.hint} initial={value} />;
    case 'check': return <label className="check"><input name={field} type="checkbox" defaultChecked={value ?? s.on} />{s.text}</label>;
    case 'choice': {
      const start = value !== undefined ? String(value) : required || s.first ? s.first ?? '' : '';
      return shell(s.hint, a => (
        <select {...a} name={field} required={required} defaultValue={start}>
          {(!required || !start || (!s.first && action !== 'revise')) && <option value="">{required ? `Choose ${label.toLowerCase()}` : 'Not set'}</option>}
          {s.options.map(o => <option key={o}>{o}</option>)}
        </select>
      ));
    }
    case 'date': return shell(s.hint, a => <input {...a} name={field} type="date" required={required} defaultValue={value ?? ''} />);
    case 'moment': return shell(s.hint, a => <input {...a} name={field} type="datetime-local" required={required} defaultValue={localMoment(value)} />);
    case 'number': return shell(s.hint, a => <input {...a} name={field} type="number" min={0} max={s.max} step={s.step ?? 1} required={required} defaultValue={value ?? s.first ?? ''} />);
    case 'text': return shell(s.hint, a => <input {...a} name={field} type={s.type ?? 'text'} required={required} maxLength={s.max ?? 160} pattern={s.pattern} defaultValue={value ?? ({ provider: 'local', suite: 'default' }[field] || (kind === 'environments' && field === 'type' ? 'QA' : ''))} />);
    case 'steps': return shell('One step per line. Add => and a result where a step has its own check.', a => <textarea {...a} name={field} rows={5} maxLength={4000} required={required} defaultValue={stepText(value)} />);
    case 'lines': return shell(s.hint, a => <textarea {...a} name={field} rows={3} required={required} defaultValue={(value || []).join('\n')} />);
    case 'results': return <ReportInput {...p} hint={s.hint} />;
    default: return shell(s.hint, a => <textarea {...a} name={field} rows={(s as { rows?: number }).rows ?? 3} maxLength={4000} required={required} defaultValue={value ?? ''} />);
  }
}

/** The inputs of one form. The server validates every value again. */
export function Fields({ names, project, kind, initial = {}, needsNotes = false, item, action }: { names: string[]; project: string; kind: string; initial?: Record<string, any>; needsNotes?: boolean; item?: RecordItem; action?: string }) {
  const [caseId, setCase] = useState('');
  return (
    <div className="fields" onChange={e => { const t = e.target as unknown as HTMLSelectElement; if (t.name === 'caseId') setCase(t.value); }}>
      {names.map(f => {
        const props = { project, kind, initial, item, field: f, label: human(f), required: !isOptional(kind, f, needsNotes), action };
        return f === 'dataset' ? <Dataset key={f} {...props} caseId={caseId} /> : <Control key={f} {...props} />;
      })}
    </div>
  );
}

/** Reads the form into the shape the API expects. Empty optional values are left out. */
export function values(form: HTMLFormElement, names: string[], kind = '') {
  const fd = new FormData(form);
  const v: Record<string, any> = {};
  for (const f of names) {
    const s = specOf(kind, f);
    const text = String(fd.get(f) ?? '').trim();
    switch (s.as) {
      case 'check': v[f] = fd.has(f); break;
      case 'records':
      case 'people': v[f] = fd.getAll(f); break;
      case 'lines': v[f] = readLines(text); break;
      case 'number': if (text) v[f] = Number(text); break;
      case 'moment': if (text) v[f] = new Date(text).toISOString(); break;
      case 'steps': if (text) v[f] = readSteps(text); break;
      case 'rules': if (text) v[f] = JSON.parse(text); break;
      case 'custom': {
        const custom: Record<string, unknown> = {};
        let any = false;
        for (const [key, raw] of fd.entries()) {
          const [prefix, type, name] = key.split(':');
          if (prefix !== 'custom') continue;
          any = true;
          const value = String(raw).trim();
          if (value) custom[name] = type === 'number' ? Number(value) : type === 'boolean' ? value === 'true' : value;
        }
        if (any) v.custom = custom;
        break;
      }
      case 'results':
        if (text.startsWith('<')) v.junit = text;
        else {
          let parsed: any;
          try {
            parsed = JSON.parse(text);
          } catch {
            throw new Error('The test results are neither JUnit XML nor valid JSON.');
          }
          if (Array.isArray(parsed)) v[f] = parsed;
          else v.report = { format: parsed?.suites ? 'playwright' : 'qualitygate', content: text };
        }
        break;
      default: if (text) v[f] = ['likelihood', 'impact'].includes(f) ? Number(text) : text;
    }
  }
  return v;
}
