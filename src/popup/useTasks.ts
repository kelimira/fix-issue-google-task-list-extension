import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, createTask, listTaskLists, listTasks, setCompleted } from '../api';
import { sortTasks, type Task, type TaskList } from '../model';
import { getPrefs, setPrefs } from '../storage';

export type Status = 'loading' | 'ready' | 'error';

export type TasksState = {
  status: Status;
  error: string | null;
  lists: TaskList[];
  listId: string | null;
  tasks: Task[];
  truncated: boolean;
  showCompleted: boolean;
  offline: boolean;
};

const initial: TasksState = {
  status: 'loading',
  error: null,
  lists: [],
  listId: null,
  tasks: [],
  truncated: false,
  showCompleted: false,
  offline: false,
};

const messageFor = (e: unknown): string => (e instanceof Error ? e.message : 'Something went wrong');
const isOffline = (e: unknown): boolean => e instanceof ApiError && (e.kind === 'network' || e.kind === 'timeout');
const settle = <T,>(p: Promise<T>) =>
  p.then(
    (value) => ({ ok: true as const, value }),
    (error: unknown) => ({ ok: false as const, error }),
  );

export function useTasks(onAuthLost: () => void) {
  const [state, setState] = useState<TasksState>(initial);
  const seq = useRef(0);
  const inflight = useRef(new Set<string>());
  const tempId = useRef(0);
  const live = useRef(state);
  live.current = state;
  const authLost = useRef(onAuthLost);
  authLost.current = onAuthLost;

  const patch = useCallback((p: Partial<TasksState>) => setState((s) => ({ ...s, ...p })), []);

  const fail = useCallback(
    (e: unknown): string | null => {
      if (e instanceof ApiError && e.kind === 'auth') {
        authLost.current();
        return null;
      }
      return messageFor(e);
    },
    [],
  );

  const loadTasks = useCallback(
    async (listId: string, showCompleted: boolean, id: number) => {
      try {
        const r = await listTasks(listId, { showCompleted });
        if (id === seq.current) patch({ status: 'ready', error: null, offline: false, tasks: sortTasks(r.tasks), truncated: r.truncated });
      } catch (e) {
        const msg = fail(e);
        if (id === seq.current && msg !== null) patch({ status: 'error', error: msg, offline: isOffline(e) });
      }
    },
    [fail, patch],
  );

  const load = useCallback(async () => {
    const id = ++seq.current;
    patch({ status: 'loading', error: null });
    try {
      const prefs = await getPrefs();
      const cached = prefs.selectedListId;
      const [lists, first] = await Promise.all([
        listTaskLists(),
        cached ? settle(listTasks(cached, { showCompleted: prefs.showCompleted })) : Promise.resolve(null),
      ]);
      if (id !== seq.current) return;
      const base = { lists, showCompleted: prefs.showCompleted, offline: false };
      if (lists.length === 0) return patch({ ...base, status: 'ready', listId: null, tasks: [], truncated: false });
      if (cached && lists.some((l) => l.id === cached) && first?.ok) {
        return patch({ ...base, status: 'ready', listId: cached, tasks: sortTasks(first.value.tasks), truncated: first.value.truncated });
      }
      if (cached && first && !first.ok && !(first.error instanceof ApiError && first.error.kind === 'notfound')) throw first.error;
      const listId = lists[0].id;
      if (listId !== cached) await setPrefs({ selectedListId: listId });
      patch({ ...base, listId });
      await loadTasks(listId, prefs.showCompleted, id);
    } catch (e) {
      const msg = fail(e);
      if (id === seq.current && msg !== null) patch({ status: 'error', error: msg, offline: isOffline(e) });
    }
  }, [fail, loadTasks, patch]);

  useEffect(() => {
    void load();
    return () => {
      seq.current++;
    };
  }, [load]);

  const selectList = useCallback(
    async (listId: string) => {
      const id = ++seq.current;
      patch({ listId, status: 'loading', error: null });
      await setPrefs({ selectedListId: listId });
      await loadTasks(listId, live.current.showCompleted, id);
    },
    [loadTasks, patch],
  );

  const setShowCompleted = useCallback(
    async (showCompleted: boolean) => {
      const id = ++seq.current;
      patch({ showCompleted, status: 'loading', error: null });
      await setPrefs({ showCompleted });
      if (live.current.listId) await loadTasks(live.current.listId, showCompleted, id);
    },
    [loadTasks, patch],
  );

  const toggle = useCallback(
    async (task: Task) => {
      const { listId, showCompleted } = live.current;
      if (!listId || task.pending || inflight.current.has(task.id)) return;
      inflight.current.add(task.id);
      const done = task.status !== 'completed';
      const next: Task = { ...task, status: done ? 'completed' : 'needsAction' };
      setState((s) => ({
        ...s,
        error: null,
        tasks: showCompleted ? s.tasks.map((t) => (t.id === task.id ? next : t)) : s.tasks.filter((t) => t.id !== task.id),
      }));
      try {
        await setCompleted(listId, task.id, done);
      } catch (e) {
        const msg = fail(e);
        setState((s) => ({ ...s, tasks: sortTasks([...s.tasks.filter((t) => t.id !== task.id), task]), error: msg ?? s.error }));
      } finally {
        inflight.current.delete(task.id);
      }
    },
    [fail],
  );

  const add = useCallback(
    async (rawTitle: string): Promise<boolean> => {
      const title = rawTitle.trim();
      const { listId } = live.current;
      if (!title || !listId) return false;
      const temp: Task = { id: `pending-${++tempId.current}`, title, status: 'needsAction', updated: '', pending: true };
      setState((s) => ({ ...s, error: null, tasks: [...s.tasks, temp] }));
      try {
        const created = await createTask(listId, title);
        setState((s) => ({ ...s, tasks: sortTasks(s.tasks.map((t) => (t.id === temp.id ? created : t))) }));
        return true;
      } catch (e) {
        const msg = fail(e);
        setState((s) => ({ ...s, tasks: s.tasks.filter((t) => t.id !== temp.id), error: msg ?? s.error }));
        return false;
      }
    },
    [fail],
  );

  return { ...state, reload: load, selectList, setShowCompleted, toggle, add };
}
