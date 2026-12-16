import { useState } from 'react';
import { Pill, SectionCard } from '@elastio/pursuit-ui';
import { AuthError, getToken } from '../auth';
import { isConfigured } from '../config';

export function SignIn({ onSignedIn, notice }: { onSignedIn: () => void; notice?: string }) {
  const configured = isConfigured();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const signIn = async () => {
    setBusy(true);
    setError(null);
    try {
      await getToken(true);
      onSignedIn();
    } catch (e) {
      setError(e instanceof AuthError && e.code === 'cancelled' ? 'Sign-in was cancelled.' : e instanceof Error ? e.message : 'Sign-in failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SectionCard title="Google Tasks" subtitle="Sign in to see your tasks" stack>
      {!configured && (
        <p role="status" className="gt-setup">
          <Pill tone="warning">Setup needed</Pill> OAuth client ID not configured, see README.
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      <button type="button" className="gt-btn gt-btn-primary" disabled={!configured || busy} onClick={signIn}>
        Sign in with Google
      </button>
      <div aria-live="polite" className="gt-live">
        {error && <Pill tone="danger">{error}</Pill>}
      </div>
    </SectionCard>
  );
}
