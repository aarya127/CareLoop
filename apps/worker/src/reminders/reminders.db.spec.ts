import { createCipheriv, createHash, randomBytes } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const sent = vi.hoisted(() => ({ sms: vi.fn(), email: vi.fn(), add: vi.fn() }));
// Real database, fake providers: nothing here can reach a phone or an inbox.
vi.mock('twilio', () => ({ default: () => ({ messages: { create: sent.sms } }) }));
vi.mock('nodemailer', () => ({ default: { createTransport: () => ({ sendMail: sent.email }) } }));
vi.mock('ioredis', () => ({ default: vi.fn() }));
vi.mock('bullmq', () => ({ Queue: vi.fn(() => ({ add: sent.add })) }));

import { prisma } from '@careloop/db';
import { reminderScanProcessor } from '../processors/reminder-scan.processor';
import { remindersProcessor } from '../processors/reminders.processor';
import { runReminders } from './run';
import { monthsBefore, planReminders, RECALLS_PER_DAY } from './plan';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const P = 'auto-reminders-spec';
/** The coming Wednesday at 11 AM in Toronto (always on standard or daylight time). */
const NOW = (() => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + ((3 - d.getUTCDay() + 7) % 7 || 7));
  d.setUTCHours(16, 0, 0, 0);
  return d;
})();

const config = (over = {}) => ({
  mode: 'live' as 'off' | 'test' | 'live',
  practiceId: P,
  clinicPhone: '+14165550111',
  canText: true,
  inviteUnanswered: true,
  testSmsTo: '+14165550199',
  testEmailTo: 'tester@example.test',
  ...over,
});
const plan = (over = {}, now = NOW) => planReminders(() => undefined, now, config(over));
const rows = () => prisma.reminder.findMany({ where: { practiceId: P }, orderBy: { id: 'asc' } });

async function patient(id: string, over: Record<string, unknown> = {}, profile?: object) {
  await prisma.patient.create({
    data: {
      id: `${P}-${id}`,
      practiceId: P,
      firstName: id,
      lastName: 'Test',
      phoneE164: `+1416555${String(1000 + (await prisma.patient.count({ where: { practiceId: P } })))}`,
      ...over,
      ...(profile && { recordSections: { create: { section: 'profile', payload: profile } } }),
    },
  });
  return `${P}-${id}`;
}
let n = 0;
const visit = (patientId: string, start: Date, over: Record<string, unknown> = {}) =>
  prisma.appointment.create({
    data: {
      id: `${P}-a${n++}`,
      practiceId: P,
      patientId,
      userId: `${P}-user`,
      providerId: `${P}-provider`,
      title: 'Root canal',
      start,
      end: new Date(start.getTime() + HOUR),
      createdAt: new Date(start.getTime() - 30 * DAY),
      ...over,
    },
  });
const monthsAgo = (m: number) => new Date(monthsBefore(NOW, m).getTime() - DAY);

/** The same format as the API's encryptSensitiveField. */
function encrypt(text: string) {
  const iv = randomBytes(12);
  const key = createHash('sha256').update(process.env.ENCRYPTION_KEY!).digest();
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return `v1:${Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64')}`;
}
const signedForm = (patientId: string, answers: object, daysAgo = 0) =>
  prisma.intakeSubmission.create({
    data: {
      practiceId: P,
      patientId,
      formType: 'new_patient',
      data: { enc: encrypt(JSON.stringify(answers)) },
      submittedAt: new Date(Date.now() - daysAgo * DAY),
    },
  });
const yes = { consent: { reminders: true } };
const no = { consent: { privacy: true } };

async function send(id: string) {
  await remindersProcessor({ data: { reminderId: id, practiceId: P }, log: vi.fn() } as any);
  return prisma.reminder.findUniqueOrThrow({ where: { id } });
}

// This writes rows, so it only ever runs against a database on this machine.
const localDb = /@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL ?? '');

