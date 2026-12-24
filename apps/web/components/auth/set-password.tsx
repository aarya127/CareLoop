'use client';

import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { AuthError, AuthField, AuthShell, AuthSubmit, PasswordField } from './auth-ui';

const COPY = {
  invitation: {
    invalid: 'This invitation is no longer valid.',
    unreachable: 'Could not load this invitation.',
    failed: 'Could not accept invitation',
    passwordLabel: 'Password',
  },
  reset: {
    invalid: 'This reset link is no longer valid.',
    unreachable: 'Could not load this reset link.',
    failed: 'Could not reset password',
    passwordLabel: 'New password',
  },
};

/**
 * Screen behind an emailed link: check the link, set a password, sign in.
 * Serves staff and patient invitations and password resets.
 */
export function SetPassword<Preview extends { email: string }>({
  kind,
  endpoint,
  redirectTo,
  title,
  submitLabel,
  busyLabel,
  intro,
  invalidHelp,
  askName = false,
}: {
  kind: keyof typeof COPY;
  /** GET previews the link; POST uses it and sets the session cookie. */
  endpoint: string;
  redirectTo: string;
  title: string;
  submitLabel: string;
  busyLabel: string;
  intro?: (preview: Preview) => ReactNode;
  /** Shown after the message when the link is not valid. */
  invalidHelp?: ReactNode;
  askName?: boolean;
}) {
  const copy = COPY[kind];
  const [preview, setPreview] = useState<Preview | null>(null);
  const [invalid, setInvalid] = useState<string | null>(null);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch(endpoint, { cache: 'no-store' })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (res.ok) setPreview(data);
        else setInvalid(data?.message ?? copy.invalid);
      })
      .catch(() => setInvalid(copy.unreachable));
  }, [endpoint, copy]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(askName ? { firstName, lastName, password } : { password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error ?? copy.failed);
      // Full navigation so the auth provider re-initialises from the new cookie.
      window.location.href = redirectTo;
    } catch (err) {
      setError(err instanceof Error ? err.message : copy.failed);
      setSubmitting(false);
    }
  };

  return (
    <AuthShell title={title}>
      {invalid ? (
        <AuthError>
          {invalid} {invalidHelp}
        </AuthError>
      ) : !preview ? (
        <p className="text-sm text-slate-500 animate-pulse">Loading…</p>
      ) : (
        <>
          {intro && <p className="mb-6 text-sm text-slate-600">{intro(preview)}</p>}
          <div className="mb-4 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
            {preview.email}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {askName && (
              <div className="grid grid-cols-2 gap-3">
                <AuthField
                  id="firstName"
                  label="First name"
                  placeholder="Jane"
                  value={firstName}
                  onChange={setFirstName}
                />
                <AuthField
                  id="lastName"
                  label="Last name"
                  placeholder="Doe"
                  value={lastName}
                  onChange={setLastName}
                />
              </div>
            )}
            <PasswordField
              label={copy.passwordLabel}
              minLength={8}
              placeholder="At least 8 characters"
              value={password}
              onChange={setPassword}
            />
            {error && <AuthError>{error}</AuthError>}
            <AuthSubmit busy={submitting} busyLabel={busyLabel}>
              {submitLabel}
            </AuthSubmit>
          </form>
        </>
      )}
    </AuthShell>
  );
}
