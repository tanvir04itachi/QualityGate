'use client';
import { createContext, useContext, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { toast } from 'sonner';
import { Reference } from '../components/Reference';
import { api } from '../services/api';
import { refreshAll, useApi } from '../services/query';
import { ActionForm } from './ActionForm';
import { BaselineForm } from './BaselineForm';
import { actions as commands, human, RecordItem } from './config';
import { Approval, Report } from './ReleaseParts';

const decisions = ['review', 'signoff', 'authorize', 'deploy'];
const reviewSteps: Record<string, 'QL' | 'RM'> = { review: 'QL', signoff: 'QL', authorize: 'RM', deploy: 'RM' };

const consequence: Record<string, string> = {
  develop: 'The release moves to In Development. Next, freeze a baseline.',
  test: 'The release moves to Testing. Its test cycles must be active.',
  review: 'The release moves to QA Review and waits for a QA sign-off.',
  signoff: 'You confirm that this exact evidence is acceptable. The release moves to Release Review for a different person to authorize.',
  authorize: 'You authorize this exact candidate for release. Nothing is deployed by this step.',
  deploy: 'Record a deployment that has already happened. QualityGate does not deploy anything. The gate results are stored as final.',
  reject: 'The release returns to Testing. The current evaluation and approvals stop being valid.',
  cancel: 'The release cannot be authorized or deployed afterwards. Its history stays readable.',
  rollback: 'Records that the deployed release was rolled back. The original release record stays unchanged.',
  acknowledge: 'Records that you know about the advisory risk. It never changes a gate result.',
  'post-review': 'Starts the review of how the release performed after deployment.',
  complete: 'Closes the post-release review with your outcome notes.',
  'link-defect': 'Links a defect found after deployment to this release.',
};
const waiting: Record<string, string> = {
  Draft: 'Project or Release Manager: start development',
  'In Development': 'Project or Release Manager: freeze a baseline',
  'Ready for QA': 'QA Lead: start testing',
  Released: 'Project or Release Manager: start the post-release review',
  'Post-release Review': 'Project or Release Manager: complete the review',
};

/** Left to right: steps forward, supporting actions, then the ones that end or return a release. */
const order = ['evaluate', 'develop', 'test', 'review', 'signoff', 'authorize', 'deploy', 'post-review', 'complete', 'baseline', 'acknowledge', 'link-defect', 'reject', 'rollback', 'cancel'];
const label = (action: string, baseline?: number) =>
  action === 'baseline' && baseline ? 'Change baseline' : ['cancel', 'reject', 'rollback'].includes(action) ? { cancel: 'Cancel release', reject: 'Return to testing', rollback: 'Record rollback' }[action]! : human(action);

/** Why a decision cannot be taken now, or null. The API checks all of this again when the command arrives. */
export function blockedReason(action: string, approval: Approval, actor: string, submitter: string | undefined): string | null {
  if (!decisions.includes(action)) return null;
  const { evaluation, blocking, signoff, authorization } = approval;
  if (!evaluation) return 'Evaluate this baseline first.';
  if (!evaluation.current) return 'Evidence changed after the last evaluation. Evaluate again.';
  if (blocking.length) return blocking.length === 1 ? '1 blocking gate has not passed.' : `${blocking.length} blocking gates have not passed.`;
  if (action !== 'review' && submitter === actor) return 'You submitted this candidate build, so someone else must decide.';
  if (action === 'authorize' || action === 'deploy') {
    if (!signoff) return 'A current QA sign-off is needed first.';
    if ([signoff.actor, signoff.delegatedFrom].includes(actor)) return 'You gave the QA sign-off, so someone else must do this.';
  }
  if (action === 'deploy' && !authorization) return 'A current authorization is needed first.';
  return null;
}

/** DEMO-06: true inside a fictional demo workspace. */
export const DemoWorkspace = createContext(false);

type Props = { project: string; release: RecordItem; approval: Approval; report: Report | null; roles: string[]; actor: string; /** Show only these commands. */ only?: string[] };

export function ReleaseActions({ project, release, approval, report, roles, actor, only }: Props) {
  const [action, setAction] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const demo = useContext(DemoWorkspace);
  const d = release.data;
  const build = useApi<RecordItem>(d.buildId ? `projects/${project}/records/builds/${d.buildId}` : null, 60000);
  const delegations = useApi<{ items: RecordItem[] }>(`projects/${project}/records/delegations?state=Active&limit=100`, 60000);
  // FR-13-08: a delegate may take approval steps for the role lent to them, and nothing else.
  const lent = (delegations.data?.items || []).filter(x => x.data.delegateId === actor && new Date(x.data.expiresAt) > new Date()).map(x => x.data.role as string);
  const advisory = (report?.gates || []).some(g => g.advisory && g.result !== 'PASS');

  const offered = (commands.releases || []).filter(([name, from, allowed]) => {
    if (only && !only.includes(name)) return false;
    if (!from.includes(release.state)) return false;
    if (name === 'acknowledge' && (!advisory || !approval.evaluation?.current)) return false;
    return allowed.some(r => roles.includes(r)) || (!!reviewSteps[name] && lent.includes(reviewSteps[name]));
  }).sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]));
  const next = approval.pendingApprover ?? waiting[release.state];

  async function evaluate() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const saved: RecordItem = await api(`projects/${project}/records/releases/${release.id}/commands`, { action: 'evaluate', revision: release.revision });
      toast.success('Evaluated: ' + saved.data.evaluation.readiness);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      void refreshAll();
    }
  }
  function start(name: string) {
    if (name === 'evaluate') return evaluate();
    setAction(name);
    dialog.current?.showModal();
  }
  const close = () => dialog.current?.close();
  const main = ['develop', 'test', 'evaluate', 'review', 'signoff', 'authorize', 'deploy', 'post-review', 'complete'];
  // The one step that moves this release forward now.
  const forward = offered.find(([n]) => main.includes(n) && n !== 'evaluate' && !blockedReason(n, approval, actor, build.data?.authorId))?.[0] ?? (approval.evaluation?.current ? '' : 'evaluate');
  const reasons = [...new Set(offered.map(([n]) => blockedReason(n, approval, actor, build.data?.authorId)).filter(Boolean))];

  return (
    <section className="panel card" aria-label="Next step">
      {next && <p><strong>Next step</strong> <span className="block">{next}</span></p>}
      {offered.length > 0 && (
        <div className="actionRow">
          {offered.map(([name]) => (
            <button
              key={name}
              className={name === forward ? 'primary' : ''}
              disabled={busy || !!blockedReason(name, approval, actor, build.data?.authorId)}
              aria-describedby={blockedReason(name, approval, actor, build.data?.authorId) ? 'blocked-reasons' : undefined}
              onClick={() => start(name)}
            >
              {label(name, d.baseline)}
            </button>
          ))}
        </div>
      )}
      {reasons.length > 0 && <p id="blocked-reasons" className="muted">{reasons.join(' ')}</p>}
      {!offered.length && next && <p className="muted">Your role has no action at this stage.</p>}
      {error && <p role="alert">{error}</p>}

      <dialog aria-labelledby="release-action" ref={dialog} onClose={() => setAction('')}>
        <div className="dialogHead"><small>{release.key} · {release.title}</small><button aria-label="Close dialog" onClick={close}><X size={16} /></button></div>
        <h2 id="release-action">{action && label(action, d.baseline)}</h2>
        {action === 'baseline' ? (
          <BaselineForm project={project} release={release} onDone={close} onCancel={close} />
        ) : action && (
          <>
            <p>{consequence[action]}</p>
            {demo && action === 'deploy' && <p className="notice">This is a fictional demo. No real deployment takes place.</p>}
            {decisions.includes(action) && (
              <dl className="context">
                <div><dt>Candidate build</dt><dd><Reference project={project} kind="builds" id={d.buildId} /></dd></div>
                <div><dt>Environment</dt><dd><Reference project={project} kind="environments" id={d.environmentId} /></dd></div>
                <div><dt>Baseline / readiness</dt><dd>{d.baseline} / {d.readiness}</dd></div>
              </dl>
            )}
            <ActionForm
              key={action}
              project={project}
              kind="releases"
              action={action}
              item={release}
              fields={offered.find(a => a[0] === action)?.[3] || []}
              submitLabel={label(action)}
              needsNotes={!['signoff', 'authorize'].includes(action)}
              // Binds the decision to the evaluation on screen: newer evidence makes the API refuse it.
              fixed={decisions.includes(action) ? { evaluationId: approval.evaluation?.id } : undefined}
              onDone={close}
              onCancel={close}
            />
          </>
        )}
      </dialog>
    </section>
  );
}