describe.skipIf(!localDb)('automatic reminders', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    vi.stubEnv('TWILIO_ACCOUNT_SID', 'AC-test');
    vi.stubEnv('TWILIO_AUTH_TOKEN', 'x');
    vi.stubEnv('TWILIO_PHONE_NUMBER', '+14165550100');
    sent.sms.mockResolvedValue({ sid: 'SM' });
    sent.email.mockResolvedValue({ messageId: 'M' });
    await prisma.practice.deleteMany({ where: { id: P } });
    await prisma.practice.create({
      data: {
        id: P,
        name: 'Maple & Sons Dental',
        timeZone: 'America/Toronto',
        users: { create: { id: `${P}-user`, email: `${P}@example.test` } },
        providers: { create: { id: `${P}-provider`, name: 'Dr. Test' } },
      },
    });
  });
  afterAll(async () => {
    await prisma.practice.deleteMany({ where: { id: P } });
    await prisma.$disconnect();
  });

  it('creates nothing when off, or when no clinic is chosen', async () => {
    await visit(await patient('Ana'), new Date(NOW.getTime() + 20 * HOUR));
    await plan({ mode: 'off' });
    await plan({ practiceId: '' });
    expect(await rows()).toHaveLength(0);
  });

  it('reminds once about a visit in the next day, with no treatment details', async () => {
    const ana = await patient('Ana');
    await visit(ana, new Date(NOW.getTime() + 24 * HOUR));
    await visit(ana, new Date(NOW.getTime() + 25 * HOUR));
    await plan();
    await plan();
    const [row, ...rest] = await rows();
    expect(rest).toHaveLength(0);
    const { body } = row.metadata as { body: string };
    expect(row.channel).toBe('sms');
    expect(body).toMatch(
      /^Hi Ana, this is a reminder of your appointment at Maple & Sons Dental on /,
    );
    expect(body).toMatch(/(11:00|12:00) [AP]M E[SD]T\. To change it, call \+14165550111\./);
    expect(body).not.toContain('Root canal');
  });

  it('skips visits that are cancelled, just booked, or already reminded by hand', async () => {
    const start = new Date(NOW.getTime() + 20 * HOUR);
    await visit(await patient('Cancelled'), start, { status: 'cancelled' });
    await visit(await patient('JustBooked'), start, { createdAt: NOW });
    const byHand = await visit(await patient('ByHand'), start);
    await prisma.reminder.create({
      data: {
        practiceId: P,
        patientId: byHand.patientId!,
        appointmentId: byHand.id,
        channel: 'sms',
        type: 'appointment_reminder',
        status: 'sent',
        scheduledAt: NOW,
      },
    });
    await plan();
    expect((await rows()).filter((r) => r.id.startsWith('auto-'))).toHaveLength(0);
  });

  it('respects the saved contact choice', async () => {
    const start = new Date(NOW.getTime() + 20 * HOUR);
    const pref = (m: string) => ({ preferences: { appointment_reminder_method: m } });
    await visit(await patient('Mail', { email: 'm@example.test' }, pref('email')), start);
    await visit(await patient('NoMail', { email: 'no.mail@careloop.local' }, pref('email')), start);
    await visit(await patient('Nothing', { email: 'n@example.test' }, pref('none')), start);
    await visit(await patient('Unreachable', { phoneE164: null }), start);
    await plan();
    const to = (await rows()).map((r) => [r.patientId.split('-').pop(), r.channel]);
    expect(to.sort()).toEqual([
      ['Mail', 'email'],
      ['NoMail', 'sms'],
    ]);
    const mail = (await rows()).find((r) => r.channel === 'email')!;
    expect((mail.metadata as any).body).toContain('Maple &amp; Sons');
  });

  it('uses only email when there is no texting account', async () => {
    const start = new Date(NOW.getTime() + 20 * HOUR);
    await visit(await patient('Both', { email: 'both@example.test' }), start);
    await visit(await patient('PhoneOnly'), start);
    await plan({ canText: false });
    expect((await rows()).map((r) => [r.patientId, r.channel])).toEqual([[`${P}-Both`, 'email']]);
  });

  it('asks the sign-up form before sending visit reminders and invitations', async () => {
    vi.stubEnv('ENCRYPTION_KEY', 'spec-key');
    for (const [kind, start] of [
      ['Visit', new Date(NOW.getTime() + 20 * HOUR)],
      ['Recall', monthsAgo(7)],
    ] as const) {
      const person = async (name: string) => {
        const id = await patient(`${kind}-${name}`);
        await visit(id, start);
        return id;
      };
      await signedForm(await person('Yes'), yes);
      await signedForm(await person('No'), no);
      const changed = await person('ChangedToNo');
      await signedForm(changed, yes, 9);
      await signedForm(changed, no, 1);
      await signedForm(await person('OldForm'), { demographics: {} });
      await person('NeverAsked');
      const unreadable = await signedForm(await person('Unreadable'), yes);
      await prisma.intakeSubmission.update({
        where: { id: unreadable.id },
        data: { data: { enc: 'v1:AAAA' } },
      });
    }
    const names = async () => (await rows()).map((r) => r.patientId.replace(`${P}-`, '')).sort();

    await plan({ inviteUnanswered: false });
    expect(await names()).toEqual(['Recall-Yes', 'Visit-NeverAsked', 'Visit-OldForm', 'Visit-Yes']);
    await plan({ inviteUnanswered: true });
    expect((await names()).filter((n) => n.startsWith('Recall'))).toEqual([
      'Recall-NeverAsked',
      'Recall-OldForm',
      'Recall-Yes',
    ]);
  });

  it('does not send once the patient has said no, even if already planned', async () => {
    vi.stubEnv('ENCRYPTION_KEY', 'spec-key');
    vi.stubEnv('REMINDERS_AUTOMATION', 'live');
    const start = new Date(NOW.getTime() + 20 * HOUR);
    await visit(await patient('FormNo'), start);
    await visit(await patient('StaffNo'), start);
    await plan();
    await signedForm(`${P}-FormNo`, no);
    await prisma.patientRecordSection.create({
      data: {
        patientId: `${P}-StaffNo`,
        section: 'profile',
        payload: { preferences: { appointment_reminder_method: 'none' } },
      },
    });
    for (const r of await rows()) expect((await send(r.id)).status).toBe('cancelled');
    expect(sent.sms).not.toHaveBeenCalled();
  });

  it('one run plans and sends everything due, and a repeat sends nothing', async () => {
    vi.stubEnv('REMINDERS_PRACTICE_ID', P);
    vi.stubEnv('SMTP_HOST', 'localhost');
    vi.stubEnv('TWILIO_ACCOUNT_SID', ''); // email only, as on the free setup
    await visit(
      await patient('Ana', { email: 'ana@example.test' }),
      new Date(NOW.getTime() + 20 * HOUR),
    );
    const old = { practiceId: P, patientId: `${P}-Ana`, channel: 'email', type: 'recall' };
    const metadata = { to: 'ana@example.test', body: 'x' };
    await prisma.reminder.create({
      data: { ...old, metadata, id: `${P}-old`, scheduledAt: new Date(NOW.getTime() - 5 * DAY) },
    });

    expect(await runReminders(NOW)).toEqual({ mode: 'off', sent: 0, failed: 0 });
    vi.stubEnv('REMINDERS_AUTOMATION', 'live');
    sent.email.mockRejectedValueOnce(new Error('mail service down'));
    expect(await runReminders(NOW)).toEqual({ mode: 'live', sent: 0, failed: 1 });
    expect(await runReminders(NOW)).toEqual({ mode: 'live', sent: 1, failed: 0 });
    expect(await runReminders(NOW)).toEqual({ mode: 'live', sent: 0, failed: 0 });
    expect(sent.email).toHaveBeenCalledTimes(2);
    vi.stubEnv('REMINDERS_PRACTICE_ID', '');
    expect(await runReminders(NOW)).toMatchObject({ problem: expect.any(String) });
  });

  it('waits for morning rather than texting at night', async () => {
    const night = new Date(NOW.getTime() + 15 * HOUR); // 2 or 3 AM in Toronto
    await visit(await patient('Ana'), new Date(night.getTime() + 15 * HOUR));
    await plan({}, night);
    const [row] = await rows();
    const hour = row.scheduledAt.toLocaleString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      timeZone: 'America/Toronto',
    });
    expect(hour).toBe('8:00 AM');
  });

  it('invites back only patients who are due and have nothing booked', async () => {
    await visit(await patient('Due'), monthsAgo(6));
    await visit(await patient('Recent'), monthsAgo(3));
    await visit(await patient('LongGone'), monthsAgo(19));
    await visit(await patient('Missed'), monthsAgo(7), { status: 'no_show' });
    const booked = await patient('Booked');
    await visit(booked, monthsAgo(7));
    await visit(booked, new Date(NOW.getTime() + 40 * DAY));
    await plan();
    await plan();
    expect((await rows()).map((r) => r.patientId)).toEqual([`${P}-Due`]);
  });

  it('uses the last visit from the old system for imported patients', async () => {
    const imported = (id: string, months: number, over = {}) =>
      patient(id, { previousLastVisit: monthsAgo(months), ...over });
    await imported('Due', 7, { phoneE164: null, email: 'due@example.test' });
    await imported('Recent', 2);
    await imported('LongGone', 30);
    await visit(await imported('SeenSince', 8), monthsAgo(2));
    await visit(await imported('OldVisitLater', 2), monthsAgo(8));
    for (let i = 0; i < RECALLS_PER_DAY + 10; i++) await imported(`Bulk${i}`, 9);
    await plan();
    const ids = (await rows()).map((r) => r.patientId.replace(`${P}-`, ''));
    expect(ids).toHaveLength(RECALLS_PER_DAY);
    expect(ids).toContain('Due');
    expect(ids.filter((id) => !/^(Due|Bulk\d+)$/.test(id))).toEqual([]);
  });

  it('holds invitations on evenings and limits them per day', async () => {
    for (let i = 0; i < RECALLS_PER_DAY + 3; i++) await visit(await patient(`P${i}`), monthsAgo(7));
    await plan({}, new Date(NOW.getTime() + 10 * HOUR));
    expect(await rows()).toHaveLength(0);
    await plan();
    await prisma.reminder.updateMany({ where: { practiceId: P }, data: { createdAt: NOW } });
    await plan();
    expect(await rows()).toHaveLength(RECALLS_PER_DAY);
  });

  it('closes a sent invitation once the patient books', async () => {
    const due = await patient('Due');
    await visit(due, monthsAgo(6));
    await plan();
    await prisma.reminder.updateMany({ where: { practiceId: P }, data: { status: 'sent' } });
    await plan();
    expect((await rows())[0].status).toBe('sent');
    await visit(due, new Date(NOW.getTime() + 9 * DAY), { createdAt: new Date(Date.now() + DAY) });
    await plan();
    expect((await rows())[0].status).toBe('completed');
  });

  it('a test run sends only to the tester and leaves the real reminder available', async () => {
    await visit(await patient('Ana'), new Date(NOW.getTime() + 20 * HOUR));
    await plan({ mode: 'test' });
    const [row] = await rows();

    expect((await send(row.id)).status).toBe('pending'); // automation is off
    vi.stubEnv('REMINDERS_AUTOMATION', 'live');
    expect((await send(row.id)).status).toBe('pending'); // test reminder, live mode
    expect(sent.sms).not.toHaveBeenCalled();

    vi.stubEnv('REMINDERS_AUTOMATION', 'test');
    vi.stubEnv('REMINDERS_TEST_SMS_TO', '+14165550199');
    expect(await send(row.id)).toMatchObject({ status: 'cancelled', sentAt: null });
    expect(sent.sms).toHaveBeenCalledOnce();
    expect(sent.sms.mock.calls[0][0].to).toBe('+14165550199');
    expect(sent.sms.mock.calls[0][0].body).toMatch(/^\[Test\] Hi Ana/);

    await plan({ mode: 'live' });
    expect((await rows()).map((r) => r.status).sort()).toEqual(['cancelled', 'pending']);
  });

  it('does not send if the visit moved or the patient booked after planning', async () => {
    vi.stubEnv('REMINDERS_AUTOMATION', 'live');
    const moved = await visit(await patient('Moved'), new Date(NOW.getTime() + 20 * HOUR));
    await visit(await patient('Due'), monthsAgo(6));
    await plan();
    const newStart = new Date(NOW.getTime() + 22 * HOUR);
    await prisma.appointment.update({
      where: { id: moved.id },
      data: { start: newStart, extended: { rescheduledAt: NOW.toISOString() } },
    });
    await visit(`${P}-Due`, new Date(NOW.getTime() + 9 * DAY));
    for (const r of await rows()) expect((await send(r.id)).status).toBe('cancelled');
    expect(sent.sms).not.toHaveBeenCalled();

    await plan(); // the new time gets its own reminder
    const fresh = (await rows()).find((r) => r.status === 'pending')!;
    expect((await send(fresh.id)).status).toBe('sent');
    expect(sent.sms).toHaveBeenCalledOnce();
  });

  it('the scan queues automatic reminders only in the mode that made them', async () => {
    await visit(await patient('Ana'), new Date(NOW.getTime() + 20 * HOUR));
    await plan({ mode: 'test' });
    await plan({ mode: 'live' });
    const scan = async (mode: string) => {
      sent.add.mockClear();
      vi.stubEnv('REMINDERS_AUTOMATION', mode);
      const scanUpTo = new Date(NOW.getTime() + DAY).toISOString();
      await reminderScanProcessor({ data: { scanUpTo }, log: vi.fn() } as any);
      const ids = sent.add.mock.calls.map(([, d]) => d.reminderId as string);
      return ids.filter((id) => id.includes(P));
    };
    expect(await scan('off')).toEqual([]);
    expect(await scan('live')).toEqual([expect.stringMatching(/^auto-live-/)]);
    expect(await scan('test')).toEqual([expect.stringMatching(/^auto-test-/)]);
  });
});
