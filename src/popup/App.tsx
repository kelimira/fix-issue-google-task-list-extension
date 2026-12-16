import { useCallback, useEffect, useState } from 'react';
import { FacetRow, FilterBar, Pane, Pill, SectionCard } from '@elastio/pursuit-ui';
import { getToken, signOut } from '../auth';
import { isConfigured } from '../config';
import { AddTaskForm } from './AddTaskForm';
import { SignIn } from './SignIn';
import { Empty, ErrorState, Loading } from './states';
import { TaskRow } from './TaskRow';
import { useTasks } from './useTasks';
import { MAX_ITEMS } from '../api';

type Auth = 'checking' | 'out' | 'in';

export function App() {
  const [auth, setAuth] = useState<Auth>('checking');
  const [notice, setNotice] = useState<string>();

  useEffect(() => {
    if (!isConfigured()) return setAuth('out');
    getToken(false).then(
      () => setAuth('in'),
      () => setAuth('out'),
    );
  }, []);

  const lost = useCallback(() => {
    setNotice('Your session expired. Sign in again.');
    setAuth('out');
  }, []);

  if (auth === 'checking') return <Loading />;
  if (auth === 'out') return <SignIn notice={notice} onSignedIn={() => { setNotice(undefined); setAuth('in'); }} />;
  return (
    <TaskView
      onAuthLost={lost}
      onSignOut={async () => {
        await signOut();
        setNotice(undefined);
        setAuth('out');
      }}
    />
  );
}

function TaskView({ onAuthLost, onSignOut }: { onAuthLost: () => void; onSignOut: () => void }) {
  const t = useTasks(onAuthLost);
  const [collapsed, setCollapsed] = useState(true);
  const open = t.tasks.filter((x) => x.status === 'needsAction').length;
  const listTitle = t.lists.find((l) => l.id === t.listId)?.title ?? 'Tasks';

  const body = () => {
    if (t.status === 'loading') return <Loading />;
    if (t.status === 'error') return <ErrorState message={t.error ?? 'Something went wrong'} offline={t.offline} onRetry={t.reload} />;
    if (t.lists.length === 0) return <Empty message="No task lists on this account" />;
    return (
      <>
        {t.tasks.length === 0 ? (
          <Empty message="No tasks here yet" />
        ) : (
          <ul className="gt-list">
            {t.tasks.map((task) => (
              <TaskRow key={task.id} task={task} onToggle={t.toggle} />
            ))}
          </ul>
        )}
        {t.truncated && <Pill tone="warning">{`Showing first ${MAX_ITEMS}`}</Pill>}
      </>
    );
  };

  return (
    <SectionCard
      title="Google Tasks"
      subtitle={<Pill size="sm">{`${open} open`}</Pill>}
      actions={
        <button type="button" className="gt-btn" onClick={onSignOut}>
          Sign out
        </button>
      }
      stack
    >
      <FilterBar
        collapsed={collapsed}
        onCollapsedChange={setCollapsed}
        activeChips={
          t.showCompleted
            ? [{ key: 'completed', label: 'Completed shown', onRemove: () => void t.setShowCompleted(false) }]
            : []
        }
      >
        <FacetRow label="List">
          <select
            aria-label="Task list"
            value={t.listId ?? ''}
            disabled={t.lists.length === 0}
            onChange={(e) => void t.selectList(e.target.value)}
          >
            {t.lists.map((l) => (
              <option key={l.id} value={l.id}>
                {l.title}
              </option>
            ))}
          </select>
        </FacetRow>
        <FacetRow label="Completed">
          <label>
            <input type="checkbox" checked={t.showCompleted} onChange={(e) => void t.setShowCompleted(e.target.checked)} /> Show completed
          </label>
        </FacetRow>
      </FilterBar>
      <Pane title={listTitle}>{body()}</Pane>
      <div aria-live="polite" className="gt-live">
        {t.status === 'ready' && t.error && <Pill tone="danger">{t.error}</Pill>}
      </div>
      {t.status === 'ready' && t.lists.length > 0 && <AddTaskForm onAdd={t.add} />}
    </SectionCard>
  );
}
