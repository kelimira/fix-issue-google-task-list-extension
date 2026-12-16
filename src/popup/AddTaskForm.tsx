import { useRef, useState, type FormEvent } from 'react';
import { MAX_TITLE } from '../api';

export function AddTaskForm({ onAdd, disabled }: { onAdd: (title: string) => Promise<boolean>; disabled?: boolean }) {
  const [value, setValue] = useState('');
  const input = useRef<HTMLInputElement>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const title = value.trim();
    if (!title) return;
    setValue('');
    input.current?.focus();
    void onAdd(title);
  };

  return (
    <form className="gt-add" onSubmit={submit}>
      <label className="gt-visually-hidden" htmlFor="gt-new-task">
        New task
      </label>
      <input
        id="gt-new-task"
        ref={input}
        value={value}
        maxLength={MAX_TITLE}
        placeholder="Add a task"
        disabled={disabled}
        onChange={(e) => setValue(e.target.value)}
      />
      <button type="submit" className="gt-btn gt-btn-primary" disabled={disabled || !value.trim()}>
        Add
      </button>
    </form>
  );
}
