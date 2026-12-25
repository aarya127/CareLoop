import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  reminderFind: vi.fn(),
  reminderUpdateMany: vi.fn(),
  twilioCreate: vi.fn(),
  sendMail: vi.fn(),
}));

vi.mock('@careloop/db', () => ({
  Prisma: {},
  prisma: {
    reminder: {
      findFirst: mocks.reminderFind,
      updateMany: mocks.reminderUpdateMany,
    },
    auditLog: { create: vi.fn(async () => ({})) },
  },
}));

vi.mock('twilio', () => ({
  default: vi.fn(() => ({ messages: { create: mocks.twilioCreate } })),
}));

vi.mock('nodemailer', () => ({
  default: { createTransport: vi.fn(() => ({ sendMail: mocks.sendMail })) },
}));

import Twilio from 'twilio';
import nodemailer from 'nodemailer';
import { remindersProcessor } from './reminders.processor';

function job(overrides: Record<string, unknown> = {}) {
  return {
    data: {
      reminderId: 'reminder-A',
      practiceId: 'practice-A',
      patientId: 'patient-A',
      appointmentId: 'appointment-A',
      channel: 'sms',
      reminderType: 'sms',
      to: '+19999999999',
      content: 'tampered content',
      ...overrides,
    },
    log: vi.fn(),
  } as any;
}

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

function stored(overrides: Record<string, unknown> = {}) {
  return {
    status: 'pending',
    patientId: 'patient-A',
    type: 'recall',
    channel: 'sms',
    metadata: { to: '+14165550100', body: 'Stored reminder' },
    scheduledAt: new Date(),
    practice: { timeZone: 'America/New_York' },
    appointment: null,
    ...overrides,
  };
}

