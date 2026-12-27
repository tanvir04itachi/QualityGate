/**
 * Lane D — database-bound gate evaluation against the independent oracles
 * O-01..O-14 (Test Strategy §7.2, testing/fixtures/oracles.csv) and SRS BR-11..BR-19, §6.5.
 *
 * Expected values are literal numbers taken from the oracle table, never derived from
 * application code. Each test builds its own fictional project in the disposable
 * qualitygate_test database and calls the real evaluate() inside a transaction.
 */
import { Item, PrismaClient } from '@prisma/client';
import { testClient } from './database';
import { many, Workspace } from './workspace';

type Report = Awaited<ReturnType<Workspace['evaluate']>>;
const gate = (report: Report, key: string) => {
  const found = report.gates.find(g => g.key === key);
  if (!found) throw new Error('Missing gate ' + key);
  return found;
};

let db: PrismaClient;
beforeAll(() => {
  db = testClient();
});
afterAll(() => db.$disconnect());

/** One approved requirement covered by one approved, linked case: design coverage 100%. */
async function covered(rules?: Parameters<typeof Workspace.create>[1]) {
  const w = await Workspace.create(db, rules);
  const requirement = await w.requirement();
  const testCase = await w.testCase();
  await w.link(testCase, requirement);
  return { w, requirement, testCase };
}

async function evaluateSlots(specs: Parameters<Workspace['slots']>[0], rules?: Parameters<typeof Workspace.create>[1]) {
  const { w, requirement, testCase } = await covered(rules);
  const release = await w.release([requirement], await w.slots(specs, testCase));
  return { w, report: await w.evaluate(release), requirement, testCase };
}

describe('happy path', () => {
  it('is Eligible when every protected and blocking gate passes', async () => {
    const { report } = await evaluateSlots(many([10, { state: 'Passed', mandatory: true }]));
    expect(report.readiness).toBe('Eligible');
    for (const key of ['PG-01', 'PG-02', 'PG-03', 'PG-04', 'QG-01', 'QG-02', 'QG-03', 'QG-04']) expect(gate(report, key).result).toBe('PASS');
  });
});

describe('O-01 mixed outcomes', () => {
  it('100 slots: 94 pass, 2 fail, 1 blocked, 1 not run, 2 approved optional skips', async () => {
    const { report } = await evaluateSlots(
      many(
        [94, { state: 'Passed' }],
        [2, { state: 'Failed' }],
        [1, { state: 'Blocked' }],
        [1, { state: 'Not Run' }],
        [2, { state: 'Skipped', skipApproved: true }],
      ),
    );
    expect(report.metrics).toMatchObject({ total: 100, passed: 94, skipped: 2, accounted: 99 });
    expect(report.metrics.completion).toBe(99);
    expect(gate(report, 'QG-01').result).toBe('FAIL');
    // 94 / 98 = 95.918367…% — displayed 95.92%, passes the 95% threshold on its own.
    expect(gate(report, 'QG-02').actual!.toFixed(2)).toBe('95.92');
    expect(gate(report, 'QG-02').result).toBe('PASS');
    expect(report.readiness).toBe('Blocked');
  });
});

describe('O-02 no eligible slots', () => {
  it('zero slots: pass rate and completion are N/A, PG-02 fails', async () => {
    const { report } = await evaluateSlots([]);
    expect(report.metrics.passRate).toBeNull();
    expect(report.metrics.completion).toBeNull();
    expect(gate(report, 'PG-02').result).toBe('FAIL');
    expect(gate(report, 'QG-01').result).toBe('UNKNOWN');
    expect(gate(report, 'QG-02').result).toBe('UNKNOWN');
    expect(report.readiness).toBe('Blocked');
  });

  it('three approved optional skips: completion 100%, pass rate N/A, PG-02 fails', async () => {
    const { report } = await evaluateSlots(many([3, { state: 'Skipped', skipApproved: true }]));
    expect(report.metrics.completion).toBe(100);
    expect(report.metrics.passRate).toBeNull();
    expect(gate(report, 'PG-02').result).toBe('FAIL');
    expect(gate(report, 'QG-02').result).toBe('UNKNOWN');
    expect(report.readiness).toBe('Blocked');
  });
});

