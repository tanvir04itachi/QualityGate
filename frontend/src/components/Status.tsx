const tones: Record<string, string[]> = {
  good: ['Passed', 'Approved', 'Verified', 'Eligible', 'Published', 'Active', 'Available', 'Released', 'Completed', 'Authorized', 'Accepted', 'Closed'],
  bad: ['Failed', 'Critical', 'Blocked', 'Invalidated', 'Rejected', 'Rolled Back', 'P0'],
  warn: ['Needs Review', 'Deferred', 'Unknown', 'Skipped', 'Outdated', 'Outdated mapping', 'Unmapped', 'Quarantined', 'Stale', 'Major', 'Reopened', 'Ready for Retest', 'Partially accepted', 'QA Review', 'Release Review'],
  info: ['Draft', 'In Review', 'Testing', 'In Progress', 'In Development', 'Ready for QA', 'Imported', 'Mapped', 'Assigned', 'Fixed'],
};
const toneOf = Object.fromEntries(Object.entries(tones).flatMap(([tone, names]) => names.map(n => [n, tone])));

/** The label is always visible; colour only supports it. */
export function Badge({ text }: { text: string }) {
  return <span className={'badge ' + (toneOf[text] || 'neutral')}>{text}</span>;
}
