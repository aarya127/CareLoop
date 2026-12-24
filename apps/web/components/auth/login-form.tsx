'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Mail } from 'lucide-react';
import { AuthError, AuthField, AuthLink, AuthSubmit, PasswordField } from './auth-ui';

/** Email and password form. Staff and patients pass their own `login`. */
export function LoginForm({
  login,
  redirectTo,
  forgotHref,
  emailLabel,
  emailPlaceholder,
  describeError,
}: {
  login: (email: string, password: string) => Promise<unknown>;
  redirectTo: string;
  forgotHref: string;
  emailLabel: string;
  emailPlaceholder: string;
  /** Text for errors other than wrong credentials. */
  describeError: (message: string) => string;
}) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError('');
    try {
      await login(email, password);
      router.push(redirectTo);
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      setError(
        /401|invalid credentials/i.test(message)
          ? 'Invalid email or password. Please try again.'
          : describeError(message),
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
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
      <PasswordField
        label="Password"
        placeholder="Enter your password"
        value={password}
        onChange={setPassword}
        labelAside={
          <span className="text-xs">
            <AuthLink href={forgotHref}>Forgot password?</AuthLink>
          </span>
        }
      />
      {error && <AuthError>{error}</AuthError>}
      <AuthSubmit busy={isSubmitting} busyLabel="Signing in...">
        Sign In
      </AuthSubmit>
    </form>
  );
}
