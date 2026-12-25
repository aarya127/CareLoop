import type { IntakeDraftData, IntakeForm, InsuranceData } from '../../types/intake';
import { toE164 } from '../utils/phone';

/** Younger patients need a parent or guardian to fill in the form. The API checks this too. */
export const GUARDIAN_UNDER_AGE = 16;

export type Errors = Record<string, string>;

export function ageOn(dateOfBirth: string, today = new Date()): number {
  const [year, month, day] = dateOfBirth.split('-').map(Number);
  const beforeBirthday =
    today.getMonth() + 1 < month || (today.getMonth() + 1 === month && today.getDate() < day);
  return today.getFullYear() - year - (beforeBirthday ? 1 : 0);
}

export const needsGuardian = (dateOfBirth?: string) =>
  Boolean(dateOfBirth) && ageOn(dateOfBirth!) < GUARDIAN_UNDER_AGE;

export const hasInsurance = (ins?: InsuranceData) =>
  Boolean(ins?.payerName || ins?.memberId || ins?.planName || ins?.groupNumber);

const blank = (value?: string) => !value?.trim();

export function validateAbout({ demographics: d = {} }: IntakeDraftData): Errors {
  const errors: Errors = {};
  if (blank(d.firstName)) errors.firstName = 'First name is required';
  if (blank(d.lastName)) errors.lastName = 'Last name is required';
  if (!d.dateOfBirth) errors.dateOfBirth = 'Date of birth is required';
  if (blank(d.email) && blank(d.phone)) {
    errors.email = 'Provide email or phone';
    errors.phone = 'Provide email or phone';
  }
  if (!blank(d.phone) && !toE164(d.phone!)) {
    errors.phone = 'Enter the number with its area code, such as 416 555 0123';
  }
  if (blank(d.address?.street)) errors.street = 'Street address is required';
  if (blank(d.address?.city)) errors.city = 'City is required';
  if (d.filledBy === 'other' || needsGuardian(d.dateOfBirth)) {
    if (blank(d.guardian?.name)) errors.guardianName = 'Your name is required';
    if (blank(d.guardian?.relationship)) errors.guardianRelationship = 'Relationship is required';
    if (blank(d.guardian?.phone)) errors.guardianPhone = 'Your phone is required';
  }
  return errors;
}

export function validateContacts({ emergencyContact, health }: IntakeDraftData): Errors {
  const errors: Errors = {};
  if (blank(emergencyContact?.name)) errors.emergencyName = 'Name is required';
  if (blank(emergencyContact?.phone)) errors.emergencyPhone = 'Phone is required';
  if (!health?.physician?.none && blank(health?.physician?.name)) {
    errors.physicianName = 'Enter your doctor, or tick that you do not have one';
  }
  return errors;
}

export function validateHealth({ health = {} }: IntakeDraftData, form: IntakeForm): Errors {
  const errors: Errors = {};
  if (!health.takesMedications) errors.medications = 'Please choose Yes or No';
  else if (health.takesMedications === 'yes' && !health.medications?.some((m) => !blank(m.name))) {
    errors.medications = 'Please list at least one medicine';
  }
  if (!health.hasAllergies) errors.allergies = 'Please choose Yes or No';
  else if (health.hasAllergies === 'yes' && !health.allergies?.some((a) => !blank(a.allergen))) {
    errors.allergies = 'Please list at least one allergy';
  }
  if (!health.conditions?.length && !health.noConditions) {
    errors.conditions = 'Tick any that apply, or "None of these"';
  }
  for (const { key } of form.healthQuestions) {
    if (!health.answers?.some((a) => a.key === key)) errors[key] = 'Please choose an answer';
  }
  return errors;
}

export function validateDental({ dental }: IntakeDraftData): Errors {
  return blank(dental?.reason) ? { reason: 'Please tell us why you are visiting' } : {};
}

export function validatePayment(data: IntakeDraftData): Errors {
  const errors: Errors = {};
  for (const section of ['insurance', 'secondInsurance'] as const) {
    const ins = data[section];
    if (!hasInsurance(ins)) continue;
    if (blank(ins?.payerName)) errors[`${section}.payerName`] = 'Insurance company is required';
    if (blank(ins?.memberId)) errors[`${section}.memberId`] = 'Member number is required';
  }
  if (!data.payment?.responsible) errors.responsible = 'Please choose one';
  else if (data.payment.responsible === 'other' && blank(data.payment.name)) {
    errors.payerPerson = 'Name is required';
  }
  return errors;
}

export function validateConsent({ consent }: IntakeDraftData, form: IntakeForm): Errors {
  const errors: Errors = {};
  for (const { key, required } of form.consents) {
    if (required && !consent?.[key]) errors[key] = 'Please tick this to continue';
  }
  if (blank(consent?.signedName)) errors.signedName = 'Please type your full name to sign';
  return errors;
}
