/**
 * Settings and row naming for automatic reminders.
 *
 * REMINDERS_AUTOMATION
 *   off  (default) nothing is created; reminders staff send by hand still go out.
 *   test reminders are created as usual, but every message the worker sends goes to
 *        REMINDERS_TEST_SMS_TO / REMINDERS_TEST_EMAIL_TO, never to a patient.
 *   live messages go to patients.
 */
export type AutomationMode = 'off' | 'test' | 'live';

export interface AutomationConfig {
  mode: AutomationMode;
  /** The one clinic automation runs for. Nothing is created without it. */
  practiceId: string;
  /** Shown to patients as the number to call. */
  clinicPhone: string;
  /** Texts cost money: without a Twilio account, everything goes by email. */
  canText: boolean;
  /** Also invite back patients who were never asked if they want reminders. */
  inviteUnanswered: boolean;
  testSmsTo: string;
  testEmailTo: string;
}

export function automationConfig(env: NodeJS.ProcessEnv = process.env): AutomationConfig {
  const value = (env.REMINDERS_AUTOMATION ?? '').trim().toLowerCase();
  return {
    // Anything unrecognised counts as off, so a typo can never start real sends.
    mode: value === 'live' || value === 'test' ? value : 'off',
    practiceId: (env.REMINDERS_PRACTICE_ID ?? '').trim(),
    clinicPhone: (env.CLINIC_PHONE ?? '').trim(),
    canText: Boolean(env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_PHONE_NUMBER),
    inviteUnanswered: (env.REMINDERS_INVITE_UNANSWERED ?? '').trim().toLowerCase() === 'true',
    testSmsTo: (env.REMINDERS_TEST_SMS_TO ?? '').trim(),
    testEmailTo: (env.REMINDERS_TEST_EMAIL_TO ?? '').trim(),
  };
}

/**
 * Automatic reminders have predictable IDs, so planning the same one twice is a no-op.
 * The mode is part of the ID: a test run never uses up a patient's real reminder.
 * IDs end up in BullMQ job IDs, which must not contain a colon.
 */
export const AUTO_PREFIX = 'auto-';
const modePrefix = (mode: 'test' | 'live') => `${AUTO_PREFIX}${mode}-`;

export const appointmentReminderId = (mode: 'test' | 'live', appointmentId: string, start: Date) =>
  `${modePrefix(mode)}appt-${appointmentId}-${start.getTime()}`;

export const recallReminderId = (mode: 'test' | 'live', patientId: string, lastVisit: Date) =>
  `${modePrefix(mode)}recall-${patientId}-${lastVisit.getTime()}`;

export const isAutomatic = (reminderId: string) => reminderId.startsWith(AUTO_PREFIX);

/** Automatic reminders only go out in the mode that created them. */
export const maySend = (reminderId: string, mode: AutomationMode) =>
  !isAutomatic(reminderId) || (mode !== 'off' && reminderId.startsWith(modePrefix(mode)));

/** The same rule as `maySend`, as a filter on the Reminder table. */
export const sendableFilter = (mode: AutomationMode) =>
  mode === 'off'
    ? { NOT: { id: { startsWith: AUTO_PREFIX } } }
    : { NOT: { id: { startsWith: modePrefix(mode === 'live' ? 'test' : 'live') } } };
