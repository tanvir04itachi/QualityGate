'use client';
import { useState } from 'react';

type Leaf = { metric: string; operator: string; threshold: number; label: string };
type Group = { operator: 'AND' | 'OR'; rules: Rule[] };
type Rule = Leaf | Group;
export const metrics: Record<string, string> = {
  completion: 'Execution completion (%)', passRate: 'Pass rate (%)', design: 'Design coverage (%)', verification: 'Verification coverage (%)',
  openHigh: 'Open high-priority defects', smoke: 'Smoke pass rate (%)', regression: 'Regression pass rate (%)', automation: 'Automation pass rate (%)',
};
const signs: Record<string, string> = { '>=': 'at least', '>': 'more than', '<=': 'at most', '<': 'less than', '=': 'exactly' };
const isGroup = (r: Rule): r is Group => 'rules' in r;
const leaf = (): Leaf => ({ metric: 'passRate', operator: '>=', threshold: 95, label: '' });
const MAX_DEPTH = 5;

const count = (r: Rule): number => (isGroup(r) ? r.rules.reduce((n, x) => n + count(x), 0) : 1);
/** The server needs a label on every rule; a rule left unnamed is described by what it checks. */
const named = (r: Rule): Rule => (isGroup(r) ? { ...r, rules: r.rules.map(named) } : { ...r, label: r.label.trim() || `${metrics[r.metric].replace(' (%)', '')} ${signs[r.operator]} ${r.threshold}` });

/** AND/OR conditions for a gate policy (FR-12-07), nested up to five levels. */
export function RuleBuilder({ name, label, hint, initial }: { name: string; label: string; hint?: string; initial?: Rule }) {
  const [root, setRoot] = useState<Group | null>(initial ? (isGroup(initial) ? initial : { operator: 'AND', rules: [initial] }) : null);
  return (
    <fieldset className="checklist">
      <legend>{label}</legend>
      {hint && <p className="muted">{hint}</p>}
      <input type="hidden" name={name} value={root ? JSON.stringify(named(root)) : ''} />
      {root ? (
        <>
          <GroupEditor group={root} depth={1} path={label} full={count(root) >= 50} onChange={setRoot} />
          <button type="button" onClick={() => setRoot(null)}>Remove condition</button>
        </>
      ) : <button type="button" onClick={() => setRoot({ operator: 'AND', rules: [leaf()] })}>Add a condition</button>}
    </fieldset>
  );
}

function GroupEditor({ group, depth, path, full, onChange, onRemove }: { group: Group; depth: number; path: string; full: boolean; onChange: (g: Group) => void; onRemove?: () => void }) {
  const set = (i: number, r: Rule) => onChange({ ...group, rules: group.rules.map((x, n) => (n === i ? r : x)) });
  const drop = (i: number) => onChange({ ...group, rules: group.rules.filter((_, n) => n !== i) });
  return (
    <div className="ruleGroup" role="group" aria-label={`${path}, level ${depth}`}>
      <div className="picks">
        <select aria-label={`How rules combine, level ${depth}`} value={group.operator} onChange={e => onChange({ ...group, operator: e.target.value as Group['operator'] })}>
          <option value="AND">All of these hold</option>
          <option value="OR">Any of these holds</option>
        </select>
        {onRemove && <button type="button" onClick={onRemove}>Remove group</button>}
      </div>
      {group.rules.map((r, i) => isGroup(r) ? (
        <GroupEditor key={i} group={r} depth={depth + 1} path={path} full={full} onChange={g => set(i, g)} onRemove={group.rules.length > 1 ? () => drop(i) : undefined} />
      ) : (
        <div className="rule" key={i}>
          <select aria-label={`Measure of rule ${i + 1}`} value={r.metric} onChange={e => set(i, { ...r, metric: e.target.value })}>{Object.entries(metrics).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
          <select aria-label={`Comparison of rule ${i + 1}`} value={r.operator} onChange={e => set(i, { ...r, operator: e.target.value })}>{Object.entries(signs).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
          <input aria-label={`Threshold of rule ${i + 1}`} type="number" required min={0} max={r.metric === 'openHigh' ? undefined : 100} step={r.metric === 'openHigh' ? 1 : 'any'} value={Number.isNaN(r.threshold) ? '' : r.threshold} onChange={e => set(i, { ...r, threshold: e.target.valueAsNumber })} />
          <input aria-label={`Name of rule ${i + 1}`} placeholder="Name (optional)" maxLength={100} value={r.label} onChange={e => set(i, { ...r, label: e.target.value })} />
          <button type="button" aria-label={`Remove rule ${i + 1}`} disabled={group.rules.length === 1} onClick={() => drop(i)}>Remove</button>
        </div>
      ))}
      <div className="picks">
        <button type="button" disabled={full} onClick={() => onChange({ ...group, rules: [...group.rules, leaf()] })}>Add rule</button>
        {/* A group also needs room for the rule inside it. */}
        {depth < MAX_DEPTH - 1 && <button type="button" disabled={full} onClick={() => onChange({ ...group, rules: [...group.rules, { operator: group.operator === 'AND' ? 'OR' : 'AND', rules: [leaf()] }] })}>Add group</button>}
      </div>
    </div>
  );
}

/** One line of plain text for a stored condition. */
export function describeRule(r: Rule): string {
  if (!isGroup(r)) return `${metrics[r.metric] ?? r.metric} ${signs[r.operator] ?? r.operator} ${r.threshold}`;
  return r.rules.map(x => (isGroup(x) ? `(${describeRule(x)})` : describeRule(x))).join(r.operator === 'AND' ? ' and ' : ' or ');
}
