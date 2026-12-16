export type Task = {
  id: string;
  title: string;
  status: 'needsAction' | 'completed';
  due?: string;
  updated: string;
  position?: string;
  parent?: string;
  /** Client-only: optimistic add awaiting its server id. */
  pending?: boolean;
};
export type TaskList = { id: string; title: string };

const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);

export function parseTask(raw: unknown): Task | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const id = str(r.id);
  if (!id) return null;
  if (r.status !== 'needsAction' && r.status !== 'completed') return null;
  const task: Task = { id, title: str(r.title) ?? '', status: r.status, updated: str(r.updated) ?? '' };
  const due = str(r.due);
  const position = str(r.position);
  const parent = str(r.parent);
  if (due) task.due = due;
  if (position) task.position = position;
  if (parent) task.parent = parent;
  return task;
}

export function parseTaskList(raw: unknown): TaskList | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const id = str(r.id);
  return id ? { id, title: str(r.title) ?? '' } : null;
}

/** Google positions are zero-padded numeric strings: shorter is smaller, then lexicographic. */
function comparePosition(a?: string, b?: string): number {
  if (a === b) return 0;
  if (a === undefined) return 1;
  if (b === undefined) return -1;
  return a.length - b.length || (a < b ? -1 : a > b ? 1 : 0);
}

export function sortTasks(tasks: readonly Task[]): Task[] {
  return [...tasks].sort((a, b) => comparePosition(a.position, b.position));
}
