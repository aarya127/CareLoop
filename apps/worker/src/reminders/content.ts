/** Wording and contact choice for automatic reminders. */

export type Channel = 'sms' | 'email';

export interface Contact {
  channel: Channel;
  to: string;
}

const E164 = /^\+[1-9]\d{7,14}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

/**
 * Where to reach a patient. The preferred channel comes from the saved "profile"
 * record section, which imported patients may not have. Uses the preferred channel when
 * there is an address for it, otherwise the other one. A patient who asked for no
 * reminders ("none") gets none; "both" is sent as a text.
 */
export function pickContact(
  patient: { phoneE164: string | null; email: string | null },
  profile: unknown,
  canText: boolean,
): Contact | null {
  const { phoneE164 } = patient;
  const email = (patient.email ?? '').trim();
  const preferred = asRecord(asRecord(profile).preferences).appointment_reminder_method;

  if (preferred === 'none') return null;

  const sms: Contact | null =
    canText && phoneE164 && E164.test(phoneE164) ? { channel: 'sms', to: phoneE164 } : null;
  // Older builds saved made-up addresses ending in @careloop.local.
  const mail: Contact | null =
    EMAIL.test(email) && !email.endsWith('@careloop.local')
      ? { channel: 'email', to: email }
      : null;

  return preferred === 'email' ? (mail ?? sms) : (sms ?? mail);
}

const escapeHtml = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

function formatVisit(start: Date, timeZone: string): string {
  const format = (tz: string) =>
    new Intl.DateTimeFormat('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: tz,
      timeZoneName: 'short',
    }).format(start);
  try {
    return format(timeZone);
  } catch {
    return format('UTC'); // labelled as UTC, so the time shown is never wrong
  }
}

interface Clinic {
  name: string;
  phone: string;
  address: string | null;
}

/** Nothing about treatment is included: texts and emails can be read by others. */
function build(channel: Channel, subject: string, sentences: string[], clinic: Clinic) {
  if (channel === 'sms') {
    return { subject, body: [...sentences, 'Reply STOP to opt out of texts.'].join(' ') };
  }
  const footer = [
    [clinic.name, clinic.address, clinic.phone].filter(Boolean).join(', '),
    'To stop these messages, tell the clinic.',
  ];
  return {
    subject,
    body:
      sentences.map((s) => `<p>${escapeHtml(s)}</p>`).join('') +
      `<p><small>${footer.map(escapeHtml).join('<br>')}</small></p>`,
  };
}

export function appointmentContent(
  channel: Channel,
  input: { firstName: string; clinic: Clinic; start: Date; timeZone: string },
) {
  const { clinic } = input;
  return build(
    channel,
    `Reminder: your appointment at ${clinic.name}`,
    [
      `Hi ${input.firstName}, this is a reminder of your appointment at ${clinic.name} on ${formatVisit(input.start, input.timeZone)}.`,
      clinic.phone
        ? `To change it, call ${clinic.phone}.`
        : 'To change it, please contact the clinic.',
    ],
    clinic,
  );
}

export function recallContent(channel: Channel, input: { firstName: string; clinic: Clinic }) {
  const { clinic } = input;
  return build(
    channel,
    `Time to book your next visit at ${clinic.name}`,
    [
      `Hi ${input.firstName}, it's time to book your next visit at ${clinic.name}.`,
      clinic.phone ? `Call ${clinic.phone} to book.` : 'Please contact the clinic to book.',
    ],
    clinic,
  );
}
