import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../src/api';
import type { Task } from '../../src/model';
import { useTasks } from '../../src/popup/useTasks';
import { chromeMock } from './helpers';

vi.mock('../../src/api', async (orig) => ({
  ...(await orig<typeof import('../../src/api')>()),
  listTaskLists: vi.fn(),
  listTasks: vi.fn(),
  createTask: vi.fn(),
  setCompleted: vi.fn(),
}));
const m = vi.mocked(api);

const T = (id: string, extra: Partial<Task> = {}): Task => ({ id, title: id, status: 'needsAction', updated: '', ...extra });
const lists = [{ id: 'L1', title: 'One' }, { id: 'L2', title: 'Two' }];
const prefs = () => chromeMock().storage.local.dump().prefs;
const deferred = <V,>() => {
  let resolve!: (v: V) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<V>((res, rej) => ((resolve = res), (reject = rej)));
  return { promise, resolve, reject };
};
const ready = async (onLost = vi.fn()) => {
  const h = renderHook(() => useTasks(onLost));
  await waitFor(() => expect(h.result.current.status).not.toBe('loading'));
  return h;
};

beforeEach(() => {
  vi.resetAllMocks();
  m.listTaskLists.mockResolvedValue(lists);
  m.listTasks.mockResolvedValue({ tasks: [T('a', { position: '1' }), T('b', { position: '0' })], truncated: false });
});

describe('startup', () => {
  it('loads the first list sorted by position when nothing is cached', async () => {
    const { result } = await ready();
    expect(result.current.listId).toBe('L1');
    expect(result.current.tasks.map((t) => t.id)).toEqual(['b', 'a']);
    expect(m.listTasks).toHaveBeenCalledWith('L1', { showCompleted: false });
    expect(prefs()).toMatchObject({ selectedListId: 'L1' });
  });

  it('starts lists and tasks in parallel for a cached list and keeps the result', async () => {
    await chrome.storage.local.set({ prefs: { selectedListId: 'L2', showCompleted: false } });
    const l = deferred<typeof lists>();
    m.listTaskLists.mockReturnValue(l.promise);
    const h = renderHook(() => useTasks(vi.fn()));
    await waitFor(() => expect(m.listTasks).toHaveBeenCalledWith('L2', { showCompleted: false }));
    expect(m.listTaskLists).toHaveBeenCalledTimes(1);
    l.resolve(lists);
    await waitFor(() => expect(h.result.current.status).toBe('ready'));
    expect(h.result.current.listId).toBe('L2');
    expect(m.listTasks).toHaveBeenCalledTimes(1);
  });

  it('falls back to the first list when the cached id is missing, rewriting prefs', async () => {
    await chrome.storage.local.set({ prefs: { selectedListId: 'gone', showCompleted: false } });
    const { result } = await ready();
    expect(result.current.listId).toBe('L1');
    expect(result.current.error).toBeNull();
    expect(prefs()).toMatchObject({ selectedListId: 'L1' });
    expect(m.listTasks).toHaveBeenLastCalledWith('L1', { showCompleted: false });
  });

  it('falls back when the cached list returns 404', async () => {
    await chrome.storage.local.set({ prefs: { selectedListId: 'L2', showCompleted: false } });
    m.listTasks.mockRejectedValueOnce(new api.ApiError('notfound', 'x', 404));
    const { result } = await ready();
    expect(result.current.listId).toBe('L1');
    expect(result.current.status).toBe('ready');
    expect(prefs()).toMatchObject({ selectedListId: 'L1' });
  });

  it('surfaces non-404 errors from the cached list', async () => {
    await chrome.storage.local.set({ prefs: { selectedListId: 'L2', showCompleted: false } });
    m.listTasks.mockRejectedValueOnce(new api.ApiError('server', 'down', 500));
    const { result } = await ready();
    expect(result.current).toMatchObject({ status: 'error', error: 'down', offline: false });
  });

  it('shows an empty ready state for zero lists', async () => {
    m.listTaskLists.mockResolvedValue([]);
    const { result } = await ready();
    expect(result.current).toMatchObject({ status: 'ready', listId: null, tasks: [] });
    expect(m.listTasks).not.toHaveBeenCalled();
  });

  it('reports offline errors and retries via reload', async () => {
    m.listTaskLists.mockRejectedValueOnce(new api.ApiError('network', 'Network error'));
    const { result } = await ready();
    expect(result.current).toMatchObject({ status: 'error', offline: true });
    await act(() => result.current.reload());
    expect(result.current.status).toBe('ready');
  });

  it('signals auth loss instead of showing an error', async () => {
    const lost = vi.fn();
    m.listTaskLists.mockRejectedValue(new api.ApiError('auth', 'expired', 401));
    const h = renderHook(() => useTasks(lost));
    await waitFor(() => expect(lost).toHaveBeenCalled());
    expect(h.result.current.error).toBeNull();
  });

  it('ignores a stale response after a newer selection', async () => {
    const { result } = await ready();
    const slow = deferred<{ tasks: Task[]; truncated: boolean }>();
    m.listTasks.mockReturnValueOnce(slow.promise).mockResolvedValueOnce({ tasks: [T('fresh')], truncated: false });
    act(() => void result.current.selectList('L2'));
    await act(() => result.current.selectList('L1'));
    await act(async () => slow.resolve({ tasks: [T('stale')], truncated: false }));
    expect(result.current.tasks.map((t) => t.id)).toEqual(['fresh']);
  });
});

