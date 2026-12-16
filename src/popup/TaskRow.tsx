import { formatDue } from '../format';
import type { Task } from '../model';

export function TaskRow({ task, onToggle }: { task: Task; onToggle: (t: Task) => void }) {
  const done = task.status === 'completed';
  const due = task.due ? formatDue(task.due) : '';
  return (
    <li className={`gt-row${done ? ' is-done' : ''}`}>
      <label className="gt-row-label">
        <input
          type="checkbox"
          checked={done}
          disabled={task.pending}
          aria-busy={task.pending || undefined}
          onChange={() => onToggle(task)}
        />
        <span className="gt-row-title">{task.title || '(untitled)'}</span>
      </label>
      {due && <span className="gt-row-due">{due}</span>}
    </li>
  );
}
