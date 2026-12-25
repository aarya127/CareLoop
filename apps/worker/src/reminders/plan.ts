import { prisma } from '@careloop/db';
import type { Prisma } from '@careloop/db';
import { APPOINTMENT_REMINDER_TYPE } from '@careloop/shared';
import {
  AUTO_PREFIX,
  appointmentReminderId,
  automationConfig,
  isAutomatic,
  recallReminderId,
} from './automation';
import type { AutomationConfig } from './automation';
import { mayRemind, reminderAnswers } from './consent';
import { appointmentContent, pickContact, recallContent } from './content';

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** Patients are reminded this long before a visit. */
export const REMIND_BEFORE_MS = 24 * HOUR_MS;
/** Closer to the visit than this, a reminder is no longer useful. */
const MIN_NOTICE_MS = 2 * HOUR_MS;
/** Patients are invited back this long after their last visit... */
export const RECALL_AFTER_MONTHS = 6;
/** ...but not when they have been away longer than this. */
export const RECALL_UNTIL_MONTHS = 18;
/** Keeps the first days after switching on, or after an import, from flooding the clinic with calls. */
export const RECALLS_PER_DAY = 25;

export const RECALL_TYPE = 'recall';
const NOT_ATTENDED = ['cancelled', 'no_show'];
/** Statuses that mean the patient was, or is about to be, contacted. */
const CONTACTED = ['pending', 'sending', 'sent', 'completed'];

type ActiveConfig = AutomationConfig & { mode: 'test' | 'live' };

interface PracticeInfo {
  id: string;
  name: string;
  address: string | null;
  timeZone: string;
}

function localTime(at: Date, timeZone: string): { hour: number; weekend: boolean } {
  const read = (tz: string) => {
    const parts = new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      hourCycle: 'h23',
      weekday: 'short',
      timeZone: tz,
    }).formatToParts(at);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
    return { hour: Number(get('hour')), weekend: ['Sat', 'Sun'].includes(get('weekday')) };
  };
  try {
    return read(timeZone);
  } catch {
    return read('America/New_York'); // the schema default
  }
}

/** The first moment at or after `at` that is between 8 AM and 8 PM at the clinic. */
export function nextDaytime(at: Date, timeZone: string): Date {
  const result = new Date(at);
  for (;;) {
    const { hour } = localTime(result, timeZone);
    if (hour >= 8 && hour < 20) return result;
    // Whole quarter hours, so this lands exactly on 8:00 in every time zone.
    result.setTime((Math.floor(result.getTime() / (15 * MINUTE_MS)) + 1) * 15 * MINUTE_MS);
  }
}

export function monthsBefore(from: Date, months: number): Date {
  const d = new Date(from);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - months);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, lastDay));
  return d;
}

async function loadPatients(practiceId: string, ids: string[]) {
  const patients = await prisma.patient.findMany({
    where: { practiceId, id: { in: ids } },
    select: {
      id: true,
      firstName: true,
      phoneE164: true,
      email: true,
      recordSections: { where: { section: 'profile' }, select: { payload: true } },
    },
  });
  return new Map(patients.map((p) => [p.id, p]));
}

/** When staff last moved the visit, as recorded by the appointments API. */
function movedAt(extended: unknown): number {
  const at = (extended as { rescheduledAt?: unknown } | null)?.rescheduledAt;
  return typeof at === 'string' ? Date.parse(at) || 0 : 0;
}

async function planAppointmentReminders(config: ActiveConfig, practice: PracticeInfo, now: Date) {
  const appointments = await prisma.appointment.findMany({
    where: {
      practiceId: practice.id,
      patientId: { not: null },
      status: { notIn: [...NOT_ATTENDED, 'completed'] },
      start: {
        gt: new Date(now.getTime() + MIN_NOTICE_MS),
        lte: new Date(now.getTime() + REMIND_BEFORE_MS),
      },
    },
    select: {
      id: true,
      patientId: true,
      start: true,
      createdAt: true,
      extended: true,
      reminders: {
        where: { type: APPOINTMENT_REMINDER_TYPE, status: { in: CONTACTED } },
        select: { id: true, createdAt: true },
      },
    },
  });

  const due = appointments.filter((a) => {
    const moved = movedAt(a.extended);
    // Booked less than a day ahead: the patient has only just been told the time.
    if (!moved && a.createdAt.getTime() > a.start.getTime() - REMIND_BEFORE_MS) return false;
    // Staff already reminded them by hand about this time.
    return !a.reminders.some((r) => !isAutomatic(r.id) && r.createdAt.getTime() >= moved);
  });
  const patientIds = due.map((a) => a.patientId!);
  const patients = await loadPatients(practice.id, patientIds);
  const answers = await reminderAnswers(practice.id, patientIds);

  const rows: Prisma.ReminderCreateManyInput[] = [];
  let unreachable = 0;
  let notAgreed = 0;
  for (const appointment of due) {
    if (!mayRemind('visit', answers.get(appointment.patientId!), config)) {
      notAgreed += 1;
      continue;
    }
    const patient = patients.get(appointment.patientId!);
    const contact =
      patient && pickContact(patient, patient.recordSections[0]?.payload ?? null, config.canText);
    if (!patient || !contact) {
      unreachable += 1;
      continue;
    }
    const scheduledAt = nextDaytime(now, practice.timeZone);
    if (scheduledAt.getTime() > appointment.start.getTime() - MIN_NOTICE_MS) continue;

    rows.push({
      id: appointmentReminderId(config.mode, appointment.id, appointment.start),
      practiceId: practice.id,
      patientId: patient.id,
      appointmentId: appointment.id,
      channel: contact.channel,
      type: APPOINTMENT_REMINDER_TYPE,
      scheduledAt,
      metadata: {
        to: contact.to,
        startsAt: appointment.start.toISOString(),
        ...appointmentContent(contact.channel, {
          firstName: patient.firstName,
          clinic: { name: practice.name, phone: config.clinicPhone, address: practice.address },
          start: appointment.start,
          timeZone: practice.timeZone,
        }),
      },
    });
  }
  const { count } = await prisma.reminder.createMany({ data: rows, skipDuplicates: true });
  return { created: count, unreachable, notAgreed };
}