describe('O-03 / O-04 optional skip approval', () => {
  it('O-03: unapproved optional skip keeps 90% completion and 90% pass rate', async () => {
    const { report } = await evaluateSlots(many([9, { state: 'Passed' }], [1, { state: 'Skipped', skipApproved: false }]));
    expect(report.metrics.completion).toBe(90);
    expect(report.metrics.passRate).toBe(90);
    expect(gate(report, 'QG-01').result).toBe('FAIL');
    expect(gate(report, 'QG-02').result).toBe('FAIL');
  });

  it('O-04: the same skip, once approved, gives 100% completion and 9/9 = 100% pass rate', async () => {
    const { report } = await evaluateSlots(many([9, { state: 'Passed' }], [1, { state: 'Skipped', skipApproved: true }]));
    expect(report.metrics.completion).toBe(100);
    expect(report.metrics.passRate).toBe(100);
    expect(gate(report, 'QG-01').result).toBe('PASS');
    expect(gate(report, 'QG-02').result).toBe('PASS');
  });
});

describe('O-05 mandatory skip', () => {
  it('never becomes acceptable, even if a skip-approved flag was forged on the slot', async () => {
    const { report } = await evaluateSlots(many([9, { state: 'Passed', mandatory: true }], [1, { state: 'Skipped', mandatory: true, skipApproved: true }]));
    expect(report.metrics.completion).toBe(90);
    expect(report.metrics.passRate).toBe(90);
    expect(gate(report, 'PG-03').result).toBe('FAIL');
    expect(report.readiness).toBe('Blocked');
  });
});

describe('O-06 raw threshold boundary at 95%', () => {
  it.each([
    [9499, 'FAIL'],
    [9500, 'PASS'],
    [9501, 'PASS'],
  ])('%i of 10,000 accepted passes → %s', async (passed, expected) => {
    const { report } = await evaluateSlots(many([passed, { state: 'Passed' }], [10000 - passed, { state: 'Failed' }]));
    expect(report.metrics.total).toBe(10000);
    expect(gate(report, 'QG-02').result).toBe(expected);
  }, 120000);
});

describe('O-07 rounded display never decides the gate', () => {
  it('1,899 / 1,999 = 94.9975…% displays as 95.00% but fails the 95% rule', async () => {
    const { report } = await evaluateSlots(many([1899, { state: 'Passed' }], [100, { state: 'Failed' }]));
    const passRate = gate(report, 'QG-02');
    expect(passRate.actual!.toFixed(2)).toBe('95.00');
    expect(passRate.actual!).toBeLessThan(95);
    expect(passRate.result).toBe('FAIL');
  }, 60000);
});

describe('O-08 requirement coverage', () => {
  it('5 approved requirements, 4 designed, 3 executed, 2 verified → 80 / 60 / 40%; a stale case version does not count', async () => {
    const w = await Workspace.create(db);
    const requirements: Item[] = [];
    const slots: string[] = [];
    const outcomes = ['Passed', 'Passed', 'Failed', 'Not Run'] as const;
    for (const outcome of outcomes) {
      const requirement = await w.requirement();
      const testCase = await w.testCase();
      await w.link(testCase, requirement);
      slots.push(...(await w.slots([{ state: outcome }], testCase)));
      requirements.push(requirement);
    }
    // Fifth requirement: linked and passed at case revision 1, but the case is now revision 2.
    const stale = await w.requirement();
    const revised = await w.testCase(2);
    await w.link(revised, stale, 1);
    slots.push(...(await w.slots([{ state: 'Passed', caseRevision: 1 }], revised)));
    requirements.push(stale);

    const report = await w.evaluate(await w.release(requirements, slots));
    expect(report.metrics.design).toBe(80);
    expect(report.metrics.execution).toBe(60);
    expect(report.metrics.verification).toBe(40);
    expect(gate(report, 'QG-04').result).toBe('FAIL');
    expect(report.rows.find(r => r.id === stale.id)).toMatchObject({ design: false, executed: false, verified: false, status: 'Stale' });
  });
});

