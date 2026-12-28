import { createHash } from 'node:crypto';
import { assess, decide, percent, readGroup, Rational } from './policy';
import { Item, Link } from '@prisma/client';
import { ConflictException } from '@nestjs/common';
import { Tx } from '../common/db';
import { deployedTo } from './deployments';
export type Fields = Record<string, any>;
export const fields = (item: Item) => item.data as Fields;
/** BR-18: unresolved unless Verified, Closed, validly Rejected or validly Duplicate. */
export const activeDefect = (item: Item) => !['Closed', 'Verified', 'Rejected', 'Duplicate'].includes(item.state);
export const ratio = (numerator: number, denominator: number) => (denominator ? (100 * numerator) / denominator : null);
export function computeSlots(slots: Item[]) {
  const count = (fn: (s: Item) => boolean) => slots.filter(fn).length;
  const passed = count(s => s.state === 'Passed');
  const skipped = count(s => s.state === 'Skipped' && !fields(s).mandatory && fields(s).skipApproved === true);
  const accounted = count(s => ['Passed', 'Blocked', 'Failed'].includes(s.state)) + skipped;
  return { total: slots.length, passed, skipped, accounted, completion: ratio(accounted, slots.length), passRate: ratio(passed, slots.length - skipped) };
}

/** Canonical evidence identity: any material change produces a different fingerprint (§6.6). */
function fingerprintOf(parts: unknown) {
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex');
}

const approvedSkip = (s: Item) => s.state === 'Skipped' && !fields(s).mandatory && fields(s).skipApproved === true;