async function planRecalls(config: ActiveConfig, practice: PracticeInfo, now: Date) {
  const { hour, weekend } = localTime(now, practice.timeZone);
  if (weekend || hour < 9 || hour >= 17) return { created: 0, unreachable: 0, notAgreed: 0 };

  const idPrefix = `${AUTO_PREFIX}${config.mode}-recall-`;
  const createdToday = await prisma.reminder.count({
    where: {
      practiceId: practice.id,
      id: { startsWith: idPrefix },
      createdAt: { gte: new Date(now.getTime() - DAY_MS) },
    },
  });
  const room = RECALLS_PER_DAY - createdToday;
  if (room <= 0) return { created: 0, unreachable: 0, notAgreed: 0 };

  // Nothing marks a visit as completed yet, so any past visit that was not
  // cancelled or missed counts as attended.
  const [visits, imported, booked, contacted] = await Promise.all([
    prisma.appointment.groupBy({
      by: ['patientId'],
      where: {
        practiceId: practice.id,
        patientId: { not: null },
        status: { notIn: NOT_ATTENDED },
        start: { lt: now },
      },
      _max: { start: true },
    }),
    // Visits in the clinic's old system are imported as a date, not as appointments.
    prisma.patient.findMany({
      where: { practiceId: practice.id, previousLastVisit: { lt: now } },
      select: { id: true, previousLastVisit: true },
    }),
    prisma.appointment.findMany({
      where: {
        practiceId: practice.id,
        patientId: { not: null },
        status: { notIn: NOT_ATTENDED },
        start: { gte: now },
      },
      distinct: ['patientId'],
      select: { patientId: true },
    }),
    // Includes invitations staff sent by hand, and ones staff cancelled.
    prisma.reminder.findMany({
      where: {
        practiceId: practice.id,
        type: RECALL_TYPE,
        NOT: { id: { startsWith: `${AUTO_PREFIX}${config.mode === 'live' ? 'test' : 'live'}-` } },
        createdAt: { gte: monthsBefore(now, RECALL_AFTER_MONTHS) },
      },
      select: { patientId: true },
    }),
  ]);

  const lastVisits = new Map(visits.map((v) => [v.patientId!, v._max.start!]));
  for (const { id, previousLastVisit } of imported) {
    const known = lastVisits.get(id);
    if (!known || previousLastVisit! > known) lastVisits.set(id, previousLastVisit!);
  }

  const skip = new Set([...booked, ...contacted].map((row) => row.patientId));
  const newest = monthsBefore(now, RECALL_AFTER_MONTHS);
  const oldest = monthsBefore(now, RECALL_UNTIL_MONTHS);
  const due = [...lastVisits]
    .map(([patientId, lastVisit]) => ({ patientId, lastVisit }))
    .filter((v) => !skip.has(v.patientId) && v.lastVisit <= newest && v.lastVisit >= oldest)
    // Most recently due first: they are the likeliest to come back.
    .sort((a, b) => b.lastVisit.getTime() - a.lastVisit.getTime());
  const patientIds = due.map((v) => v.patientId);
  const patients = await loadPatients(practice.id, patientIds);
  const answers = await reminderAnswers(practice.id, patientIds);

  const rows: Prisma.ReminderCreateManyInput[] = [];
  let unreachable = 0;
  let notAgreed = 0;
  for (const { patientId, lastVisit } of due) {
    if (rows.length >= room) break;
    if (!mayRemind('recall', answers.get(patientId), config)) {
      notAgreed += 1;
      continue;
    }
    const patient = patients.get(patientId);
    const contact =
      patient && pickContact(patient, patient.recordSections[0]?.payload ?? null, config.canText);
    if (!patient || !contact) {
      unreachable += 1;
      continue;
    }
    rows.push({
      id: recallReminderId(config.mode, patientId, lastVisit),
      practiceId: practice.id,
      patientId,
      channel: contact.channel,
      type: RECALL_TYPE,
      scheduledAt: now,
      metadata: {
        to: contact.to,
        ...recallContent(contact.channel, {
          firstName: patient.firstName,
          clinic: { name: practice.name, phone: config.clinicPhone, address: practice.address },
        }),
      },
    });
  }
  const { count } = await prisma.reminder.createMany({ data: rows, skipDuplicates: true });
  return { created: count, unreachable, notAgreed };
}

