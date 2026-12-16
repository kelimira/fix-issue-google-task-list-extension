const fmt = new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', dateStyle: 'medium' });

/** Due dates are RFC 3339 UTC midnight; show the UTC calendar day in every zone. */
export function formatDue(due: string): string {
  const d = new Date(`${due.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? '' : fmt.format(d);
}
