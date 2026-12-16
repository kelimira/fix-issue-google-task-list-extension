import { Pill } from '@elastio/pursuit-ui';

export function Loading() {
  return (
    <ul className="gt-skeleton" aria-busy="true" aria-label="Loading tasks">
      {[0, 1, 2, 3, 4].map((i) => (
        <li key={i} className="gt-skeleton-row" />
      ))}
    </ul>
  );
}

export function Empty({ message }: { message: string }) {
  return <p className="gt-empty">{message}</p>;
}

export function ErrorState({ message, offline, onRetry }: { message: string; offline: boolean; onRetry: () => void }) {
  return (
    <div className="gt-error" role="alert">
      <Pill tone="danger" dot>
        {offline ? 'Offline' : 'Error'}
      </Pill>
      <p>{message}</p>
      <button type="button" className="gt-btn" onClick={onRetry}>
        Retry
      </button>
    </div>
  );
}
