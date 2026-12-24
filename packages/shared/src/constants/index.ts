export const APP_NAME = 'CareLoop';
export const APP_VERSION = '1.0.0';

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

export const APPOINTMENT_DURATION_MINUTES = 60;
export const REMINDER_LEAD_TIME_HOURS = 24;

export const SUPPORTED_LOCALES = ['en-CA', 'en-US', 'fr-CA'] as const;
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

export const CURRENCY = 'CAD';

export const REDIS_KEYS = {
  SESSION_PREFIX: 'session:',
  RATE_LIMIT_PREFIX: 'rl:',
  CACHE_ANALYTICS: 'cache:analytics:',
} as const;

export const QUEUE_NAMES = {
  REMINDERS: 'reminders',
  ANALYTICS: 'analytics-refresh',
  DOCUMENTS: 'document-cleanup',
  EXPORTS: 'exports',
  WEBHOOKS: 'webhooks',
  SCHEDULER: 'scheduler',
} as const;

/**
 * BullMQ job ID for sending one reminder. Every producer must use this so the
 * same reminder is only ever queued once. BullMQ rejects custom IDs like
 * `reminder:<id>`, so the separator must not be a colon.
 */
export const reminderJobId = (reminderId: string): string => `reminder-${reminderId}`;

const HOUR_MS = 60 * 60 * 1000;

/** A reminder sent more than this long after it was due is worded as overdue. */
export const REMINDER_LATE_AFTER_MS = 24 * HOUR_MS;

/**
 * Past this, a reminder is no longer sent. Whether or not it was ever delivered,
 * it is shown as an overdue task in the patient portal's Alerts tab until staff
 * complete or cancel it.
 */
export const REMINDER_ALERT_AFTER_MS = 90 * 24 * HOUR_MS;

/**
 * Appointment reminders are never "overdue tasks": once the visit has passed there
 * is nothing left to do, so they are neither sent late nor shown as alerts.
 */
export const APPOINTMENT_REMINDER_TYPE = 'appointment_reminder';

/** Reminders due before this moment belong in the Alerts tab, not in a message. */
export const reminderAlertCutoff = (now: Date = new Date()): Date =>
  new Date(now.getTime() - REMINDER_ALERT_AFTER_MS);

// Dead-letter queue — jobs moved here after all retries exhausted
export const DLQ_QUEUE_NAME = 'dead-letter' as const;
