'use client';
import { useState } from 'react';
import { Field } from '../components/Fields';
import { ErrorState, Loading } from '../components/States';
import { Badge } from '../components/Status';
import { Tabbed } from '../components/Tabs';
import { api } from '../services/api';
import { useAction, useApi } from '../services/query';
import { when, zones } from '../services/time';
import { Secret } from './Secret';

type Me = { name: string; email?: string; mfaEnabled: boolean; emailVerified: boolean; preferences?: { muted?: string[]; email?: boolean; timezone?: string } | null };
type Props = { me: Me; updated: () => Promise<void>; signedOut: () => void };
const text = (form: HTMLFormElement, name: string) => String(new FormData(form).get(name) ?? '').trim();

/** AUTH-04 to AUTH-06: identity, sign-in security and what to be notified about. */
export function Account(p: Props) {
  return (
    <Tabbed
      id="account"
      label="My account"
      panels={[
        ['Profile', () => <div className="split even"><Profile {...p} /><div className="stack"><EmailCheck {...p} /><Join {...p} /></div></div>],
        ['Notifications', () => <Preferences {...p} />],
        ['Security', () => <div className="split even"><div className="stack"><Password {...p} /><Sessions /></div><Mfa {...p} /></div>],
        ['Security history', () => <Events />],
      ]}
    />
  );
}

function Profile({ me, updated }: Props) {
  const { busy, error, run } = useAction();
  const { timezone } = me.preferences || {};
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const name = text(e.currentTarget, 'name');
    const zone = text(e.currentTarget, 'timezone');
    const saved = await run(async () => {
      if (name !== me.name) await api('me/profile', { name });
      if (zone !== (timezone || '')) await api('me/preferences', { timezone: zone });
    }, 'Profile saved');
    if (saved) await updated();
  }
  return (
    <form className="panel cardForm" onSubmit={submit} aria-label="Profile">
      <h2 className="flat">Profile</h2>
      <Field label="Display name">{a => <input {...a} name="name" defaultValue={me.name} required maxLength={160} />}</Field>
      <Field label="Time zone" hint="Dates and times are shown in this zone. Until you choose one, each project uses its own.">{a => <select {...a} name="timezone" defaultValue={timezone || ''}>{!timezone && <option value="">Same as the project</option>}{[...new Set(['UTC', ...zones(), ...(timezone ? [timezone] : [])])].map(z => <option key={z}>{z}</option>)}</select>}</Field>
      {error && <p role="alert">{error}</p>}
      <div className="actionRow"><button className="primary" disabled={busy}>Save profile</button></div>
    </form>
  );
}

function EmailCheck({ me, updated }: Props) {
  const { busy, error, run } = useAction();
  const [asked, setAsked] = useState<{ sent?: boolean; token?: string } | null>(null);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const token = text(e.currentTarget, 'token');
    if (await run(() => api('auth/email/verify', { token }), 'Email address confirmed')) await updated();
  }
  return (
    <section className="panel card">
      <h2>Email address {me.emailVerified ? <Badge text="Verified" /> : <Badge text="Not verified" />}</h2>
      {!me.emailVerified && (
        <>
          {!asked && <div className="actionRow"><button disabled={busy} onClick={async () => { const r = await run(() => api('me/email/verification', {})); if (r) setAsked(r.value); }}>Send verification code</button></div>}
          {asked && (
            <form onSubmit={submit} aria-label="Verify email address">
              <p>{asked.sent ? 'A code was sent to your email address. It expires in 24 hours.' : 'This local server does not send email, so the code is filled in here.'}</p>
              <Field label="Verification code">{a => <input {...a} name="token" required minLength={64} maxLength={64} defaultValue={asked.token} />}</Field>
              <div className="actionRow"><button className="primary" disabled={busy}>Verify email address</button></div>
            </form>
          )}
          {error && <p role="alert">{error}</p>}
        </>
      )}
    </section>
  );
}

