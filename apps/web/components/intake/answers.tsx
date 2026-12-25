import type { InsuranceData, IntakeDraftData, IntakeForm } from '@/types/intake';
import { hasInsurance } from '@/lib/intake/validate';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-4 rounded-xl border bg-card p-5">
      <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
        {title}
      </h3>
      <dl>{children}</dl>
    </section>
  );
}

function Line({ label, children }: { label: string; children?: React.ReactNode }) {
  return (
    <div className="grid gap-x-4 border-b py-2 text-sm last:border-0 sm:grid-cols-[2fr_3fr]">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="whitespace-pre-wrap">
        {children || <span className="italic text-muted-foreground/60">Not given</span>}
      </dd>
    </div>
  );
}

const ANSWERS = { yes: 'Yes', no: 'No', unsure: 'Not sure' };
const GENDERS: Record<string, string> = {
  female: 'Female',
  male: 'Male',
  other: 'Another',
  prefer_not_to_say: 'Prefer not to say',
};
const CONTACT_BY: Record<string, string> = { phone: 'Phone call', text: 'Text', email: 'Email' };
const join = (...parts: Array<string | undefined>) => parts.filter(Boolean).join(', ');

function InsuranceLines({ ins }: { ins: InsuranceData }) {
  return (
    <>
      <Line label="Company and plan">{join(ins.payerName, ins.planName)}</Line>
      <Line label="Group or policy number">{ins.groupNumber}</Line>
      <Line label="Member or certificate number">{ins.memberId}</Line>
      <Line label="Plan belongs to">
        {ins.subscriber === 'other'
          ? join(
              ins.subscriberName || 'Someone else',
              ins.subscriberRelationship,
              ins.subscriberDateOfBirth && `born ${ins.subscriberDateOfBirth}`,
            )
          : ins.subscriber === 'self' && 'The patient'}
      </Line>
    </>
  );
}

/** Everything on a sign-up form, for the patient to check and for staff to read later. */
export function IntakeAnswers({ data, form }: { data: IntakeDraftData; form?: IntakeForm }) {
  const { demographics: d, emergencyContact, health, dental, insurance, secondInsurance } = data;
  const { payment, notes } = data;
  const doctor = health?.physician;

  return (
    <>
      <Section title="About the patient">
        <Line label="Name">
          {join(`${d?.firstName ?? ''} ${d?.lastName ?? ''}`.trim())}
          {d?.preferredName ? ` (goes by ${d.preferredName})` : ''}
        </Line>
        <Line label="Date of birth">{d?.dateOfBirth}</Line>
        <Line label="Gender">{d?.gender && GENDERS[d.gender]}</Line>
        <Line label="Phone">{d?.phone}</Line>
        <Line label="Email">{d?.email}</Line>
        <Line label="Best way to reach">
          {d?.preferredContact && CONTACT_BY[d.preferredContact]}
        </Line>
        <Line label="Address">
          {join(d?.address?.street, d?.address?.city, d?.address?.state, d?.address?.zip)}
        </Line>
        <Line label="Referred by">{d?.referredBy}</Line>
        {d?.filledBy === 'other' && (
          <Line label="Form filled in by">
            {join(d.guardian?.name, d.guardian?.relationship, d.guardian?.phone)}
          </Line>
        )}
        <Line label="Emergency contact">
          {join(emergencyContact?.name, emergencyContact?.relationship, emergencyContact?.phone)}
        </Line>
      </Section>

      {form && (
        <Section title="Medical history">
          <Line label="Allergies">
            {health?.hasAllergies === 'no'
              ? 'None'
              : health?.allergies
                  ?.filter((a) => a.allergen.trim())
                  .map(
                    (a) =>
                      `${a.allergen}${a.reaction ? `: ${a.reaction}` : ''}${a.emergency ? ' (hard to breathe or emergency care)' : ''}`,
                  )
                  .join('\n')}
          </Line>
          <Line label="Medicines">
            {health?.takesMedications === 'no'
              ? 'None'
              : health?.medications
                  ?.filter((m) => m.name.trim())
                  .map((m) => join(m.name, m.dose, m.reason && `for ${m.reason}`))
                  .join('\n')}
          </Line>
          <Line label="Conditions, now or in the past">
            {health?.noConditions ? 'None of those listed' : health?.conditions?.join('\n')}
          </Line>
          {form.healthQuestions.map((q) => {
            const given = health?.answers?.find((a) => a.key === q.key);
            return (
              <Line key={q.key} label={q.label}>
                {given && (
                  <span className={given.answer === 'no' ? '' : 'font-semibold'}>
                    {ANSWERS[given.answer]}
                    {given.answer === 'yes' && given.details ? `. ${given.details}` : ''}
                  </span>
                )}
              </Line>
            );
          })}
          <Line label="Family doctor">
            {doctor?.none ? 'Does not have one' : join(doctor?.name, doctor?.phone)}
          </Line>
          <Line label="Specialists">{doctor?.specialists}</Line>
          <Line label="Last medical check-up">{doctor?.lastCheckup}</Line>
        </Section>
      )}

      {form && (
        <Section title="Dental history">
          <Line label="Reason for the visit">{dental?.reason}</Line>
          <Line label="What bothers them">{dental?.concerns?.join('\n')}</Line>
          <Line label="Previous dentist">{dental?.previousDentist}</Line>
          <Line label="Last dental visit">{dental?.lastVisit}</Line>
          <Line label="Last dental X-rays">{dental?.lastXrays}</Line>
        </Section>
      )}

      <Section title="Insurance and payment">
        {hasInsurance(insurance) ? (
          <InsuranceLines ins={insurance!} />
        ) : (
          <Line label="Insurance">None given</Line>
        )}
        {hasInsurance(secondInsurance) && (
          <>
            <Line label="Second plan">Yes</Line>
            <InsuranceLines ins={secondInsurance!} />
          </>
        )}
        {payment && (
          <Line label="Responsible for payment">
            {payment.responsible === 'other' ? join(payment.name, payment.phone) : 'The patient'}
          </Line>
        )}
      </Section>

      {notes && (
        <Section title="Notes">
          <Line label="Anything else">{notes}</Line>
        </Section>
      )}
    </>
  );
}
