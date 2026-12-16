import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TaskRow } from '../../src/popup/TaskRow';
import type { Task } from '../../src/model';

const base: Task = { id: '1', title: 'x', status: 'needsAction', updated: '' };

describe('TaskRow', () => {
  it('renders hostile titles as inert text', () => {
    const title = '<img src=x onerror="window.__pwned=1"><script>window.__pwned=1</script>';
    const { container } = render(<ul><TaskRow task={{ ...base, title }} onToggle={vi.fn()} /></ul>);
    expect(container.querySelector('img, script')).toBeNull();
    expect(screen.getByText(title)).toBeTruthy();
  });

  it('disables and marks busy while pending', () => {
    render(<ul><TaskRow task={{ ...base, pending: true }} onToggle={vi.fn()} /></ul>);
    const box = screen.getByRole('checkbox') as HTMLInputElement;
    expect(box.disabled).toBe(true);
    expect(box.getAttribute('aria-busy')).toBe('true');
  });

  it('calls onToggle, shows the due date and strikes completed rows', () => {
    const onToggle = vi.fn();
    const { container } = render(<ul><TaskRow task={{ ...base, status: 'completed', due: '2026-03-05T00:00:00.000Z' }} onToggle={onToggle} /></ul>);
    fireEvent.click(screen.getByRole('checkbox', { name: /x/ }));
    expect(onToggle).toHaveBeenCalledOnce();
    expect(container.querySelector('.is-done')).not.toBeNull();
    expect(container.querySelector('.gt-row-due')?.textContent).toMatch(/5/);
  });

  it('labels untitled tasks', () => {
    render(<ul><TaskRow task={{ ...base, title: '' }} onToggle={vi.fn()} /></ul>);
    expect(screen.getByText('(untitled)')).toBeTruthy();
  });
});
