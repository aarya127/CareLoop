import type {
  AllergyEntry,
  EmergencyContactData,
  HealthAnswer,
  HealthData,
  InsuranceData,
  IntakeDraftData,
  IntakeForm,
  MedicationEntry,
  PhysicianData,
} from '@/types/intake';
import { hasInsurance, needsGuardian, type Errors } from '@/lib/intake/validate';
import { Choice, ErrorMsg, Group, Row, TextField, Tick, TickList, YES_NO } from './fields';

export interface SectionProps {
  data: IntakeDraftData;
  form: IntakeForm;
  errors: Errors;
  onChange: (changes: Partial<IntakeDraftData>) => void;
}

export function AboutSection({ data, errors, onChange }: SectionProps) {
  const d = data.demographics ?? {};
  const set = (changes: Partial<typeof d>) => onChange({ demographics: { ...d, ...changes } });
  const setAddress = (changes: Partial<NonNullable<typeof d.address>>) =>
    set({ address: { ...d.address, ...changes } });
  const setGuardian = (changes: EmergencyContactData) =>
    set({ filledBy: 'other', guardian: { ...d.guardian, ...changes } });
  const mustHaveGuardian = needsGuardian(d.dateOfBirth);
  const byOther = d.filledBy === 'other' || mustHaveGuardian;

  return (
    <div className="space-y-6">
      <Group
        title="The patient"
        hint="If you are filling this in for a child, enter their details."
      >
        <Row>
          <TextField
            label="First name"
            required
            maxLength={100}
            value={d.firstName}
            error={errors.firstName}
            onChange={(firstName) => set({ firstName })}
          />
          <TextField
            label="Last name"
            required
            maxLength={100}
            value={d.lastName}
            error={errors.lastName}
            onChange={(lastName) => set({ lastName })}
          />
        </Row>
        <Row>
          <TextField
            label="Preferred name"
            maxLength={100}
            value={d.preferredName}
            onChange={(preferredName) => set({ preferredName })}
          />
          <TextField
            label="Date of birth"
            required
            type="date"
            value={d.dateOfBirth}
            error={errors.dateOfBirth}
            onChange={(dateOfBirth) => set({ dateOfBirth })}
          />
        </Row>
        <Choice
          label="Gender (optional)"
          value={d.gender}
          options={[
            ['female', 'Female'],
            ['male', 'Male'],
            ['other', 'Another'],
            ['prefer_not_to_say', 'Prefer not to say'],
          ]}
          onChange={(gender) => set({ gender })}
        />
      </Group>

      <Group title="Who is filling in this form?">
        {mustHaveGuardian ? (
          <p className="text-sm text-muted-foreground">
            The patient is under 16, so a parent or guardian needs to fill in and sign this form.
          </p>
        ) : (
          <Choice
            label="I am"
            value={d.filledBy ?? 'self'}
            options={[
              ['self', 'The patient'],
              ['other', 'A parent, guardian or decision-maker'],
            ]}
            onChange={(filledBy) => set({ filledBy })}
          />
        )}
        {byOther && (
          <>
            <TextField
              label="Your full name"
              required
              value={d.guardian?.name}
              error={errors.guardianName}
              onChange={(name) => setGuardian({ name })}
            />
            <Row>
              <TextField
                label="Your relationship to the patient"
                required
                maxLength={80}
                value={d.guardian?.relationship}
                error={errors.guardianRelationship}
                onChange={(relationship) => setGuardian({ relationship })}
              />
              <TextField
                label="Your phone"
                required
                type="tel"
                maxLength={40}
                value={d.guardian?.phone}
                error={errors.guardianPhone}
                onChange={(phone) => setGuardian({ phone })}
              />
            </Row>
          </>
        )}
      </Group>

      <Group title="Contact details" hint="Give us at least one of phone or email.">
        <Row>
          <TextField
            label="Phone"
            type="tel"
            maxLength={40}
            placeholder="416 555 0123"
            value={d.phone}
            error={errors.phone}
            onChange={(phone) => set({ phone })}
          />
          <TextField
            label="Email"
            type="email"
            maxLength={254}
            value={d.email}
            error={errors.email}
            onChange={(email) => set({ email })}
          />
        </Row>
        <Choice
          label="Best way to reach you (optional)"
          value={d.preferredContact}
          options={[
            ['phone', 'Phone call'],
            ['text', 'Text'],
            ['email', 'Email'],
          ]}
          onChange={(preferredContact) => set({ preferredContact })}
        />
        <TextField
          label="Street address"
          required
          maxLength={200}
          value={d.address?.street}
          error={errors.street}
          onChange={(street) => setAddress({ street })}
        />
        <TextField
          label="City"
          required
          maxLength={100}
          value={d.address?.city}
          error={errors.city}
          onChange={(city) => setAddress({ city })}
        />
        <Row>
          <TextField
            label="Province"
            maxLength={100}
            placeholder="ON"
            value={d.address?.state}
            onChange={(state) => setAddress({ state })}
          />
          <TextField
            label="Postal code"
            maxLength={20}
            placeholder="M5V 2T6"
            value={d.address?.zip}
            onChange={(zip) => setAddress({ zip })}
          />
        </Row>
        <TextField
          label="Who referred you? (optional)"
          placeholder="A dentist, doctor or friend"
          value={d.referredBy}
          onChange={(referredBy) => set({ referredBy })}
        />
      </Group>
    </div>
  );
}

