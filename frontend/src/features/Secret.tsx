'use client';
import { useState } from 'react';
import { Field } from '../components/Fields';

/** A value to copy. Tokens appear once and are never stored in the browser. */
export function Secret({ label, value, note }: { label: string; value: string; note?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="notice">
      <Field label={label} hint={note}>{a => <input {...a} readOnly value={value} onFocus={e => e.target.select()} />}</Field>
      <button type="button" onClick={() => navigator.clipboard.writeText(value).then(() => setCopied(true), () => setCopied(false))}>{copied ? 'Copied' : 'Copy'}</button>
    </div>
  );
}
