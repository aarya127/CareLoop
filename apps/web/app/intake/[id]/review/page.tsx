'use client';

import { use, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { intakeApi } from '@/lib/api/intake';
import type { ConsentData, IntakeDraft } from '@/types/intake';
import { hasInsurance, validateConsent, type Errors } from '@/lib/intake/validate';
import { IntakeAnswers } from '@/components/intake/answers';
import { ErrorMsg, TextField, Tick } from '@/components/intake/fields';
import { Button } from '@/components/ui/button';

interface Props {
  params: Promise<{ id: string }>;
}

export default function ReviewPage({ params }: Props) {
  const { id } = use(params);
  const router = useRouter();
  const [draft, setDraft] = useState<IntakeDraft | null>(null);
  const [consent, setConsent] = useState<ConsentData>({});
  const [refused, setRefused] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    intakeApi
      .getDraft(id)
      .then(setDraft)
      .catch(() => router.replace('/intake'));
  }, [id, router]);

  if (!draft) {
    return (
      <main className="flex items-center justify-center min-h-screen">
        <p className="text-muted-foreground text-sm animate-pulse">Loading…</p>
      </main>
    );
  }

  const { data, form } = draft;
  const guardian = data.demographics?.filledBy === 'other' ? data.demographics.guardian : null;
  // Agreeing to insurance claims means nothing to someone who gave no insurance.
  const consents = form.consents.filter(
    (c) => c.key !== 'insurance' || hasInsurance(data.insurance),
  );

  const problems = validateConsent({ consent }, form);
  const errors: Errors = refused ? problems : {};

  async function handleSubmit() {
    if (Object.keys(problems).length) return setRefused(true);

    // Stable idempotency key: store in sessionStorage so refresh replays safely
    const storageKey = `intake-ikey-${id}`;
    let ikey = sessionStorage.getItem(storageKey);
    if (!ikey) {
      ikey = crypto.randomUUID();
      sessionStorage.setItem(storageKey, ikey);
    }

    setSubmitting(true);
    setError(null);
    try {
      await intakeApi.updateDraft(id, { consent });
      await intakeApi.submitDraft(id, ikey);
      router.push(`/intake/${id}/success`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed. Please try again.');
      setSubmitting(false);
    }
  }

  return (
    <main className="max-w-xl mx-auto px-4 py-10">
      <div className="mb-8">
        <h1 className="text-2xl font-semibold">Review and Sign</h1>
        <p className="text-muted-foreground text-sm mt-1">
          Please check your answers, then sign at the bottom.
        </p>
      </div>

      <IntakeAnswers data={data} form={form} />

      <section className="mb-4 space-y-4 rounded-xl border bg-card p-5">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          Consent and signature
        </h3>
        {consents.map(({ key, text, required }) => (
          <div key={key}>
            <Tick
              checked={consent[key]}
              onChange={(on) => setConsent((old) => ({ ...old, [key]: on }))}
            >
              {text}{' '}
              {required ? (
                <span className="text-destructive">*</span>
              ) : (
                <span className="text-muted-foreground">(optional)</span>
              )}
            </Tick>
            <ErrorMsg msg={errors[key]} />
          </div>
        ))}
        <TextField
          label={
            guardian
              ? `Type your full name to sign for ${data.demographics?.firstName}`
              : 'Type your full name to sign'
          }
          required
          maxLength={200}
          value={consent.signedName}
          error={errors.signedName}
          onChange={(signedName) => setConsent((old) => ({ ...old, signedName }))}
        />
        <p className="text-xs text-muted-foreground">
          Typing your name counts as your signature. Today&apos;s date is saved with it.
        </p>
      </section>

      {error && (
        <div className="rounded-lg border border-destructive/50 bg-destructive/10 text-destructive text-sm px-4 py-3 mb-4">
          {error}
        </div>
      )}

      <div className="flex items-center justify-between mt-6">
        <Button
          variant="outline"
          onClick={() => router.push(`/intake/${id}`)}
          disabled={submitting}
        >
          Edit
        </Button>
        <Button onClick={handleSubmit} disabled={submitting}>
          {submitting ? 'Sending…' : 'Sign and send'}
        </Button>
      </div>
    </main>
  );
}
