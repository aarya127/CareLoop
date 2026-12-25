import type { Job } from 'bullmq';
import { prisma } from '@careloop/db';
import type { AppointmentReminderJobData } from '@careloop/shared';
import { remindersProcessor } from '../processors/reminders.processor';
import { automationConfig, sendableFilter } from './automation';
import { planReminders } from './plan';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Older unsent reminders stay unsent, so switching this on never sends a backlog. */
const MAX_AGE_MS = 2 * DAY_MS;
/** Keeps one run short. Anything left over goes out in the next run. */
const MAX_PER_RUN = 50;
const MAX_ATTEMPTS = 5;

/** Counts only: this is returned to the scheduler, so it must not describe patients. */
export interface ReminderRun {
  mode: 'off' | 'test' | 'live';
  sent: number;
  failed: number;
  /** Set when reminders are switched on but something they need is missing. */
  problem?: string;
}

/**
 * Creates and sends everything that is due, once, without the background worker or its
 * queue. Meant to be called on a schedule. Running it twice, or alongside the worker, is
 * safe: each reminder is claimed in the database before it is sent.
 */
export async function runReminders(now: Date = new Date()): Promise<ReminderRun> {
  const config = automationConfig();
  const result: ReminderRun = { mode: config.mode, sent: 0, failed: 0 };
  if (config.mode === 'off') return result;
  if (!config.practiceId) return { ...result, problem: 'REMINDERS_PRACTICE_ID is not set' };
  if (!process.env.SMTP_HOST) return { ...result, problem: 'SMTP_HOST is not set' };

  await planReminders(() => undefined, now, config);

  const due = await prisma.reminder.findMany({
    where: {
      practiceId: config.practiceId,
      ...sendableFilter(config.mode),
      channel: config.canText ? { in: ['sms', 'email'] } : 'email',
      scheduledAt: { gte: new Date(now.getTime() - MAX_AGE_MS), lte: now },
      OR: [
        { status: 'pending' },
        // A send that failed earlier, for example because the mail service was down.
        { status: 'failed', retryCount: { gte: 1, lt: MAX_ATTEMPTS } },
      ],
    },
    select: { id: true },
    orderBy: { scheduledAt: 'asc' },
    take: MAX_PER_RUN,
  });

  for (const { id } of due) {
    const job = { data: { reminderId: id, practiceId: config.practiceId }, log: () => undefined };
    try {
      await remindersProcessor(job as unknown as Job<AppointmentReminderJobData>);
    } catch {
      result.failed += 1; // the reason is saved on the reminder
    }
  }

  result.sent = await prisma.reminder.count({
    where: {
      id: { in: due.map((r) => r.id) },
      OR: [{ status: 'sent' }, { failReason: { startsWith: 'Test mode: sent' } }],
    },
  });
  return result;
}
