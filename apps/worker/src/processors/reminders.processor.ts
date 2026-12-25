import type { Job } from 'bullmq';
import Twilio from 'twilio';
import nodemailer from 'nodemailer';
import {
  APPOINTMENT_REMINDER_TYPE,
  REMINDER_LATE_AFTER_MS,
  reminderAlertCutoff,
} from '@careloop/shared';
import type { AppointmentReminderJobData } from '@careloop/shared';
import { prisma } from '@careloop/db';
import type { Prisma } from '@careloop/db';
import { automationConfig, maySend } from '../reminders/automation';
import { outdatedReason } from '../reminders/plan';

/** Twilio's code for a number that has replied STOP. */
const TWILIO_OPTED_OUT = 21610;

// ── Audit helper ─────────────────────────────────────────────────────────────

async function auditReminder(
  practiceId: string,
  eventType: string,
  outcome: string,
  meta: Prisma.InputJsonValue,
): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        practiceId,
        eventType,
        outcome,
        authMethod: 'system',
        metadata: meta,
      },
    });
  } catch {
    /* audit writes must never crash the worker */
  }
}

// ── Provider helpers ─────────────────────────────────────────────────────────

async function sendSms(to: string, body: string): Promise<string> {
  const accountSid = process.env.TWILIO_ACCOUNT_SID ?? '';
  const authToken = process.env.TWILIO_AUTH_TOKEN ?? '';
  const from = process.env.TWILIO_PHONE_NUMBER ?? '';
  if (!accountSid || !authToken || !from) throw new Error('Twilio credentials not configured');

  const client = Twilio(accountSid, authToken);
  const msg = await client.messages.create({ to, from, body });
  return msg.sid;
}

async function sendEmail(to: string, subject: string, html: string): Promise<string> {
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST ?? 'localhost',
    port: parseInt(process.env.SMTP_PORT ?? '1025', 10),
    secure: process.env.SMTP_PORT === '465',
    // With a real mail account, never send patient details or the password unencrypted.
    requireTLS: Boolean(process.env.SMTP_USER),
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
      : undefined,
  });
  const info = await transporter.sendMail({
    from: process.env.SMTP_FROM ?? 'CareLoop <no-reply@careloop.app>',
    to,
    subject,
    html,
  });
  return info.messageId as string;
}

// ── Overdue wording ──────────────────────────────────────────────────────────

function overdueNotice(dueAt: Date, timeZone: string): string {
  const format = (tz?: string) =>
    new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: tz }).format(dueAt);
  let due: string;
  try {
    due = format(timeZone);
  } catch {
    due = format('UTC'); // an invalid practice timezone must not block the send
  }
  return `Overdue: this was due on ${due} and is not complete.`;
}

// ── Processor ────────────────────────────────────────────────────────────────

/**
 * Processes queued reminder sends.
 * BullMQ will retry automatically (uses default attempts=3, exponential backoff)
 * on thrown errors, updating retryCount + failReason on each failure.
 */
