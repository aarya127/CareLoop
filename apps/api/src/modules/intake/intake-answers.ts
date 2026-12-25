import type { IntakeDraftData } from './dto';
import { CONSENTS, GUARDIAN_UNDER_AGE, HEALTH_QUESTIONS } from './intake-form';

export function ageOn(dateOfBirth: string, today = new Date()): number {
  const [year, month, day] = dateOfBirth.split('-').map(Number);
  const beforeBirthday =
    today.getMonth() + 1 < month || (today.getMonth() + 1 === month && today.getDate() < day);
  return today.getFullYear() - year - (beforeBirthday ? 1 : 0);
}

/** The first thing a form still needs before it can be signed, in words for the patient. */
export function firstMissingAnswer(data: IntakeDraftData): string | null {
  const { demographics: d, emergencyContact, health, dental, payment, consent } = data;
  const filled = (value?: string) => Boolean(value?.trim());

  if (!filled(d?.address?.street) || !filled(d?.address?.city)) return 'Address is required';
  if (d?.filledBy !== 'other' && ageOn(d!.dateOfBirth!) < GUARDIAN_UNDER_AGE) {
    return `A parent or guardian must fill in this form for a patient under ${GUARDIAN_UNDER_AGE}`;
  }
  if (d?.filledBy === 'other') {
    const { name, relationship, phone } = d.guardian ?? {};
    if (!filled(name) || !filled(relationship) || !filled(phone)) {
      return 'Name, relationship and phone are required for the person filling in this form';
    }
  }
  if (!filled(emergencyContact?.name) || !filled(emergencyContact?.phone)) {
    return 'Emergency contact name and phone are required';
  }
  if (!filled(dental?.reason)) return 'Please tell us the reason for your visit';

  if (!health?.physician?.none && !filled(health?.physician?.name)) {
    return 'Family doctor is required, or tick that you do not have one';
  }
  if (!health?.takesMedications) return 'Please say whether you take any medicines';
  if (health.takesMedications === 'yes' && !health.medications?.some((m) => filled(m.name))) {
    return 'Please list the medicines you take';
  }
  if (!health.hasAllergies) return 'Please say whether you have any allergies';
  if (health.hasAllergies === 'yes' && !health.allergies?.some((a) => filled(a.allergen))) {
    return 'Please list your allergies';
  }
  if (!health.conditions?.length && !health.noConditions) {
    return 'Please tick any health conditions you have had, or "None of these"';
  }
  const answered = new Set(health.answers?.map((a) => a.key));
  if (HEALTH_QUESTIONS.some((q) => !answered.has(q.key))) {
    return 'Please answer every health question. "Not sure" is fine';
  }

  if (!payment?.responsible) return 'Please say who is responsible for payment';
  if (payment.responsible === 'other' && !filled(payment.name)) {
    return 'Name of the person responsible for payment is required';
  }
  if (CONSENTS.some((c) => c.required && consent?.[c.key] !== true)) {
    return 'Please read and agree to the required statements';
  }
  if (!filled(consent?.signedName)) return 'Please sign by typing your full name';
  return null;
}