export function ContactsSection({ data, errors, onChange }: SectionProps) {
  const contact = data.emergencyContact ?? {};
  const doctor = data.health?.physician ?? {};
  const setContact = (changes: EmergencyContactData) =>
    onChange({ emergencyContact: { ...contact, ...changes } });
  const setDoctor = (changes: PhysicianData) =>
    onChange({ health: { ...data.health, physician: { ...doctor, ...changes } } });

  return (
    <div className="space-y-6">
      <Group title="Emergency contact">
        <TextField
          label="Full name"
          required
          value={contact.name}
          error={errors.emergencyName}
          onChange={(name) => setContact({ name })}
        />
        <Row>
          <TextField
            label="Relationship to the patient"
            maxLength={80}
            value={contact.relationship}
            onChange={(relationship) => setContact({ relationship })}
          />
          <TextField
            label="Phone"
            required
            type="tel"
            maxLength={40}
            value={contact.phone}
            error={errors.emergencyPhone}
            onChange={(phone) => setContact({ phone })}
          />
        </Row>
      </Group>

      <Group title="Your doctors">
        <Tick checked={doctor.none} onChange={(none) => setDoctor({ none })}>
          I do not have a family doctor
        </Tick>
        {!doctor.none && (
          <Row>
            <TextField
              label="Family doctor or clinic"
              required
              value={doctor.name}
              error={errors.physicianName}
              onChange={(name) => setDoctor({ name })}
            />
            <TextField
              label="Their phone"
              type="tel"
              maxLength={40}
              value={doctor.phone}
              onChange={(phone) => setDoctor({ phone })}
            />
          </Row>
        )}
        <TextField
          label="Medical specialists you see (optional)"
          multiline
          maxLength={500}
          placeholder="Name and what they treat"
          value={doctor.specialists}
          onChange={(specialists) => setDoctor({ specialists })}
        />
        <TextField
          label="Last medical check-up (optional)"
          maxLength={60}
          placeholder="About when, such as spring 2026"
          value={doctor.lastCheckup}
          onChange={(lastCheckup) => setDoctor({ lastCheckup })}
        />
      </Group>
    </div>
  );
}

/** Rows a patient can add to, such as one for each medicine. */
function EntryList<T>({
  entries,
  empty,
  addLabel,
  onChange,
  children,
}: {
  entries: T[];
  empty: T;
  addLabel: string;
  onChange: (entries: T[]) => void;
  children: (entry: T, update: (changes: Partial<T>) => void) => React.ReactNode;
}) {
  const rows = entries.length ? entries : [empty];
  const replace = (index: number, changes: Partial<T>) =>
    onChange(rows.map((row, i) => (i === index ? { ...row, ...changes } : row)));
  return (
    <div className="space-y-3">
      {rows.map((row, i) => (
        <div key={i} className="space-y-3 rounded-lg border p-3">
          {children(row, (changes) => replace(i, changes))}
          {rows.length > 1 && (
            <button
              type="button"
              className="text-xs text-destructive hover:underline"
              onClick={() => onChange(rows.filter((_, other) => other !== i))}
            >
              Remove
            </button>
          )}
        </div>
      ))}
      {rows.length < 40 && (
        <button
          type="button"
          className="text-sm font-medium text-primary hover:underline"
          onClick={() => onChange([...rows, empty])}
        >
          + {addLabel}
        </button>
      )}
    </div>
  );
}

const NO_MEDICATION: MedicationEntry = { name: '' };
const NO_ALLERGY: AllergyEntry = { allergen: '' };