describe('O-09 retest and candidate binding', () => {
  it('a slot recorded on another candidate build cannot count toward the current baseline', async () => {
    const { w, requirement, testCase } = await covered();
    const rc1 = await w.item('builds', 'BLD', 'Available', { environmentId: w.environment.id });
    const slots = [...(await w.slots([{ state: 'Passed', buildId: rc1.id }], testCase)), ...(await w.slots([{ state: 'Not Run' }], testCase))];
    const report = await w.evaluate(await w.release([requirement], slots));
    expect(gate(report, 'PG-02').result).toBe('FAIL');
    expect(report.readiness).toBe('Blocked');
  });

  it('an explicit retest (In Progress) supersedes the earlier current pass', async () => {
    const { report } = await evaluateSlots(many([9, { state: 'Passed' }], [1, { state: 'In Progress' }]));
    expect(report.metrics.completion).toBe(90);
    expect(report.metrics.passRate).toBe(90);
    expect(gate(report, 'QG-01').result).toBe('FAIL');
  });
});

describe('O-10 / O-12 defect gates', () => {
  it.each(['New', 'Assigned', 'Fixed', 'Ready for Retest', 'Reopened', 'Deferred'])(
    'O-10: one Critical defect in state %s blocks even when every slot passes',
    async state => {
      const { w, requirement, testCase } = await covered();
      const slots = await w.slots(many([5, { state: 'Passed', mandatory: true }]), testCase);
      await w.defect(state, 'Critical', 'P0');
      const report = await w.evaluate(await w.release([requirement], slots));
      expect(report.metrics.passRate).toBe(100);
      expect(gate(report, 'PG-04')).toMatchObject({ actual: 1, result: 'FAIL' });
      expect(report.readiness).toBe('Blocked');
    },
  );

  it.each(['Verified', 'Closed', 'Rejected', 'Duplicate'])('a Critical defect in resolved state %s no longer blocks', async state => {
    const { w, requirement, testCase } = await covered();
    const slots = await w.slots(many([5, { state: 'Passed', mandatory: true }]), testCase);
    await w.defect(state, 'Critical', 'P0');
    const report = await w.evaluate(await w.release([requirement], slots));
    expect(gate(report, 'PG-04')).toMatchObject({ actual: 0, result: 'PASS' });
  });

  it('BR-11: an unresolved Critical defect on another build is still conservatively relevant', async () => {
    const { w, requirement, testCase } = await covered();
    const slots = await w.slots([{ state: 'Passed' }], testCase);
    await w.defect('Assigned', 'Critical', 'P0', { buildId: (await w.item('builds', 'BLD', 'Registered')).id });
    const report = await w.evaluate(await w.release([requirement], slots));
    expect(gate(report, 'PG-04').result).toBe('FAIL');
  });

  it.each([
    [1, 'PASS'],
    [2, 'PASS'],
    [3, 'FAIL'],
  ])('O-12: %i open relevant P0/P1 defects against the <= 2 rule → %s', async (count, expected) => {
    const { w, requirement, testCase } = await covered();
    const slots = await w.slots([{ state: 'Passed' }], testCase);
    for (let i = 0; i < count; i++) await w.defect('Assigned', 'Major', i % 2 ? 'P0' : 'P1');
    const report = await w.evaluate(await w.release([requirement], slots));
    expect(gate(report, 'QG-03')).toMatchObject({ actual: count, result: expected });
    expect(gate(report, 'PG-04').result).toBe('PASS');
  });
});

describe('O-11 duplicates do not inflate counts', () => {
  it('a Critical duplicate of an open canonical Critical ticket is counted once', async () => {
    const { w, requirement, testCase } = await covered();
    const slots = await w.slots([{ state: 'Passed' }], testCase);
    const canonical = await w.defect('Assigned', 'Critical', 'P0');
    await w.defect('Duplicate', 'Critical', 'P0', { canonicalId: canonical.id });
    const report = await w.evaluate(await w.release([requirement], slots));
    expect(gate(report, 'PG-04').actual).toBe(1);
    expect(report.metrics.total).toBe(1);
  });
});