function Join({ updated }: Props) {
  const { busy, error, run } = useAction();
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    if (await run(() => api('auth/invitations/join', { token: text(form, 'token') }), 'You joined the organization')) {
      form.reset();
      await updated();
    }
  }
  return (
    <form className="panel cardForm" onSubmit={submit} aria-label="Join another organization">
      <h2 className="flat">Join another organization</h2>
      <Field label="Invitation token" hint="Its administrator gives you this token. It works only for your account.">{a => <input {...a} name="token" required minLength={64} maxLength={64} />}</Field>
      {error && <p role="alert">{error}</p>}
      <div className="actionRow"><button disabled={busy}>Join organization</button></div>
    </form>
  );
}

const optional: Record<string, string> = { assignment: 'Work assigned to me', review: 'Records waiting for review', retest: 'Defects ready for retest', 'requirement-change': 'Requirement changes', mention: 'Mentions', general: 'Other changes to my work' };
function Preferences({ me, updated }: Props) {
  const { busy, error, run } = useAction();
  const p = me.preferences || {};
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    if (await run(() => api('me/preferences', { muted: Object.keys(optional).filter(k => !fd.has(k)), email: fd.has('email') }), 'Notification settings saved')) await updated();
  }
  return (
    <form className="panel cardForm" onSubmit={submit} aria-label="Notification settings">
      <h2 className="flat">Notify me about</h2>
      {Object.entries(optional).map(([k, label]) => <label className="check" key={k}><input type="checkbox" name={k} defaultChecked={!p.muted?.includes(k)} />{label}</label>)}
      <p className="muted">Approvals, withdrawn approvals and failed quality gates are always sent.</p>
      <label className="check"><input type="checkbox" name="email" defaultChecked={p.email !== false} />Also send them by email when this server has email turned on</label>
      {error && <p role="alert">{error}</p>}
      <div className="actionRow"><button className="primary" disabled={busy}>Save notification settings</button></div>
    </form>
  );
}

function Password({ signedOut }: Props) {
  const { busy, error, setError, run } = useAction();
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    if (fd.get('password') !== fd.get('repeat')) return setError('The new passwords do not match.');
    if (await run(() => api('me/password', { current: fd.get('current'), password: fd.get('password') }))) signedOut();
  }
  return (
    <form className="panel cardForm" onSubmit={submit} aria-label="Change password">
      <h2 className="flat">Change password</h2>
      <Field label="Current password">{a => <input {...a} type="password" name="current" autoComplete="current-password" required />}</Field>
      <Field label="New password" hint="12 to 128 characters.">{a => <input {...a} type="password" name="password" autoComplete="new-password" minLength={12} maxLength={128} required />}</Field>
      <Field label="Repeat new password">{a => <input {...a} type="password" name="repeat" autoComplete="new-password" required />}</Field>
      {error && <p role="alert">{error}</p>}
      <div className="actionRow"><button disabled={busy}>Change password and sign out</button></div>
    </form>
  );
}

function Codes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  return (
    <div className="notice">
      <strong>Save your recovery codes</strong>
      <p>Each code signs you in once if you lose your authenticator. They are not shown again.</p>
      <ul className="codes">{codes.map(c => <li key={c}><code>{c}</code></li>)}</ul>
      <div className="actionRow"><button type="button" onClick={() => navigator.clipboard.writeText(codes.join('\n'))}>Copy codes</button><button type="button" className="primary" onClick={onDone}>I saved them</button></div>
    </div>
  );
}
const code = { inputMode: 'numeric' as const, autoComplete: 'one-time-code', pattern: '[0-9]{6}', maxLength: 6, required: true };

