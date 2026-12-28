'use client';
import { useEffect, useState } from 'react';
import { ArrowRight, ClipboardCheck, GitPullRequest, Layers3, ShieldCheck } from 'lucide-react';
import { Field } from '../components/Fields';
import { api } from '../services/api';
import { roleNames } from './config';

type Mode = 'login' | 'mfa' | 'bootstrap' | 'request' | 'reset' | 'invite';
const headings: Record<Mode, string> = { login: 'Sign in to your workspace', mfa: 'Enter your sign-in code', bootstrap: 'Set up the first owner', request: 'Recover your account', reset: 'Reset your password', invite: 'Accept an invitation' };
const submits: Record<Mode, string> = { login: 'Sign in', mfa: 'Verify code', bootstrap: 'Create owner', request: 'Request recovery', reset: 'Reset password', invite: 'Accept invitation' };
const paths: Record<Mode, string> = { login: 'auth/login', mfa: 'auth/mfa', bootstrap: 'auth/bootstrap', request: 'auth/recovery/request', reset: 'auth/recovery/reset', invite: 'auth/invitations/accept' };
const links: [Mode, string][] = [['login', 'Sign in'], ['invite', 'Redeem invitation'], ['bootstrap', 'First-time setup'], ['request', 'Forgot password?']];

export function Entry({ onLogin, notice }: { onLogin: () => Promise<void>; notice?: string }) {
  const [demo, setDemo] = useState(false);
  const [mode, setMode] = useState<Mode>('login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(notice ?? '');
  const [token, setToken] = useState('');
  const [challenge, setChallenge] = useState('');
  const [recovery, setRecovery] = useState(false);
  const [show, setShow] = useState(false);

  // Invitation and reset links keep their token after the #, which browsers never send to a server.
  useEffect(() => {
    const [, kind, value] = window.location.hash.match(/^#(invite|reset)=([0-9a-f]{64})$/) || [];
    if (!value) return;
    window.history.replaceState(null, '', window.location.pathname);
    setMode(kind as Mode);
    setToken(value);
  }, []);

  function go(next: Mode) {
    setMode(next);
    setError('');
    setDone('');
    setToken('');
    setRecovery(false);
  }
  async function send(path: string, body: unknown) {
    setBusy(true);
    setError('');
    setDone('');
    try {
      return await api(path, body);
    } catch (e) {
      setError((e as Error).message);
      return null;
    } finally {
      setBusy(false);
    }
  }
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const { repeat, ...body } = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    if (repeat !== undefined && repeat !== body.password) return setError('The passwords do not match.');
    if (mode === 'mfa') {
      body.challenge = challenge;
      if (body.recoveryCode) body.recoveryCode = body.recoveryCode.trim().toLowerCase();
    }
    const r = await send(paths[mode], body);
    if (!r) return;
    if (r.mfaRequired) {
      go('mfa');
      setChallenge(r.challenge);
    } else if (mode === 'request') {
      go('reset');
      setError('Contact your workspace administrator for a single-use reset token.');
    } else if (mode === 'reset' || mode === 'invite') {
      go('login');
      setDone(mode === 'reset' ? 'Your password was changed. Sign in with the new one.' : 'Your account is ready. Sign in to continue.');
    } else await onLogin();
  }
  const fresh = ['bootstrap', 'reset', 'invite'].includes(mode);
  return (
    <main className="entry">
      <div className="intro">
        <div className="brand"><ShieldCheck /> QualityGate</div>
        <div className="introcopy">
          <div className="emblem"><GitPullRequest size={40} /></div>
          <h1>Release readiness,<br />backed by evidence.</h1>
          <p>Trace requirements from the first test case through the final release decision.</p>
        </div>
        <div className="introfoot"><Layers3 size={17} /> Requirements <span /> <ClipboardCheck size={17} /> Verification <span /><ShieldCheck size={17} /> Approval</div>
      </div>
      <section className="entrycard">
        <h2>{demo ? 'Explore a demo workspace' : headings[mode]}</h2>
        {demo ? (
          <>
            <p>Choose a fictional team member to open an isolated project.</p>
            <div className="roles">{['QA', 'DEV', 'QL', 'RM', 'PM'].map(role => <button key={role} disabled={busy} onClick={async () => { if (await send('demo/sessions', { role })) await onLogin(); }}>{roleNames[role]}<ArrowRight size={16} /></button>)}</div>
          </>
        ) : (
          <form key={mode} onSubmit={submit}>
            {mode === 'bootstrap' && (
              <>
                <Field label="Setup key">{a => <input {...a} name="key" required type="password" autoComplete="off" />}</Field>
                <Field label="Display name">{a => <input {...a} name="name" required maxLength={160} />}</Field>
                <Field label="Organization">{a => <input {...a} name="organization" required maxLength={160} />}</Field>
              </>
            )}
            {['reset', 'invite'].includes(mode) && <Field label={mode === 'invite' ? 'Invitation token' : 'Reset token'}>{a => <input {...a} name="token" required value={token} onChange={e => setToken(e.target.value.trim())} />}</Field>}
            {['login', 'bootstrap', 'request'].includes(mode) && <Field label="Email address">{a => <input {...a} name="email" type="email" required autoComplete="username" />}</Field>}
            {mode === 'mfa' && (recovery ? <Field key="recovery" label="Recovery code">{a => <input {...a} name="recoveryCode" required pattern="\s*[0-9a-fA-F]{10}\s*" autoComplete="off" autoFocus />}</Field> : <Field key="code" label="6-digit code" hint="Open your authenticator app to see it.">{a => <input {...a} name="code" required pattern="[0-9]{6}" maxLength={6} inputMode="numeric" autoComplete="one-time-code" autoFocus />}</Field>)}
            {(mode === 'login' || fresh) && <Field label="Password" hint={fresh ? '12 to 128 characters.' : undefined}>{a => <input {...a} name="password" type={show ? 'text' : 'password'} required {...(fresh ? { minLength: 12, maxLength: 128 } : {})} autoComplete={fresh ? 'new-password' : 'current-password'} />}</Field>}
            {fresh && <Field label="Repeat password">{a => <input {...a} name="repeat" type={show ? 'text' : 'password'} required autoComplete="new-password" />}</Field>}
            <button disabled={busy} className="primary">{busy ? 'Please wait…' : submits[mode]}<ArrowRight size={16} /></button>
            {(mode === 'login' || fresh) && <label className="check"><input type="checkbox" checked={show} onChange={e => setShow(e.target.checked)} />Show what I type</label>}
            {mode === 'mfa' && <button type="button" onClick={() => { setRecovery(v => !v); setError(''); }}>{recovery ? 'Use the authenticator app' : 'Use a recovery code'}</button>}
          </form>
        )}
        {done && <p role="status" className="notice">{done}</p>}
        {error && <p role="alert">{error}</p>}
        <button className="wide" disabled={busy} onClick={() => { setDemo(!demo); go('login'); }}>{demo ? 'Back to sign in' : 'Explore fictional demo'}</button>
        {!demo && <div className="entrylinks">{links.filter(([v]) => mode !== v).map(([v, t]) => <button key={v} onClick={() => go(v)}>{t}</button>)}</div>}
      </section>
    </main>
  );
}
