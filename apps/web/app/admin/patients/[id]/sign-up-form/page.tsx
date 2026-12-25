'use client';

import { use, useCallback, useEffect, useState } from 'react';
import { intakeApi } from '@/lib/api/intake';
import type { ConsentKey, SignedIntakeForm } from '@/types/intake';
import { hasInsurance } from '@/lib/intake/validate';
import { useAuth } from '@/lib/auth/auth-context';
import { IntakeAnswers } from '@/components/intake/answers';

/** Matches the API: only clinical staff can say they reviewed a patient's history. */
const CLINICAL_ROLES = ['admin', 'manager', 'provider', 'hygienist'];

/** The insurance consent is only shown to patients who gave insurance details. */
function consentAnswer(data: SignedIntakeForm['data'], key: ConsentKey): string {
  if (data.consent?.[key]) return 'Agreed';
  return key === 'insurance' && !hasInsurance(data.insurance) ? 'Not asked' : 'Not agreed';
}

interface Props {
  params: Promise<{ id: string }>;
}

export default function SignUpFormPage({ params }: Props) {
  const { id } = use(params);
  const { user } = useAuth();
  const [forms, setForms] = useState<SignedIntakeForm[] | null>(null);
  const [error, setError] = useState('');
  const [reviewing, setReviewing] = useState(false);

  const load = useCallback(
    () =>
      intakeApi
        .signedForms(id)
        .then(setForms)
        .catch(() => setError('Could not load the sign-up form.')),
    [id],
  );
  useEffect(() => {
    void load();
  }, [load]);

  const review = async (formId: string) => {
    setReviewing(true);
    setError('');
    try {
      await intakeApi.markReviewed(formId);
      await load();
    } catch {
      setError('Could not mark the form as reviewed.');
    } finally {
      setReviewing(false);
    }
  };

  if (!forms) return <p className="p-6 text-sm text-gray-600">{error || 'Loading…'}</p>;
  if (!forms.length) {
    return (
      <p className="p-6 text-sm text-gray-600">This patient has not sent in a sign-up form.</p>
    );
  }

  return (
    <div className="mt-6 space-y-8">
      {error && <p className="text-sm text-red-600">{error}</p>}
      {forms.map(({ id: formId, submittedAt, reviewedAt, reviewedBy, data }) => (
        <article key={formId}>
          <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-semibold text-gray-900">
                Sign-up form sent {new Date(submittedAt).toLocaleString()}
              </h2>
              <p className="text-sm text-gray-600">
                {reviewedAt
                  ? `Reviewed${reviewedBy ? ` by ${reviewedBy}` : ''} on ${new Date(reviewedAt).toLocaleString()}`
                  : 'The answers below are as the patient gave them. Not reviewed yet.'}
              </p>
            </div>
            {!reviewedAt && user && CLINICAL_ROLES.includes(user.role) && (
              <button
                onClick={() => review(formId)}
                disabled={reviewing}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                Mark as reviewed
              </button>
            )}
          </header>

          <IntakeAnswers data={data} form={data.form} />

          <section className="rounded-xl border bg-card p-5 text-sm">
            <h3 className="mb-3 font-semibold uppercase tracking-wide text-muted-foreground">
              Consent and signature
            </h3>
            {data.form && data.consent ? (
              <>
                <ul className="space-y-2">
                  {data.form.consents.map(({ key, text }) => (
                    <li key={key}>
                      <strong>{consentAnswer(data, key)}: </strong>
                      {text}
                    </li>
                  ))}
                </ul>
                <p className="mt-4 border-t pt-3">
                  Signed by <strong>{data.consent.signedName}</strong>
                  {data.demographics?.filledBy === 'other' &&
                    ` (${data.demographics.guardian?.relationship}) for the patient`}
                  {data.signedAt && ` on ${new Date(data.signedAt).toLocaleString()}`}
                </p>
              </>
            ) : (
              <p>This form was sent before consent and signature were added.</p>
            )}
          </section>
        </article>
      ))}
    </div>
  );
}
