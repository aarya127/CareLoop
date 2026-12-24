'use client';

import { use } from 'react';
import { SetPassword } from '@/components/auth/set-password';

interface Preview {
  email: string;
  role: string;
  practiceName: string;
}

export default function JoinPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  return (
    <SetPassword<Preview>
      kind="invitation"
      endpoint={`/api/invitations/accept/${token}`}
      redirectTo="/admin"
      title="Join your team"
      submitLabel="Join team"
      busyLabel="Joining…"
      askName
      intro={(preview) => (
        <>
          You&apos;ve been invited to join <strong>{preview.practiceName}</strong> as{' '}
          <strong>{preview.role}</strong>. Set your name and password to finish.
        </>
      )}
    />
  );
}