describe('selection and filters', () => {
  it('persists list selection and the show-completed flag', async () => {
    const { result } = await ready();
    await act(() => result.current.selectList('L2'));
    expect(prefs()).toMatchObject({ selectedListId: 'L2' });
    await act(() => result.current.setShowCompleted(true));
    expect(prefs()).toMatchObject({ showCompleted: true });
    expect(m.listTasks).toHaveBeenLastCalledWith('L2', { showCompleted: true });
  });

  it('flags truncation from the api', async () => {
    m.listTasks.mockResolvedValue({ tasks: [T('a')], truncated: true });
    expect((await ready()).result.current.truncated).toBe(true);
  });
});

describe('toggle', () => {
  it('removes optimistically when completed tasks are hidden', async () => {
    const d = deferred<Task>();
    m.setCompleted.mockReturnValue(d.promise);
    const { result } = await ready();
    act(() => void result.current.toggle(result.current.tasks[0]));
    expect(result.current.tasks.map((t) => t.id)).toEqual(['a']);
    await act(async () => d.resolve(T('b', { status: 'completed' })));
    expect(m.setCompleted).toHaveBeenCalledWith('L1', 'b', true);
  });

  it('rolls back with an error on failure', async () => {
    m.setCompleted.mockRejectedValue(new api.ApiError('server', 'nope', 500));
    const { result } = await ready();
    await act(() => result.current.toggle(result.current.tasks[0]));
    expect(result.current.tasks.map((t) => t.id)).toEqual(['b', 'a']);
    expect(result.current.error).toBe('nope');
  });

  it('strikes through in place when completed tasks are shown and can reopen', async () => {
    await chrome.storage.local.set({ prefs: { selectedListId: 'L1', showCompleted: true } });
    m.setCompleted.mockResolvedValue(T('x'));
    m.listTasks.mockResolvedValue({ tasks: [T('a', { status: 'completed', position: '1' })], truncated: false });
    const { result } = await ready();
    await act(() => result.current.toggle(result.current.tasks[0]));
    expect(m.setCompleted).toHaveBeenCalledWith('L1', 'a', false);
    expect(result.current.tasks[0].status).toBe('needsAction');
  });

  it('locks a task while its request is in flight', async () => {
    const d = deferred<Task>();
    m.setCompleted.mockReturnValue(d.promise);
    await chrome.storage.local.set({ prefs: { selectedListId: 'L1', showCompleted: true } });
    const { result } = await ready();
    const target = result.current.tasks[0];
    act(() => void result.current.toggle(target));
    await act(() => result.current.toggle(target));
    expect(m.setCompleted).toHaveBeenCalledTimes(1);
    await act(async () => d.resolve(T('x')));
  });
});

describe('add', () => {
  it('adds a pending row, blocks toggling it, then swaps in the server task', async () => {
    const d = deferred<Task>();
    m.createTask.mockReturnValue(d.promise);
    const { result } = await ready();
    let added!: Promise<boolean>;
    act(() => {
      added = result.current.add('  Milk ');
    });
    const pending = result.current.tasks.find((t) => t.pending);
    expect(pending).toMatchObject({ title: 'Milk', pending: true });
    await act(() => result.current.toggle(pending as Task));
    expect(m.setCompleted).not.toHaveBeenCalled();
    await act(async () => d.resolve(T('real', { title: 'Milk', position: '' })));
    expect(await added).toBe(true);
    expect(result.current.tasks.some((t) => t.pending)).toBe(false);
    const real = result.current.tasks.find((t) => t.id === 'real');
    expect(real).toBeDefined();
    await act(() => result.current.toggle(real as Task));
    expect(m.setCompleted).toHaveBeenCalledWith('L1', 'real', true);
  });

  it('rejects empty or whitespace titles without a request', async () => {
    const { result } = await ready();
    expect(await result.current.add('   ')).toBe(false);
    expect(m.createTask).not.toHaveBeenCalled();
  });

  it('removes the pending row and reports on failure', async () => {
    m.createTask.mockRejectedValue(new api.ApiError('server', 'bad', 500));
    const { result } = await ready();
    let ok = true;
    await act(async () => {
      ok = await result.current.add('x');
    });
    expect(ok).toBe(false);
    expect(result.current.tasks.some((t) => t.pending)).toBe(false);
    expect(result.current.error).toBe('bad');
  });

  it('signals auth loss when adding fails with 401', async () => {
    const lost = vi.fn();
    m.createTask.mockRejectedValue(new api.ApiError('auth', 'x', 401));
    const { result } = await ready(lost);
    await act(() => result.current.add('x'));
    expect(lost).toHaveBeenCalled();
  });
});