export function HealthSection({ data, form, errors, onChange }: SectionProps) {
  const health = data.health ?? {};
  const set = (changes: HealthData) => onChange({ health: { ...health, ...changes } });
  const setAnswer = (key: string, changes: Partial<HealthAnswer>) => {
    const old = health.answers?.find((a) => a.key === key);
    const next = { key, answer: 'no', ...old, ...changes } as HealthAnswer;
    set({ answers: [...(health.answers ?? []).filter((a) => a.key !== key), next] });
  };

  return (
    <div className="space-y-6">
      <Group
        title="Medicines"
        hint="Include prescriptions, over-the-counter medicines, vitamins and herbal products."
      >
        <Choice
          label="Do you take any medicines?"
          required
          value={health.takesMedications}
          options={YES_NO}
          error={errors.medications}
          onChange={(takesMedications) => set({ takesMedications })}
        />
        {health.takesMedications === 'yes' && (
          <EntryList
            entries={health.medications ?? []}
            empty={NO_MEDICATION}
            addLabel="Add another medicine"
            onChange={(medications) => set({ medications })}
          >
            {(m, update) => (
              <>
                <Row>
                  <TextField
                    label="Medicine"
                    maxLength={200}
                    value={m.name}
                    onChange={(name) => update({ name })}
                  />
                  <TextField
                    label="Dose and how often"
                    maxLength={200}
                    placeholder="10 mg, once a day"
                    value={m.dose}
                    onChange={(dose) => update({ dose })}
                  />
                </Row>
                <TextField
                  label="What is it for?"
                  maxLength={300}
                  value={m.reason}
                  onChange={(reason) => update({ reason })}
                />
              </>
            )}
          </EntryList>
        )}
      </Group>

      <Group
        title="Allergies"
        hint="Such as penicillin, other medicines, dental freezing, latex, metals or food."
      >
        <Choice
          label="Do you have any allergies?"
          required
          value={health.hasAllergies}
          options={YES_NO}
          error={errors.allergies}
          onChange={(hasAllergies) => set({ hasAllergies })}
        />
        {health.hasAllergies === 'yes' && (
          <EntryList
            entries={health.allergies ?? []}
            empty={NO_ALLERGY}
            addLabel="Add another allergy"
            onChange={(allergies) => set({ allergies })}
          >
            {(a, update) => (
              <>
                <Row>
                  <TextField
                    label="Allergic to"
                    maxLength={200}
                    value={a.allergen}
                    onChange={(allergen) => update({ allergen })}
                  />
                  <TextField
                    label="What happens?"
                    maxLength={300}
                    placeholder="Rash, swelling…"
                    value={a.reaction}
                    onChange={(reaction) => update({ reaction })}
                  />
                </Row>
                <Tick checked={a.emergency} onChange={(emergency) => update({ emergency })}>
                  It made it hard to breathe, or needed emergency care
                </Tick>
              </>
            )}
          </EntryList>
        )}
      </Group>

      <Group title="Have you ever had any of these?">
        <TickList
          options={form.healthConditions}
          selected={health.conditions}
          onChange={(conditions) => set({ conditions, noConditions: false })}
        />
        <Tick
          checked={health.noConditions}
          onChange={(noConditions) => set({ noConditions, conditions: [] })}
        >
          <strong className="font-medium">None of these</strong>
        </Tick>
        <ErrorMsg msg={errors.conditions} />
      </Group>

      <Group
        title="Health questions"
        hint="Your answers are confidential. If you would rather talk about something in person, choose Not sure."
      >
        {form.healthQuestions.map((q) => {
          const given = health.answers?.find((a) => a.key === q.key);
          return (
            <div key={q.key} className="space-y-2">
              <Choice
                label={q.label}
                required
                value={given?.answer}
                options={[...YES_NO, ['unsure', 'Not sure']]}
                error={errors[q.key]}
                onChange={(answer) => setAnswer(q.key, { answer })}
              />
              {q.detail && given?.answer === 'yes' && (
                <TextField
                  label={q.detail}
                  multiline
                  maxLength={1000}
                  value={given.details}
                  onChange={(details) => setAnswer(q.key, { details })}
                />
              )}
            </div>
          );
        })}
      </Group>
    </div>
  );
}