export async function evaluate(tx: Tx, release: Item) {
  const d = fields(release),
    p = release.projectId;
  if (!d.baseline) throw new ConflictException('Freeze a baseline first.');
  const scope = await tx.item.findMany({ where: { projectId: p, id: { in: [...d.slots, ...d.requirements.map((r: Fields) => r.id), d.policyId, d.buildId, d.environmentId] } } });
  const index = new Map(scope.map(i => [i.id, i]));
  const build = index.get(d.buildId),
    policy = index.get(d.policyId),
    env = index.get(d.environmentId);
  const rules = policy ? fields(policy) : {};
  const scopedSlots = scope.filter(i => i.kind === 'slots').sort((a, b) => a.id.localeCompare(b.id));
  const requirementIds = d.requirements.map((r: Fields) => r.id) as string[];
  const links: Link[] = await tx.link.findMany({ where: { projectId: p, targetId: { in: requirementIds }, removedAt: null } });
  const caseIds = [...new Set([...scopedSlots.map(s => fields(s).caseId as string), ...links.map(l => l.sourceId)])];
  const cases = await tx.item.findMany({ where: { projectId: p, kind: 'cases', id: { in: caseIds } } });
  const casesById = new Map(cases.map(c => [c.id, c]));
  const currentCase = (s: Item) => {
    const c = casesById.get(fields(s).caseId);
    return c?.state === 'Approved' && c.revision === fields(s).caseRevision;
  };
  // Indexed once: large baselines (thousands of slots) must not be rescanned per requirement (NFR-06).
  const group = <T>(list: T[], key: (x: T) => string) => {
    const map = new Map<string, T[]>();
    for (const x of list) {
      const found = map.get(key(x));
      if (found) found.push(x);
      else map.set(key(x), [x]);
    }
    return map;
  };
  const slotsByCase = group(scopedSlots, s => fields(s).caseId as string);
  const linksByRequirement = group(links, l => l.targetId);
  const position = new Map(scopedSlots.map((s, i) => [s.id, i]));
  const scopedRevisions = new Set((d.requirements as Fields[]).map(r => r.id + '|' + r.revision));
  const tracedCases = new Set(links.filter(l => scopedRevisions.has(l.targetId + '|' + l.targetRevision)).map(l => l.sourceId + '|' + l.sourceRevision));
  const projectDefects = await tx.item.findMany({ where: { projectId: p, kind: 'defects' }, orderBy: { id: 'asc' } });
  // BR-11 (MVP, conservative): every project Critical defect is relevant, plus those of this candidate or release.
  const relevantDefects = projectDefects.filter(i => fields(i).severity === 'Critical' || fields(i).buildId === d.buildId || fields(i).releaseId === release.id);
  const rows = (d.requirements as Fields[]).map(r => {
    const reqLinks = linksByRequirement.get(r.id) || [];
    const req = index.get(r.id);
    const current = req?.state === 'Approved' && req.revision === r.revision;
    const linked = !current
      ? []
      : reqLinks
          .filter(l => l.targetRevision === r.revision)
          .flatMap(l => (slotsByCase.get(l.sourceId) || []).filter(s => currentCase(s) && fields(s).caseRevision === l.sourceRevision))
          .sort((a, b) => position.get(a.id)! - position.get(b.id)!);
    // FR-09-03: a scoped link that exists but points at a superseded requirement or case revision is Stale, not Uncovered.
    const staleLink = reqLinks.some(l => {
      const c = casesById.get(l.sourceId);
      const slotsOfCase = slotsByCase.get(l.sourceId) || [];
      return l.targetRevision !== r.revision || !c || c.state !== 'Approved' || c.revision !== l.sourceRevision || slotsOfCase.some(s => fields(s).caseRevision !== c.revision);
    });
    const passed = linked.some(s => s.state === 'Passed'),
      verified = passed && linked.every(s => s.state === 'Passed' || approvedSkip(s));
    const status = !current
      ? 'Stale'
      : !linked.length
        ? staleLink
          ? 'Stale'
          : 'Uncovered'
        : linked.some(s => s.state === 'Failed')
          ? 'Failed'
          : linked.some(s => s.state === 'Blocked')
            ? 'Blocked'
            : verified
              ? 'Passed'
              : linked.every(s => ['In Progress', 'Not Run'].includes(s.state))
                ? 'Untested'
                : 'Incomplete';
    return {
      id: r.id,
      title: req?.title,
      key: req?.key,
      revision: r.revision,
      current,
      design: linked.length > 0,
      executed: linked.some(s => ['Passed', 'Failed', 'Blocked'].includes(s.state)),
      verified,
      status,
      cases: [...new Set(linked.map(s => fields(s).caseId as string))].map(id => ({ id, key: casesById.get(id)?.key, revision: casesById.get(id)?.revision })),
      slots: linked.map(s => ({ id: s.id, key: s.key, state: s.state })),
      // FR-09-01: resolved defects stay in the chain; only unresolved ones count in the gates.
      defects: relevantDefects.filter(x => fields(x).requirementId === r.id).map(x => ({ id: x.id, key: x.key, state: x.state, severity: fields(x).severity, unresolved: activeDefect(x) })),
    };
  });
  const metrics = computeSlots(scopedSlots);
  const relevant = relevantDefects.filter(activeDefect);
  const designed = rows.filter(r => r.design).length,
    executed = rows.filter(r => r.executed).length,
    verifiedCount = rows.filter(r => r.verified).length;
  const design = ratio(designed, rows.length);
  const critical = relevant.filter(i => fields(i).severity === 'Critical').length,
    high = relevant.filter(i => ['P0', 'P1'].includes(fields(i).priority)).length;
  const gates: { key: string; label: string; actual: number | null; threshold: number; result: string; advisory?: boolean; numerator?: number; denominator?: number }[] = [];
  function gate(key: string, label: string, value: number | null, threshold: number, op: 'min' | 'max' = 'min') {
    gates.push({ key, label, actual: value, threshold, result: value === null ? 'UNKNOWN' : (op === 'min' ? value >= threshold : value <= threshold) ? 'PASS' : 'FAIL' });
  }
  gate(
    'PG-01',
    'Candidate, environment and policy current',
    Number(deployedTo(build, env?.id) && env?.state === 'Active' && policy?.state === 'Published' && policy.revision === d.policyRevision),
    1,
  );
  gate(
    'PG-02',
    'Current scope and eligible slots',
    Number(
      rows.length > 0 &&
        rows.every(r => r.current) &&
        metrics.total > metrics.skipped &&
        scopedSlots.every(
          s =>
            currentCase(s) &&
            fields(s).buildId === d.buildId &&
            fields(s).environmentId === d.environmentId &&
            (!fields(s).mandatory || tracedCases.has(fields(s).caseId + '|' + fields(s).caseRevision)),
        ),
    ),
    1,
  );
  gate('PG-03', 'All mandatory slots passed', Number(scopedSlots.every(s => !fields(s).mandatory || s.state === 'Passed')), 1);
  gate('PG-04', 'Unresolved critical defects', critical, 0, 'max');
  gate('QG-01', 'Execution completion (%)', metrics.completion, rules.completion ?? 100);
  gate('QG-02', 'Pass rate (%)', metrics.passRate, rules.passRate ?? 95);
  gate('QG-03', 'Open high-priority defects', high, rules.high ?? 2, 'max');
  gate('QG-04', 'Design coverage (%)', design, rules.design ?? 100);
  const category = (name: string) => {
    const s = computeSlots(scopedSlots.filter(i => fields(i).category === name));
    return percent(s.passed, s.total - s.skipped);
  };
  const values = {
    completion: percent(metrics.accounted, metrics.total),
    passRate: percent(metrics.passed, metrics.total - metrics.skipped),
    design: percent(designed, rows.length),
    verification: percent(verifiedCount, rows.length),
    openHigh: { n: high, d: 1 },
    smoke: category('Smoke'),
    regression: category('Regression'),
    automation: category('Automation'),
  };
  const fractions: Record<string, [number, number]> = {
    'QG-01': [metrics.accounted, metrics.total],
    'QG-02': [metrics.passed, metrics.total - metrics.skipped],
    'QG-04': [designed, rows.length],
  };
  for (const [key, r] of [
    ['QG-01', values.completion],
    ['QG-02', values.passRate],
    ['QG-04', values.design],
  ] as const) {
    const g = gates.find(g => g.key === key)!;
    g.result = decide(r, g.threshold, '>=');
    [g.numerator, g.denominator] = fractions[key];
  }
  const addRatio = (key: string, label: string, v: Rational, threshold: number, advisory = false) =>
    gates.push({ key, label, actual: v.d ? v.n / v.d : null, threshold, result: decide(v, threshold, '>='), advisory, numerator: v.n / 100, denominator: v.d });
  for (const [key, metric] of [
    ['QG-05', 'smoke'],
    ['QG-06', 'regression'],
    ['QG-07', 'automation'],
  ] as const)
    if (rules[metric] !== undefined) addRatio(key, metric + ' pass rate (%)', values[metric], rules[metric]);
  addRatio('QG-08', 'Requirement verification coverage (%)', values.verification, 100, true);
  for (const field of ['blockingGroup', 'advisoryGroup'])
    if (rules[field] !== undefined) {
      const result = assess(readGroup(rules[field]), values);
      gates.push({
        key: field,
        label: field === 'blockingGroup' ? 'Policy blocking group' : 'Policy advisory group',
        actual: result === 'UNKNOWN' ? null : Number(result === 'PASS'),
        threshold: 1,
        result,
        advisory: field === 'advisoryGroup',
      });
    }
  const fingerprint = fingerprintOf({
    baseline: d.baseline,
    build: build && [build.id, build.revision, build.state],
    environment: env && [env.id, env.revision, env.state],
    policy: policy && [policy.id, policy.revision, policy.state],
    requirements: requirementIds.map(id => {
      const r = index.get(id);
      return r && [r.id, r.revision, r.state];
    }),
    slots: scopedSlots.map(s => [s.id, s.revision, s.state]),
    cases: cases.map(c => [c.id, c.revision, c.state]).sort(),
    links: links.map(l => [l.sourceId, l.sourceRevision, l.targetId, l.targetRevision]).sort(),
    defects: relevant.map(x => [x.id, x.revision, x.state]),
  });
  return {
    // FR-16-05: outcome counts and relevant defects travel with the immutable snapshot.
    defects: relevant.map(x => ({ id: x.id, key: x.key, state: x.state, severity: fields(x).severity, priority: fields(x).priority })),
    readiness: gates.every(g => g.advisory || g.result === 'PASS') ? 'Eligible' : 'Blocked',
    fingerprint,
    gates,
    metrics: {
      ...metrics,
      outcomes: Object.fromEntries(['Passed', 'Failed', 'Blocked', 'Skipped', 'In Progress', 'Not Run'].map(o => [o, scopedSlots.filter(s => s.state === o).length])),
      design,
      execution: ratio(executed, rows.length),
      verification: ratio(verifiedCount, rows.length),
      critical,
      high,
      coverage: { requirements: rows.length, designed, executed, verified: verifiedCount },
    },
    rows,
  };
}
