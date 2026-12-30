import { ReactNode } from 'react';

export function Loading({ label = 'Loading…', rows = 4 }: { label?: string; rows?: number }) {
  return (
    <div className="panel loading" role="status">
      <span>{label}</span>
      {Array.from({ length: rows }, (_, i) => (
        <i key={i} aria-hidden="true" />
      ))}
    </div>
  );
}

export function ErrorState({ error, retry }: { error: Error; retry: () => void }) {
  return (
    <div role="alert">
      {error.message} <button onClick={retry}>Retry</button>
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <p>{title}</p>
      {children}
    </div>
  );
}

type Ratio = { value: number | null; numerator: number; denominator: number };
/** An empty denominator is N/A, never 0% or 100%. Two decimals (§6.4: 94/98 reads 95.92%), but a value below a
 *  whole number never rounds up to it: 94.9975% reads 94.99%, not 95% (FR-12-08). Reports follow the same rule. */
export const percent = (value: number | null | undefined) => {
  if (value === null || value === undefined) return 'N/A';
  const near = Math.round(value * 100) / 100;
  return (Number.isInteger(near) && value < near - 1e-9 ? near - 0.01 : near).toFixed(2).replace(/\.?0+$/, '') + '%';
};

export function Metric({ label, value, ratio, note, tone }: { label: string; value?: string | number; ratio?: Ratio; note?: string; tone?: 'bad' }) {
  return (
    <div className={tone}>
      <small>{label}</small>
      <strong>{ratio ? percent(ratio.value) : value}</strong>
      <small>{note ?? (ratio && (ratio.denominator ? `${ratio.numerator} of ${ratio.denominator}` : 'No evidence yet'))}</small>
    </div>
  );
}

const outcomes = ['Passed', 'Failed', 'Blocked', 'Skipped', 'In Progress', 'Not Run'];
export function Distribution({ counts, total }: { counts: Record<string, number>; total: number }) {
  if (!total) return <Empty title="No test slots in this scope yet." />;
  return (
    <ul className="distribution">
      {outcomes.map(o => (
        <li key={o}>
          <span>{o}<span className="srOnly"> slots</span></span>
          <span className="bar" aria-hidden="true">
            <i className={'fill-' + o.toLowerCase().replace(' ', '-')} style={{ width: (100 * (counts[o] || 0)) / total + '%' }} />
          </span>
          <b>
            {counts[o] || 0} <small>of {total}</small>
          </b>
        </li>
      ))}
    </ul>
  );
}
