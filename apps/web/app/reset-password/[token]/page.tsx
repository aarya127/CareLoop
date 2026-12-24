'use client';

import { use } from 'react';
import { SetPassword } from '@/components/auth/set-password';

export default function ResetPasswordPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  return (
    <SetPassword
      kind="reset"
      endpoint={`/api/auth/reset-password/${token}`}
      redirectTo="/admin"
      title="Set a new password"
      submitLabel="Reset password"
      busyLabel="Resetting…"
      invalidHelp={
        <a href="/forgot-password" className="font-medium underline">
          Request a new link
        </a>
      }
    />
  );
}
