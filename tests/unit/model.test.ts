import { describe, expect, it } from 'vitest';
import { formatDue } from '../../src/format';
import { parseTask, parseTaskList, sortTasks, type Task } from '../../src/model';
import { task } from './helpers';

describe('parseTask', () => {
  it('keeps position and parent and drops non-strings', () => {
    expect(parseTask(task('a', { position: '0001', parent: 'p', due: '2026-03-05T00:00:00.000Z' }))).toMatchObject({
      id: 'a',
      position: '0001',
      parent: 'p',
      due: '2026-03-05T00:00:00.000Z',
    });
    const t = parseTask(task('a', { position: 5, parent: null }));
    expect(t).not.toHaveProperty('position');
    expect(t).not.toHaveProperty('parent');
  });

  it.each([null, 'x', {}, { id: 'a' }, { id: 'a', status: 'deleted' }, { id: '', status: 'completed' }])('drops malformed %j', (raw) => {
    expect(parseTask(raw)).toBeNull();
  });

  it('defaults a missing title to empty', () => {
    expect(parseTask({ id: 'a', status: 'completed' })?.title).toBe('');
  });
});

describe('parseTaskList', () => {
  it('parses and rejects', () => {
    expect(parseTaskList({ id: 'l', title: 'Work' })).toEqual({ id: 'l', title: 'Work' });
    expect(parseTaskList({ id: 'l' })).toEqual({ id: 'l', title: '' });
    expect(parseTaskList({ title: 'x' })).toBeNull();
    expect(parseTaskList(null)).toBeNull();
  });
});

describe('sortTasks', () => {
  const t = (id: string, position?: string) => ({ ...task(id), position }) as Task;
  it('orders by length then lexicographic, missing last, stable', () => {
    const sorted = sortTasks([t('m1'), t('b', '00000000000000000010'), t('a', '00000000000000000009'), t('m2'), t('c', '000000000000000000100')]);
    expect(sorted.map((x) => x.id)).toEqual(['a', 'b', 'c', 'm1', 'm2']);
  });
  it('does not mutate its input', () => {
    const input = [t('b', '2'), t('a', '1')];
    sortTasks(input);
    expect(input[0].id).toBe('b');
  });
});

describe('formatDue', () => {
  it('shows the UTC calendar day regardless of zone', () => {
    const out = formatDue('2026-03-05T00:00:00.000Z');
    expect(out).toContain('5');
    expect(out).toMatch(/Mar|3/);
  });
  it('returns empty for garbage', () => {
    expect(formatDue('nope')).toBe('');
  });
});