/**
 * Closes invitations once the patient has booked. Otherwise a sent one would show up
 * in the portal's Alerts tab 90 days later, asking them to book again.
 */
async function completeAnsweredRecalls(practice: PracticeInfo) {
  const open = await prisma.reminder.findMany({
    where: {
      practiceId: practice.id,
      type: RECALL_TYPE,
      id: { startsWith: AUTO_PREFIX },
      status: 'sent',
    },
    select: { id: true, patientId: true, createdAt: true },
  });
  if (open.length === 0) return;

  const latestBooking = await prisma.appointment.groupBy({
    by: ['patientId'],
    where: {
      practiceId: practice.id,
      patientId: { in: open.map((r) => r.patientId) },
      status: { not: 'cancelled' },
    },
    _max: { createdAt: true },
  });
  const bookedAt = new Map(latestBooking.map((b) => [b.patientId, b._max.createdAt!]));
  const answered = open.filter((r) => {
    const booked = bookedAt.get(r.patientId);
    return booked && booked > r.createdAt;
  });
  if (answered.length === 0) return;
  await prisma.reminder.updateMany({
    where: { practiceId: practice.id, id: { in: answered.map((r) => r.id) }, status: 'sent' },
    data: { status: 'completed' },
  });
}

/** Creates the reminders that are due now. Safe to run as often as you like. */
export async function planReminders(
  log: (message: string) => void,
  now: Date = new Date(),
  config: AutomationConfig = automationConfig(),
): Promise<void> {
  if (config.mode === 'off') return;
  if (!config.practiceId) {
    log('[reminder-plan] REMINDERS_PRACTICE_ID is not set; nothing planned');
    return;
  }
  const practice = await prisma.practice.findUnique({
    where: { id: config.practiceId },
    select: { id: true, name: true, address: true, timeZone: true },
  });
  if (!practice) {
    log(`[reminder-plan] practice ${config.practiceId} not found; nothing planned`);
    return;
  }

  const active = config as ActiveConfig;
  await completeAnsweredRecalls(practice);
  const visits = await planAppointmentReminders(active, practice, now);
  const recalls = await planRecalls(active, practice, now);
  log(
    `[reminder-plan] mode=${config.mode} visits=${visits.created} recalls=${recalls.created} ` +
      `no-contact-details=${visits.unreachable + recalls.unreachable} ` +
      `no-permission=${visits.notAgreed + recalls.notAgreed}`,
  );
}

/**
 * Why an automatic reminder should no longer go out, or null if it still should.
 * Checked right before sending, because the visit or the patient's answer can change
 * after planning.
 */
export async function outdatedReason(
  reminderId: string,
  reminder: {
    type: string;
    metadata: unknown;
    appointment: { start: Date } | null;
  },
  practiceId: string,
  patientId: string,
  config: AutomationConfig,
): Promise<string | null> {
  if (!isAutomatic(reminderId)) return null;
  const kind = reminder.type === RECALL_TYPE ? 'recall' : 'visit';
  const answers = await reminderAnswers(practiceId, [patientId]);
  const patient = (await loadPatients(practiceId, [patientId])).get(patientId);
  const optedOut =
    patient && !pickContact(patient, patient.recordSections[0]?.payload ?? null, true);
  if (optedOut || !mayRemind(kind, answers.get(patientId), config)) {
    return 'Patient has not agreed to reminders';
  }
  if (reminder.type === APPOINTMENT_REMINDER_TYPE) {
    const startsAt = (reminder.metadata as { startsAt?: string } | null)?.startsAt;
    return reminder.appointment?.start.toISOString() === startsAt
      ? null
      : 'Appointment was moved or removed';
  }
  if (reminder.type === RECALL_TYPE) {
    const booked = await prisma.appointment.findFirst({
      where: {
        practiceId,
        patientId,
        status: { notIn: NOT_ATTENDED },
        start: { gte: new Date() },
      },
      select: { id: true },
    });
    return booked ? 'Patient has already booked' : null;
  }
  return null;
}