function Mfa({ me, updated }: Props) {
  const { busy, error, run } = useAction();
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [mode, setMode] = useState<'' | 'disable' | 'renew'>('');
  async function enable(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const r = await run(() => api('me/mfa/enable', { code: text(e.currentTarget, 'code') }), 'Two-step sign-in is on');
    if (r) { setSetup(null); setCodes(r.value.recoveryCodes); }
  }
  async function renew(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const r = await run(() => api('me/mfa/recovery-codes', { code: text(e.currentTarget, 'code') }), 'New recovery codes created');
    if (r) { setMode(''); setCodes(r.value.recoveryCodes); }
  }
  async function disable(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const value = text(e.currentTarget, 'code').toLowerCase();
    const password = new FormData(e.currentTarget).get('password');
    if (await run(() => api('me/mfa/disable', { password, ...(value.length === 6 ? { code: value } : { recoveryCode: value }) }), 'Two-step sign-in is off')) { setMode(''); await updated(); }
  }
  return (
    <section className="panel card">
      <h2>Two-step sign-in <Badge text={me.mfaEnabled || codes ? 'On' : 'Off'} /></h2>
      {codes ? <Codes codes={codes} onDone={() => { setCodes(null); void updated(); }} /> : !me.mfaEnabled ? (
        !setup ? (
          <><p>After your password, you also enter a code from an authenticator app.</p><div className="actionRow"><button className="primary" disabled={busy} onClick={async () => { const r = await run(() => api('me/mfa/setup', {})); if (r) setSetup(r.value); }}>Set up two-step sign-in</button></div></>
        ) : (
          <form onSubmit={enable} aria-label="Turn on two-step sign-in">
            <p>Add this key to your authenticator app, then enter the 6-digit code it shows. On a phone, you can <a className="link inline" href={setup.uri}>open your authenticator app</a> instead.</p>
            <Secret label="Setup key" value={setup.secret} />
            <Field label="Code from the app">{a => <input {...a} name="code" {...code} />}</Field>
            <div className="actionRow"><button className="primary" disabled={busy}>Turn on</button><button type="button" onClick={() => setSetup(null)}>Cancel</button></div>
          </form>
        )
      ) : (
        <>
          <div className="actionRow"><button aria-pressed={mode === 'renew'} onClick={() => setMode('renew')}>New recovery codes</button><button aria-pressed={mode === 'disable'} onClick={() => setMode('disable')}>Turn off</button></div>
          {mode === 'renew' && <form onSubmit={renew} aria-label="New recovery codes"><p>The old recovery codes stop working.</p><Field label="Code from the app">{a => <input {...a} name="code" {...code} />}</Field><div className="actionRow"><button className="primary" disabled={busy}>Create new codes</button></div></form>}
          {mode === 'disable' && (
            <form onSubmit={disable} aria-label="Turn off two-step sign-in">
              <Field label="Current password">{a => <input {...a} type="password" name="password" autoComplete="current-password" required />}</Field>
              <Field label="Code from the app, or a recovery code">{a => <input {...a} name="code" autoComplete="one-time-code" pattern="[0-9]{6}|[0-9a-fA-F]{10}" required />}</Field>
              <div className="actionRow"><button className="primary" disabled={busy}>Turn off two-step sign-in</button></div>
            </form>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

function Sessions() {
  const { data, error, refetch } = useApi<{ id: string; expiresAt: string; current: boolean }[]>('me/sessions');
  const revoke = useAction();
  if (error) return <ErrorState error={error} retry={() => refetch()} />;
  if (!data) return <Loading />;
  return (
    <section className="panel card">
      <h2>Signed-in sessions</h2>
      <ul className="rows">{data.map(s => <li key={s.id}><div>{s.current ? 'This browser' : 'Another session'}<small>Ends {when(s.expiresAt)} unless it is used again</small></div>{!s.current && <button disabled={revoke.busy} onClick={() => revoke.run(() => api('me/sessions/revoke', { id: s.id }), 'Session ended')}>End session</button>}</li>)}</ul>
      {revoke.error && <p role="alert">{revoke.error}</p>}
      {data.length > 1 && <div className="actionRow"><button disabled={revoke.busy} onClick={() => revoke.run(() => api('me/sessions/revoke', { others: true }), 'Other sessions ended')}>End all other sessions</button></div>}
    </section>
  );
}

function Events() {
  const { data, error, refetch } = useApi<{ action: string; createdAt: string }[]>('me/security-events');
  if (error) return <ErrorState error={error} retry={() => refetch()} />;
  if (!data) return <Loading />;
  return <section className="panel card">{!data.length ? <p className="muted">No security changes recorded.</p> : <ul className="rows">{data.map((e, i) => <li key={i}><div>{e.action}<small>{when(e.createdAt)}</small></div></li>)}</ul>}</section>;
}