export function DentalSection({ data, form, errors, onChange }: SectionProps) {
  const dental = data.dental ?? {};
  const set = (changes: typeof dental) => onChange({ dental: { ...dental, ...changes } });
  return (
    <div className="space-y-6">
      <Group title="Your visit">
        <TextField
          label="Why are you coming in?"
          required
          multiline
          maxLength={1000}
          placeholder="A check-up, a sore tooth…"
          value={dental.reason}
          error={errors.reason}
          onChange={(reason) => set({ reason })}
        />
        <p className="text-sm font-medium">Tick anything that bothers you</p>
        <TickList
          options={form.dentalConcerns}
          selected={dental.concerns}
          onChange={(concerns) => set({ concerns })}
        />
      </Group>
      <Group title="Past dental care (optional)">
        <TextField
          label="Previous dentist or clinic"
          value={dental.previousDentist}
          onChange={(previousDentist) => set({ previousDentist })}
        />
        <Row>
          <TextField
            label="Last dental visit"
            maxLength={60}
            placeholder="About when"
            value={dental.lastVisit}
            onChange={(lastVisit) => set({ lastVisit })}
          />
          <TextField
            label="Last dental X-rays"
            maxLength={60}
            placeholder="About when"
            value={dental.lastXrays}
            onChange={(lastXrays) => set({ lastXrays })}
          />
        </Row>
        <TextField
          label="Anything else we should know?"
          multiline
          maxLength={5000}
          value={data.notes}
          onChange={(notes) => onChange({ notes })}
        />
      </Group>
    </div>
  );
}

function InsuranceFields({
  ins,
  section,
  errors,
  onChange,
}: {
  ins: InsuranceData;
  section: 'insurance' | 'secondInsurance';
  errors: Errors;
  onChange: (ins: InsuranceData) => void;
}) {
  const set = (changes: InsuranceData) => onChange({ ...ins, ...changes });
  return (
    <>
      <Row>
        <TextField
          label="Insurance company"
          placeholder="Sun Life, Manulife, CDCP…"
          value={ins.payerName}
          error={errors[`${section}.payerName`]}
          onChange={(payerName) => set({ payerName })}
        />
        <TextField
          label="Plan name"
          value={ins.planName}
          onChange={(planName) => set({ planName })}
        />
      </Row>
      <Row>
        <TextField
          label="Group or policy number"
          maxLength={200}
          value={ins.groupNumber}
          onChange={(groupNumber) => set({ groupNumber })}
        />
        <TextField
          label="Member or certificate number"
          maxLength={200}
          value={ins.memberId}
          error={errors[`${section}.memberId`]}
          onChange={(memberId) => set({ memberId })}
        />
      </Row>
      {hasInsurance(ins) && (
        <>
          <Choice
            label="Whose plan is it?"
            value={ins.subscriber}
            options={[
              ['self', "The patient's"],
              ['other', "Someone else's"],
            ]}
            onChange={(subscriber) => set({ subscriber })}
          />
          {ins.subscriber === 'other' && (
            <>
              <TextField
                label="Plan member's full name"
                value={ins.subscriberName}
                onChange={(subscriberName) => set({ subscriberName })}
              />
              <Row>
                <TextField
                  label="Their relationship to the patient"
                  maxLength={80}
                  value={ins.subscriberRelationship}
                  onChange={(subscriberRelationship) => set({ subscriberRelationship })}
                />
                <TextField
                  label="Their date of birth"
                  type="date"
                  value={ins.subscriberDateOfBirth}
                  onChange={(subscriberDateOfBirth) => set({ subscriberDateOfBirth })}
                />
              </Row>
            </>
          )}
        </>
      )}
    </>
  );
}

export function PaymentSection({ data, errors, onChange }: SectionProps) {
  const payment = data.payment ?? {};
  const setPayment = (changes: typeof payment) => onChange({ payment: { ...payment, ...changes } });
  return (
    <div className="space-y-6">
      <Group
        title="Dental insurance"
        hint="Leave this blank if you have none. Please do not enter your health card number or social insurance number (SIN)."
      >
        <InsuranceFields
          section="insurance"
          ins={data.insurance ?? {}}
          errors={errors}
          onChange={(insurance) => onChange({ insurance })}
        />
      </Group>
      {hasInsurance(data.insurance) && (
        <Group title="Second insurance plan (optional)">
          <InsuranceFields
            section="secondInsurance"
            ins={data.secondInsurance ?? {}}
            errors={errors}
            onChange={(secondInsurance) => onChange({ secondInsurance })}
          />
        </Group>
      )}
      <Group title="Payment">
        <Choice
          label="Who is responsible for payment?"
          required
          value={payment.responsible}
          options={[
            ['self', 'The patient'],
            ['other', 'Someone else'],
          ]}
          error={errors.responsible}
          onChange={(responsible) => setPayment({ responsible })}
        />
        {payment.responsible === 'other' && (
          <Row>
            <TextField
              label="Their full name"
              required
              value={payment.name}
              error={errors.payerPerson}
              onChange={(name) => setPayment({ name })}
            />
            <TextField
              label="Their phone"
              type="tel"
              maxLength={40}
              value={payment.phone}
              onChange={(phone) => setPayment({ phone })}
            />
          </Row>
        )}
      </Group>
    </div>
  );
}
