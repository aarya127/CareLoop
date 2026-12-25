'use client';

import { use, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { intakeApi } from '@/lib/api/intake';
import type { IntakeDraftData, IntakeForm } from '@/types/intake';
import {
  needsGuardian,
  validateAbout,
  validateContacts,
  validateDental,
  validateHealth,
  validatePayment,
  type Errors,
} from '@/lib/intake/validate';
import {
  AboutSection,
  ContactsSection,
  DentalSection,
  HealthSection,
  PaymentSection,
  type SectionProps,
} from '@/components/intake/sections';
import { Button } from '@/components/ui/button';

const STEPS: Array<{
  title: string;
  Section: (props: SectionProps) => React.ReactNode;
  validate: (data: IntakeDraftData, form: IntakeForm) => Errors;
  saves: Array<keyof IntakeDraftData>;
}> = [
  { title: 'About you', Section: AboutSection, validate: validateAbout, saves: ['demographics'] },
  {
    title: 'Contacts and doctors',
    Section: ContactsSection,
    validate: validateContacts,
    saves: ['emergencyContact', 'health'],
  },
  { title: 'Medical history', Section: HealthSection, validate: validateHealth, saves: ['health'] },
  {
    title: 'Dental history',
    Section: DentalSection,
    validate: validateDental,
    saves: ['dental', 'notes'],
  },
  {
    title: 'Insurance and payment',
    Section: PaymentSection,
    validate: validatePayment,
    saves: ['insurance', 'secondInsurance', 'payment'],
  },
];

interface Props {
  params: Promise<{ id: string }>;
}

export default function IntakeFormPage({ params }: Props) {
  const { id } = use(params);
  const router = useRouter();

  const [form, setForm] = useState<IntakeForm | null>(null);
  const [data, setData] = useState<IntakeDraftData>({});
  const [loadError, setLoadError] = useState(false);
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  // How often Continue was refused on this step; problems show only after the first time.
  const [refused, setRefused] = useState(0);
  const page = useRef<HTMLElement>(null);

  useEffect(() => {
    intakeApi
      .getDraft(id)
      .then((draft) => {
        if (draft.status === 'submitted') return router.replace(`/intake/${id}/success`);
        setData(draft.data ?? {});
        setForm(draft.form);
      })
      // A bad/expired link would otherwise spin on "Loading form…" forever.
      .catch(() => setLoadError(true));
  }, [id, router]);

  // A step can be long: go to the first problem, or to the top of the next step.
  useEffect(() => {
    page.current?.querySelector('[data-error]')?.scrollIntoView({ block: 'center' });
  }, [refused]);
  useEffect(() => {
    // Braces matter: newer browsers return a value here, which React would call as a cleanup.
    window.scrollTo(0, 0);
  }, [step]);

  if (loadError) {
    return (
      <main className="flex items-center justify-center min-h-screen px-4">
        <div className="text-center max-w-sm">
          <p className="text-sm font-medium">This intake form couldn&apos;t be found.</p>
          <p className="text-muted-foreground text-sm mt-1">
            The link may have expired or already been submitted. Please contact your dental office
            for a new link.
          </p>
        </div>
      </main>
    );
  }

  if (!form) {
    return (
      <main className="flex items-center justify-center min-h-screen">
        <p className="text-muted-foreground text-sm animate-pulse">Loading form…</p>
      </main>
    );
  }

  const { title, Section, validate, saves } = STEPS[step];
  const problems = validate(data, form);

  const goTo = (next: number) => {
    setRefused(0);
    setStep(next);
  };

  async function handleNext() {
    if (Object.keys(problems).length) return setRefused(refused + 1);

    const changes: IntakeDraftData = {};
    for (const key of saves) {
      if (data[key] !== undefined) Object.assign(changes, { [key]: data[key] });
    }
    // A child's form is always filled in by someone else, chosen or not.
    if (changes.demographics && needsGuardian(changes.demographics.dateOfBirth)) {
      changes.demographics = { ...changes.demographics, filledBy: 'other' };
    }

    setSaving(true);
    setSaveError('');
    try {
      await intakeApi.updateDraft(id, changes);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not save. Please try again.');
      return;
    } finally {
      setSaving(false);
    }
    if (step < STEPS.length - 1) goTo(step + 1);
    else router.push(`/intake/${id}/review`);
  }

  return (
    <main ref={page} className="max-w-xl mx-auto px-4 py-10">
      <div className="mb-8">
        <h1 className="text-2xl font-semibold">New Patient Form</h1>
        <p className="text-muted-foreground text-sm mt-1">
          Step {step + 1} of {STEPS.length + 1}: {title}
        </p>
      </div>

      {/* The last bar is the review and signature page. */}
      <div className="flex gap-1 mb-8">
        {[...STEPS.map((s) => s.title), 'Review and sign'].map((label, i) => (
          <div
            key={label}
            className={`h-1.5 flex-1 rounded-full transition-colors ${
              i <= step ? 'bg-primary' : 'bg-muted'
            }`}
          />
        ))}
      </div>

      <div className="bg-card border rounded-xl p-6 mb-6">
        <Section
          data={data}
          form={form}
          errors={refused ? problems : {}}
          onChange={(changes) => setData((old) => ({ ...old, ...changes }))}
        />
      </div>

      {saveError && <p className="mb-4 text-sm text-destructive">{saveError}</p>}

      <div className="flex items-center justify-between">
        <Button variant="outline" disabled={step === 0 || saving} onClick={() => goTo(step - 1)}>
          Back
        </Button>
        <Button onClick={handleNext} disabled={saving}>
          {saving ? 'Saving…' : step < STEPS.length - 1 ? 'Continue' : 'Review and sign'}
        </Button>
      </div>
    </main>
  );
}