export async function remindersProcessor(job: Job<AppointmentReminderJobData>): Promise<void> {
  const { reminderId, practiceId } = job.data;

  if (!reminderId) {
    job.log('No reminderId in job data — skipping DB update');
    return;
  }

  const reminder = await prisma.reminder.findFirst({
    where: { id: reminderId, practiceId },
    select: {
      status: true,
      patientId: true,
      type: true,
      channel: true,
      metadata: true,
      scheduledAt: true,
      practice: { select: { timeZone: true } },
      appointment: { select: { status: true, start: true } },
    },
  });
  if (!reminder) throw new Error(`Reminder ${reminderId} not found for practice`);
  if (['sent', 'cancelled', 'completed'].includes(reminder.status)) {
    job.log(`[reminder:${reminderId}] already ${reminder.status}; skipping`);
    return;
  }

  const config = automationConfig();
  if (!maySend(reminderId, config.mode)) {
    job.log(`[reminder:${reminderId}] automatic reminders are ${config.mode}; not sending`);
    return;
  }

  const isLate = Date.now() - reminder.scheduledAt.getTime() > REMINDER_LATE_AFTER_MS;
  const isAppointmentReminder = reminder.type === APPOINTMENT_REMINDER_TYPE;
  // Without a linked appointment the visit time is unknown, so a late one is dropped.
  const visitHasPassed =
    isAppointmentReminder &&
    (reminder.appointment ? reminder.appointment.start.getTime() < Date.now() : isLate);

  const cancelReason = visitHasPassed
    ? 'Appointment has already passed'
    : reminder.appointment?.status === 'cancelled'
      ? 'Appointment was cancelled'
      : await outdatedReason(reminderId, reminder, practiceId, reminder.patientId, config);
  if (cancelReason) {
    await prisma.reminder.updateMany({
      where: { id: reminderId, practiceId, status: { in: ['pending', 'failed'] } },
      data: { status: 'cancelled', failReason: cancelReason },
    });
    job.log(`[reminder:${reminderId}] ${cancelReason}; not sending`);
    return;
  }
  if (reminder.scheduledAt < reminderAlertCutoff()) {
    job.log(`[reminder:${reminderId}] more than 90 days overdue; shown as a portal alert instead`);
    return;
  }

  const claimed = await prisma.reminder.updateMany({
    where: { id: reminderId, practiceId, status: { in: ['pending', 'failed'] } },
    data: { status: 'sending', failReason: null },
  });
  if (claimed.count !== 1) {
    job.log(`[reminder:${reminderId}] already claimed; skipping duplicate job`);
    return;
  }

  // The database is authoritative. Queue data is only a record locator and
  // must never be able to redirect a message or replace its content.
  const metadata = (reminder.metadata ?? {}) as Record<string, unknown>;
  const to = typeof metadata.to === 'string' ? metadata.to : '';
  const content = typeof metadata.body === 'string' ? metadata.body : '';
  const subject = typeof metadata.subject === 'string' ? metadata.subject : undefined;
  // An upcoming visit is not overdue, even if its reminder is going out late.
  const notice =
    isLate && !isAppointmentReminder
      ? overdueNotice(reminder.scheduledAt, reminder.practice.timeZone)
      : '';
  const effectiveChannel = reminder.channel;
  if (!to) {
    await prisma.reminder.updateMany({
      where: { id: reminderId, practiceId, status: 'sending' },
      data: { status: 'failed', failReason: 'Reminder has no destination' },
    });
    throw new Error(`Reminder ${reminderId} has no destination`);
  }
  if (effectiveChannel !== 'sms' && effectiveChannel !== 'email') {
    await prisma.reminder.updateMany({
      where: { id: reminderId, practiceId, status: 'sending' },
      data: { status: 'failed', failReason: 'Reminder has unsupported channel' },
    });
    throw new Error(`Reminder ${reminderId} has unsupported channel`);
  }

  // In test mode no patient is ever contacted, whoever created the reminder.
  const testing = config.mode === 'test';
  const recipient = !testing
    ? to
    : effectiveChannel === 'sms'
      ? config.testSmsTo
      : config.testEmailTo;
  if (!recipient) {
    await prisma.reminder.updateMany({
      where: { id: reminderId, practiceId, status: 'sending' },
      data: {
        status: 'cancelled',
        failReason: `Test mode: no test ${effectiveChannel} address set`,
      },
    });
    job.log(`[reminder:${reminderId}] test mode without a test address; not sending`);
    return;
  }

  job.log(`[reminder:${reminderId}] Sending via ${effectiveChannel}`);

  try {
    let messageId: string;
    if (effectiveChannel === 'email') {
      messageId = await sendEmail(
        recipient,
        `${testing ? '[Test] ' : ''}${notice ? 'Overdue: ' : ''}${subject ?? 'Your appointment reminder'}`,
        `${notice ? `<p><strong>${notice}</strong></p>` : ''}${content || '<p>You have an upcoming appointment.</p>'}`,
      );
    } else {
      const text = content || 'You have an upcoming appointment.';
      messageId = await sendSms(
        recipient,
        `${testing ? '[Test] ' : ''}${notice ? `${notice} ` : ''}${text}`,
      );
    }

    await prisma.reminder.updateMany({
      where: { id: reminderId, practiceId, status: 'sending' },
      data: testing
        ? // The patient was not contacted, so their record must not say they were.
          { status: 'cancelled', failReason: 'Test mode: sent to the test address only' }
        : { status: 'sent', sentAt: new Date() },
    });

    void auditReminder(practiceId, 'reminder_sent', 'success', {
      reminderId,
      channel: effectiveChannel,
      messageId,
      ...(testing && { test: true }),
    } as Prisma.InputJsonValue);

    job.log(`[reminder:${reminderId}] Sent. messageId=${messageId}`);
  } catch (err) {
    if ((err as { code?: unknown } | null)?.code === TWILIO_OPTED_OUT) {
      // Trying again can never work, and the patient asked not to be texted.
      await prisma.reminder.updateMany({
        where: { id: reminderId, practiceId, status: 'sending' },
        data: { status: 'cancelled', failReason: 'Patient has opted out of texts' },
      });
      job.log(`[reminder:${reminderId}] recipient has opted out of texts`);
      return;
    }
    const reason = err instanceof Error ? err.message : String(err);
    await prisma.reminder
      .updateMany({
        where: { id: reminderId, practiceId, status: 'sending' },
        data: {
          status: 'failed',
          failReason: reason,
          retryCount: { increment: 1 },
        },
      })
      .catch(() => {}); // swallow so BullMQ can record the real error
    throw err; // re-throw so BullMQ applies retry/backoff
  }
}
