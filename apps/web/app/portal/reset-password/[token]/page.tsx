'use client';

import { use } from 'react';
import { SetPassword } from '@/components/auth/set-password';

export default function PatientPortalResetPasswordPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = use(params);
  return (
    <SetPassword
      kind="reset"
      endpoint={`/api/patient-portal/reset-password/${token}`}
      redirectTo="/portal/dashboard"
      title="Set a new password"
      submitLabel="Reset password"
      busyLabel="Resetting…"
      invalidHelp={
        <a href="/portal/forgot-password" className="font-medium underline">
          Request a new link
        </a>
      }
    />
  );
}
