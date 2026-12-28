'use client';
import { useContext, useState } from 'react';
import { OwnerKind, Person, RecordLink, people, resources } from '../components/Reference';
import { describeRule } from '../components/RuleBuilder';
import { when } from '../services/time';
import { human } from './config';

const uuid = /^[0-9a-f]{8}-[0-9a-f-]{27}$/i;
const isoTime = /^\d{4}-\d\d-\d\dT\d\d:\d\d/;
/** Some fields share a name with a command; here they are facts, not actions. */
const facts: Record<string, string> = { baseline: 'Baseline', readiness: 'Readiness revision', authorization: 'Release authorization' };
export { when };

/** One stored value in readable form: linked records and people by name, dates in local time. */
export function Value({ project, field, value }: { project: string; field: string; value: any }) {
  const owner = useContext(OwnerKind);
  if (value === null || value === undefined || value === '') return <span className="muted">Not set</span>;
  if (typeof value === 'boolean') return <>{value ? 'Yes' : 'No'}</>;
  if (typeof value === 'string' && uuid.test(value)) {
    if (resources[field]) return <RecordLink project={project} kind={field === 'dependsOn' && owner === 'modules' ? 'modules' : resources[field]} id={value} />;
    if (people.includes(field) || /(^actor|By|erId)$/.test(field)) return <Person project={project} id={value} />;
    return <code>{value.slice(0, 8)}</code>;
  }
  if (typeof value === 'string' && isoTime.test(value)) return <>{when(value)}</>;
  if (field === 'url' && /^https:\/\//.test(value)) return <a className="link inline" href={value} target="_blank" rel="noreferrer noopener">{value}</a>;
  if (typeof value !== 'object') return <span className="prose">{String(value)}</span>;
  if (value.key && value.revision) return <>{value.key} · v{value.revision}</>;
  if (value.rules || value.metric) return <>{describeRule(value)}</>;
  const list: any[] = Array.isArray(value) ? value : [];
  if (field === 'steps' && list.length) return <ol className="steps">{list.map((x, i) => <li key={i}>{x.action}{x.expected && <small>Expected: {x.expected}</small>}</li>)}</ol>;
  if (Array.isArray(value) && !list.length) return <span className="muted">None</span>;
  const simple = Array.isArray(value) && list.every(v => typeof v !== 'object' || (resources[field] && v.id));
  if (simple && list.length <= 12)
    return (
      <ul className="plain">
        {list.map((v, i) => (
          <li key={i}>
            <Value project={project} field={field} value={v.id ?? v} />
            {v.revision && ` · v${v.revision}`}
          </li>
        ))}
      </ul>
    );
  const count = Array.isArray(value) ? list.length : Object.keys(value).length;
  return (
    <Disclosure label={Array.isArray(value) ? `${count} entries` : `${count} fields`}>
      {Array.isArray(value) ? (
        <ol className="plain">
          {list.slice(0, 100).map((v, i) => (
            <li key={i}>{typeof v === 'object' && v ? <DataList project={project} data={v} /> : <Value project={project} field={field} value={v} />}</li>
          ))}
          {list.length > 100 && <li className="muted">{list.length - 100} more not shown</li>}
        </ol>
      ) : (
        <DataList project={project} data={value} />
      )}
    </Disclosure>
  );
}

export function DataList({ project, data, skip = [] }: { project: string; data: Record<string, any>; skip?: string[] }) {
  const entries = Object.entries(data).filter(([k]) => !skip.includes(k));
  return (
    <dl>
      {entries.map(([k, v]) => (
        <div key={k}>
          <dt>{facts[k] ?? human(k)}</dt>
          <dd><Value project={project} field={k} value={v} /></dd>
        </div>
      ))}
    </dl>
  );
}

/** Content is built only when opened: a release can hold thousands of slots and many versions. */
export function Disclosure({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={e => { e.stopPropagation(); setOpen(e.currentTarget.open); }}>
      <summary>{label}</summary>
      {open && children}
    </details>
  );
}

export function History({ project, versions }: { project: string; versions: any[] }) {
  return (
    <>
      <h3>Version history</h3>
      {versions.map(v => (
        <Disclosure key={v.revision} label={`v${v.revision} · ${v.action} · ${when(v.createdAt)}`}>
          <DataList project={project} data={{ actorId: v.actorId, state: v.state, ...v.data }} />
        </Disclosure>
      ))}
    </>
  );
}
