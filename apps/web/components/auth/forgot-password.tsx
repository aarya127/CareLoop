'use client';

import { useState, type FormEvent } from 'react';
import { Mail } from 'lucide-react';
import { AuthField, AuthLink, AuthShell, AuthSubmit } from './auth-ui';

export function ForgotPassword({
  endpoint,
  loginHref,
  eyebrow,
  emailLabel,
  emailPlaceholder,
}: {
  endpoint: string;
  loginHref: string;
  eyebrow: string;
  emailLabel: string;
  emailPlaceholder: string;
}) {
  const [email, setEmail] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError('');
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      if (res.status === 429) {
        const data = await res.json().catch(() => ({}));
        setError(data?.error ?? 'Too many requests. Please wait a minute and try again.');
        return;
      }
      setSubmitted(true);
    } catch {
      // Best-effort — the response is generic either way, so a network hiccup
      // still lands on the same "check your email" message.
      setSubmitted(true);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthShell title="Reset your password" eyebrow={eyebrow}>
      {submitted ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          If an account exists for that email, we&apos;ve sent a link to reset your password. The
          link expires in 1 hour.
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5">
          <AuthField
            id="email"
            type="email"
            label={emailLabel}
            placeholder={emailPlaceholder}
            icon={Mail}
            value={email}
            onChange={setEmail}
          />
          <AuthSubmit busy={isSubmitting} busyLabel="Sending...">
            Send reset link
          </AuthSubmit>
        </form>
      )}

      {error && !submitted && <p className="mt-4 text-sm text-rose-600">{error}</p>}

      <p className="mt-6 text-sm text-slate-600">
        <AuthLink href={loginHref}>Back to sign in</AuthLink>
      </p>
    </AuthShell>
  );
}
