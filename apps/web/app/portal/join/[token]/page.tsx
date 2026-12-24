'use client';

import { use } from 'react';
import { SetPassword } from '@/components/auth/set-password';

interface Preview {
  email: string;
  practiceName: string;
  patientName: string;
}

export default function PatientPortalJoinPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  return (
    <SetPassword<Preview>
      kind="invitation"
      endpoint={`/api/patient-portal/invitations/accept/${token}`}
      redirectTo="/portal/dashboard"
      title="Set up your patient portal"
      submitLabel="Create account"
      busyLabel="Setting up…"
      intro={(preview) => (
        <>
          <strong>{preview.practiceName}</strong> invited{' '}
          {preview.patientName ? <strong>{preview.patientName}</strong> : 'you'} to create a patient
          portal account. Set a password to finish.
        </>
      )}
    />
  );
}