describe('remindersProcessor queue isolation', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(Twilio).mockReturnValue({ messages: { create: mocks.twilioCreate } } as any);
    vi.mocked(nodemailer.createTransport).mockReturnValue({ sendMail: mocks.sendMail } as any);
    mocks.sendMail.mockResolvedValue({ messageId: 'mail-test' });
    delete process.env.REMINDERS_AUTOMATION;
    process.env.TWILIO_ACCOUNT_SID = 'AC-test';
    process.env.TWILIO_AUTH_TOKEN = 'token';
    process.env.TWILIO_PHONE_NUMBER = '+14165550199';
    mocks.reminderFind.mockResolvedValue(stored());
    mocks.reminderUpdateMany.mockResolvedValue({ count: 1 });
    mocks.twilioCreate.mockResolvedValue({ sid: 'SM-test' });
  });

  it('uses the tenant-owned database destination instead of queue content', async () => {
    await remindersProcessor(job());

    expect(mocks.reminderFind).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'reminder-A', practiceId: 'practice-A' } }),
    );
    expect(mocks.twilioCreate).toHaveBeenCalledWith({
      to: '+14165550100',
      from: '+14165550199',
      body: 'Stored reminder',
    });
    expect(mocks.reminderUpdateMany).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        where: expect.objectContaining({ practiceId: 'practice-A' }),
        data: expect.objectContaining({ status: 'sending' }),
      }),
    );
  });

  it.each(['cancelled', 'completed', 'sent'])('does not send %s reminders', async (status) => {
    mocks.reminderFind.mockResolvedValueOnce(stored({ status }));

    await remindersProcessor(job());
    expect(mocks.twilioCreate).not.toHaveBeenCalled();
    expect(mocks.reminderUpdateMany).not.toHaveBeenCalled();
  });

  it('leaves the wording alone when the reminder is only slightly late', async () => {
    mocks.reminderFind.mockResolvedValue(stored({ scheduledAt: new Date(Date.now() - 23 * HOUR) }));
    await remindersProcessor(job());
    expect(mocks.twilioCreate.mock.calls[0][0].body).toBe('Stored reminder');
  });

  it('tells the recipient when a text is overdue', async () => {
    const scheduledAt = new Date(Date.now() - 89 * DAY);
    mocks.reminderFind.mockResolvedValue(stored({ scheduledAt }));
    await remindersProcessor(job());
    const due = scheduledAt.toLocaleDateString('en-US', {
      dateStyle: 'long',
      timeZone: 'America/New_York',
    });
    expect(mocks.twilioCreate.mock.calls[0][0].body).toBe(
      `Overdue: this was due on ${due} and is not complete. Stored reminder`,
    );
  });

  it('tells the recipient when an email is overdue, even with a bad practice timezone', async () => {
    mocks.reminderFind.mockResolvedValue(
      stored({
        channel: 'email',
        metadata: { to: 'p@example.test', subject: 'Check-up', body: '<p>Hi</p>' },
        scheduledAt: new Date(Date.now() - 2 * DAY),
        practice: { timeZone: 'Not/AZone' },
      }),
    );
    await remindersProcessor(job());
    const mail = mocks.sendMail.mock.calls[0][0];
    expect(mail.subject).toBe('Overdue: Check-up');
    expect(mail.html).toMatch(/^<p><strong>Overdue: .*<\/strong><\/p><p>Hi<\/p>$/);
  });

  it('sends nothing past 90 days and leaves the reminder open for the Alerts tab', async () => {
    mocks.reminderFind.mockResolvedValue(stored({ scheduledAt: new Date(Date.now() - 91 * DAY) }));
    await remindersProcessor(job());
    expect(mocks.twilioCreate).not.toHaveBeenCalled();
    expect(mocks.reminderUpdateMany).not.toHaveBeenCalled();
  });

  it('cancels instead of sending when the appointment was cancelled', async () => {
    mocks.reminderFind.mockResolvedValue(
      stored({ appointment: { status: 'cancelled', start: new Date(Date.now() + DAY) } }),
    );
    await remindersProcessor(job());
    expect(mocks.twilioCreate).not.toHaveBeenCalled();
    expect(mocks.reminderUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { status: 'cancelled', failReason: 'Appointment was cancelled' },
      }),
    );
  });

  it.each([
    ['its appointment has passed', { status: 'confirmed', start: new Date(Date.now() - HOUR) }],
    ['it is late with no linked appointment', null],
  ])('drops an appointment reminder when %s', async (_case, appointment) => {
    mocks.reminderFind.mockResolvedValue(
      stored({
        type: 'appointment_reminder',
        scheduledAt: new Date(Date.now() - 2 * DAY),
        appointment,
      }),
    );
    await remindersProcessor(job());
    expect(mocks.twilioCreate).not.toHaveBeenCalled();
    expect(mocks.reminderUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { status: 'cancelled', failReason: 'Appointment has already passed' },
      }),
    );
  });

  it('sends a late reminder for an upcoming appointment without calling it overdue', async () => {
    mocks.reminderFind.mockResolvedValue(
      stored({
        type: 'appointment_reminder',
        scheduledAt: new Date(Date.now() - 2 * DAY),
        appointment: { status: 'confirmed', start: new Date(Date.now() + DAY) },
      }),
    );
    await remindersProcessor(job());
    expect(mocks.twilioCreate.mock.calls[0][0].body).toBe('Stored reminder');
  });

  it('does not retry a patient who has opted out of texts', async () => {
    mocks.twilioCreate.mockRejectedValue(Object.assign(new Error('Unsubscribed'), { code: 21610 }));
    await expect(remindersProcessor(job())).resolves.toBeUndefined();
    expect(mocks.reminderUpdateMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: { status: 'cancelled', failReason: 'Patient has opted out of texts' },
      }),
    );
  });

  it('in test mode never contacts the patient, even without a test address', async () => {
    process.env.REMINDERS_AUTOMATION = 'test';
    delete process.env.REMINDERS_TEST_SMS_TO;
    await remindersProcessor(job());
    expect(mocks.twilioCreate).not.toHaveBeenCalled();

    process.env.REMINDERS_TEST_SMS_TO = '+14165550177';
    await remindersProcessor(job());
    expect(mocks.twilioCreate.mock.calls.map(([message]) => message.to)).toEqual(['+14165550177']);
  });
});
