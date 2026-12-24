'use client';

import { AuthShell } from '@/components/auth/auth-ui';
import { LoginForm } from '@/components/auth/login-form';
import { usePatientAuth } from '@/lib/patient-auth/patient-auth-context';

export default function PatientPortalLoginPage() {
  const { login } = usePatientAuth();
  return (
    <AuthShell title="Sign in" eyebrow="Patient Portal">
      <LoginForm
        login={login}
        redirectTo="/portal/dashboard"
        forgotHref="/portal/forgot-password"
        emailLabel="Email"
        emailPlaceholder="you@example.com"
        describeError={(message) =>
          /locked/i.test(message)
            ? 'This account is temporarily locked. Please try again later.'
            : 'Login failed. Please try again.'
        }
      />
      <p className="mt-6 text-sm text-slate-600">
        Don&apos;t have a portal account? Ask your dental office to send you an invitation.
      </p>
    </AuthShell>
  );
}