describe('O-13 required category with no slots', () => {
  it('a configured regression gate with zero regression slots is UNKNOWN and blocks', async () => {
    const { report } = await evaluateSlots(many([5, { state: 'Passed', category: 'Smoke' }]), {
      passRate: 95,
      completion: 100,
      design: 100,
      high: 2,
      smoke: 100,
      regression: 98,
    });
    expect(gate(report, 'QG-05').result).toBe('PASS');
    expect(gate(report, 'QG-06')).toMatchObject({ actual: null, result: 'UNKNOWN' });
    expect(report.readiness).toBe('Blocked');
  });
});

describe('O-14 scope changed after testing', () => {
  it('a requirement revised after all tests passed makes the RTM row Stale and fails PG-02', async () => {
    const w = await Workspace.create(db);
    const requirement = await w.requirement('Approved', 2);
    const testCase = await w.testCase();
    await w.link(testCase, requirement, 1, 1);
    const slots = await w.slots(many([3, { state: 'Passed', mandatory: true }]), testCase);
    // Baseline froze requirement revision 1; the requirement has since been revised to 2.
    const report = await w.evaluate(await w.release([requirement], slots, [1]));
    expect(report.rows[0]).toMatchObject({ current: false, status: 'Stale', design: false });
    expect(gate(report, 'PG-02').result).toBe('FAIL');
    expect(report.readiness).toBe('Blocked');
  });

  it('a case revised after its slot was frozen no longer counts for design coverage', async () => {
    const w = await Workspace.create(db);
    const requirement = await w.requirement();
    const testCase = await w.testCase(2);
    await w.link(testCase, requirement, 1);
    const slots = await w.slots([{ state: 'Passed', caseRevision: 1 }], testCase);
    const report = await w.evaluate(await w.release([requirement], slots));
    expect(report.metrics.design).toBe(0);
    expect(gate(report, 'PG-02').result).toBe('FAIL');
  });
});

describe('BR-19 rule groups and advisory gates', () => {
  it('a blocking group that evaluates UNKNOWN blocks readiness', async () => {
    const { report } = await evaluateSlots(many([5, { state: 'Passed' }]), {
      passRate: 95,
      completion: 100,
      design: 100,
      high: 2,
      blockingGroup: { operator: 'AND', rules: [{ metric: 'automation', operator: '>=', threshold: 95, label: 'Automation' }] },
    });
    expect(gate(report, 'blockingGroup').result).toBe('UNKNOWN');
    expect(report.readiness).toBe('Blocked');
  });

  it('an OR blocking group passes when one branch passes and another is UNKNOWN', async () => {
    const { report } = await evaluateSlots(many([5, { state: 'Passed' }]), {
      passRate: 95,
      completion: 100,
      design: 100,
      high: 2,
      blockingGroup: {
        operator: 'OR',
        rules: [
          { metric: 'automation', operator: '>=', threshold: 95, label: 'Automation' },
          { metric: 'passRate', operator: '>=', threshold: 95, label: 'Pass rate' },
        ],
      },
    });
    expect(gate(report, 'blockingGroup').result).toBe('PASS');
    expect(report.readiness).toBe('Eligible');
  });

  it('a failing advisory group is reported but does not block', async () => {
    const { report } = await evaluateSlots(many([5, { state: 'Passed' }]), {
      passRate: 95,
      completion: 100,
      design: 100,
      high: 2,
      advisoryGroup: { operator: 'AND', rules: [{ metric: 'openHigh', operator: '<', threshold: 0, label: 'Impossible' }] },
    });
    expect(gate(report, 'advisoryGroup')).toMatchObject({ result: 'FAIL', advisory: true });
    expect(report.readiness).toBe('Eligible');
  });

  it('PG-01 fails once the baseline policy has been superseded', async () => {
    const { w, requirement, testCase } = await covered();
    const slots = await w.slots([{ state: 'Passed' }], testCase);
    const release = await w.release([requirement], slots);
    await db.item.update({ where: { id: w.policy.id }, data: { state: 'Superseded' } });
    const report = await w.evaluate(release);
    expect(gate(report, 'PG-01').result).toBe('FAIL');
    expect(report.readiness).toBe('Blocked');
  });
});
