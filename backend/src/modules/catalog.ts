import { runForm } from './imports';
import { z } from 'zod';
import { note, title, uuid } from '../common/validation';
export const contentRoles = ['PM', 'DEV', 'QA', 'AE', 'QL', 'RM', 'ST', 'AU'];
export const allRoles = [...contentRoles, 'OA', 'PA'];
const details = { notes: note.optional() };
const design = { ...details, priority: z.enum(['P0', 'P1', 'P2', 'P3']).default('P2') };
/** FR-10-01: an address with a user name or password would publish a credential to every project member. */
const withoutCredentials = (value: string) => URL.canParse(value) && !new URL(value).username && !new URL(value).password;
const ids = (max: number) => z.array(uuid).max(max);
/** FR-06-02: ordered steps, either one text block or a list of action/expected pairs. */
const steps = z.union([note, z.array(z.strictObject({ action: note, expected: note.optional() })).min(1).max(100)]);
export const caseTypes = ['Functional', 'Smoke', 'Regression', 'Integration', 'UAT', 'Nonfunctional', 'Exploratory'] as const;
export const rootCauses = ['Requirements', 'Design', 'Code', 'Configuration', 'Data', 'Environment', 'Test', 'Other'] as const;
export const kinds = {
  modules: { prefix: 'MOD', state: 'Active', roles: ['PM'], form: z.strictObject({ ...details, dependsOn: ids(50).optional() }) },
  milestones: { prefix: 'MS', state: 'Planned', roles: ['PM'], form: z.strictObject({ ...details, date: z.iso.date(), releaseId: uuid.optional() }) },
  suites: { prefix: 'SUITE', state: 'Active', roles: ['QA', 'AE', 'QL'], form: z.strictObject({ ...details, parentId: uuid.optional(), moduleId: uuid.optional() }) },
  requirements: {
    prefix: 'REQ',
    state: 'Draft',
    roles: ['PM'],
    form: z.strictObject({
      ...design,
      description: note.optional(),
      acceptance: note,
      type: z.enum(['Functional', 'Nonfunctional']).default('Functional'),
      moduleId: uuid.optional(),
      ownerId: uuid.optional(),
      dependsOn: ids(50).optional(),
    }),
  },
  plans: {
    prefix: 'PLAN',
    state: 'Draft',
    roles: ['PM', 'QL'],
    form: z.strictObject({
      ...details,
      objective: note,
      inScope: note.optional(),
      outScope: note.optional(),
      testTypes: note.optional(),
      entry: note.optional(),
      exit: note.optional(),
      startDate: z.iso.date().optional(),
      endDate: z.iso.date().optional(),
      environmentId: uuid.optional(),
      ownerId: uuid.optional(),
      requirements: ids(500).optional(),
      modules: ids(100).optional(),
      likelihood: z.number().int().min(1).max(5).optional(),
      impact: z.number().int().min(1).max(5).optional(),
      mitigation: note.optional(),
      testers: ids(100).optional(),
    }),
  },
  steps: { prefix: 'STEP', state: 'Active', roles: ['QA', 'AE', 'QL'], form: z.strictObject({ ...details, steps }) },
  fields: {
    prefix: 'FLD',
    state: 'Active',
    roles: ['QL', 'PM'],
    form: z.strictObject({
      ...details,
      name: z.string().regex(/^[a-z][a-z0-9_]{1,39}$/),
      type: z.enum(['text', 'number', 'boolean', 'choice']),
      options: z.array(title).max(50).optional(),
      required: z.boolean().default(false),
    }),
  },
  cases: {
    prefix: 'TC',
    state: 'Draft',
    roles: ['QA', 'AE', 'QL'],
    form: z.strictObject({
      ...design,
      scenario: note.optional(),
      type: z.enum(caseTypes).default('Functional'),
      steps,
      expected: note,
      moduleId: uuid.optional(),
      suiteId: uuid.optional(),
      preconditions: note.optional(),
      testData: note.optional(),
      tags: z.string().max(400).optional(),
      mandatory: z.boolean().default(false),
      datasets: z.array(title).max(50).optional(),
      sharedSteps: ids(20).optional(),
      custom: z.record(z.string().max(40), z.union([z.string().max(400), z.number().finite(), z.boolean()])).optional(),
    }),
  },
  environments: { prefix: 'ENV', state: 'Active', roles: ['PM', 'RM'], form: z.strictObject({ ...details, type: title.default('QA'), url: z.url({ protocol: /^https$/ }).max(500).refine(withoutCredentials, 'Remove the user name and password from the address.').optional() }) },
  builds: {
    prefix: 'BLD',
    state: 'Registered',
    roles: ['DEV'],
    form: z.strictObject({ ...details, reference: title.optional(), branch: title.optional(), commit: z.string().regex(/^[0-9a-f]{7,40}$/).optional(), artifact: title.optional() }),
  },
  cycles: {
    prefix: 'CYC',
    state: 'Draft',
    roles: ['QL'],
    form: z.strictObject({ ...details, planId: uuid, buildId: uuid, environmentId: uuid, type: z.enum(['Smoke', 'Functional', 'Regression', 'UAT', 'Release Candidate', 'Hotfix', 'Custom']).default('Functional') }),
  },
  slots: {
    prefix: 'SLOT',
    state: 'Not Run',
    roles: ['QL'],
    form: z.strictObject({ caseId: uuid, cycleId: uuid, assigneeId: uuid, dataset: title.default('default'), category: z.enum(['Functional', 'Smoke', 'Regression', 'Automation']), mandatory: z.boolean() }),
  },
  defects: {
    prefix: 'BUG',
    state: 'New',
    roles: ['PM', 'DEV', 'QA', 'AE', 'QL'],
    form: z.strictObject({
      notes: note,
      severity: z.enum(['Critical', 'Major', 'Minor', 'Trivial']),
      priority: z.enum(['P0', 'P1', 'P2', 'P3']),
      buildId: uuid,
      environmentId: uuid.optional(),
      moduleId: uuid.optional(),
      steps: note.optional(),
      preconditions: note.optional(),
      expected: note.optional(),
      actual: note.optional(),
      requirementId: uuid.optional(),
      releaseId: uuid.optional(),
      slotId: uuid.optional(),
      rootCause: z.enum(rootCauses).optional(),
    }),
  },
  releases: {
    prefix: 'REL',
    state: 'Draft',
    roles: ['PM', 'RM'],
    form: z.strictObject({ ...details, version: z.string().regex(/^[0-9A-Za-z][0-9A-Za-z._-]{0,39}$/).optional(), targetDate: z.iso.date().optional(), ownerId: uuid.optional(), requirements: ids(500).optional() }),
  },
  policies: {
    prefix: 'POL',
    state: 'Draft',
    roles: ['QL'],
    form: z.strictObject({
      notes: note.optional(),
      passRate: z.number().min(0).max(100),
      completion: z.number().min(0).max(100),
      design: z.number().min(0).max(100),
      high: z.number().int().nonnegative(),
      blockingGroup: z.unknown().optional(),
      advisoryGroup: z.unknown().optional(),
      smoke: z.number().min(0).max(100).optional(),
      regression: z.number().min(0).max(100).optional(),
      automation: z.number().min(0).max(100).optional(),
    }),
  },
  automation: { prefix: 'RUN', state: 'Imported', roles: ['AE', 'QL'], form: runForm },
  mappings: { prefix: 'MAP', state: 'Active', roles: ['AE', 'QL'], form: z.strictObject({ ...details, externalName: title, provider: title.default('local'), caseId: uuid }) },
  delegations: {
    prefix: 'DLG',
    state: 'Active',
    roles: ['QL', 'RM'],
    form: z.strictObject({ notes: note, delegateId: uuid, role: z.enum(['QL', 'RM']), expiresAt: z.iso.datetime({ offset: true }) }),
  },
  regressions: { prefix: 'REG', state: 'Included', roles: ['QA', 'QL'], form: z.strictObject({ caseId: uuid, decision: z.enum(['include', 'exclude']), notes: note, reasons: z.array(note).max(20).optional() }) },
  comments: { prefix: 'COM', state: 'Posted', roles: ['PM', 'DEV', 'QA', 'AE', 'QL', 'RM'], form: z.strictObject({ targetId: uuid, notes: note, mentions: ids(20).optional() }) },
} as const;
export type Kind = keyof typeof kinds;
/** Kinds whose items may be the target of a comment (FR-17-03). */
export const commentTargets = ['requirements', 'cases', 'defects', 'releases', 'plans', 'cycles', 'slots'];
export const newItem = z.strictObject({ title, data: z.record(z.string(), z.unknown()).default({}) });
export const command = z.strictObject({
  severity: z.enum(['Critical', 'Major', 'Minor', 'Trivial']).optional(),
  priority: z.enum(['P0', 'P1', 'P2', 'P3']).optional(),
  rootCause: z.enum(rootCauses).optional(),
  duplicateId: uuid.optional(),
  defectId: uuid.optional(),
  releaseId: uuid.optional(),
  parentId: uuid.optional(),
  evaluationId: uuid.optional(),
  reviewDate: z.iso.date().optional(),
  externalName: title.optional(),
  action: title,
  revision: z.number().int().positive(),
  notes: note.optional(),
  assigneeId: uuid.optional(),
  buildId: uuid.optional(),
  environmentId: uuid.optional(),
  policyId: uuid.optional(),
  caseId: uuid.optional(),
  requirementId: uuid.optional(),
  slotId: uuid.optional(),
  requirements: z.array(uuid).min(1).max(500).optional(),
  slots: z.array(uuid).min(1).max(5000).optional(),
  outcome: z.enum(['Passed', 'Failed', 'Blocked', 'Skipped']).optional(),
  title: title.optional(),
  data: z.record(z.string(), z.unknown()).optional(),
});
export type Command = z.infer<typeof command>;
