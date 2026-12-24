import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ reminderCreate: vi.fn(), add: vi.fn() }));

vi.mock('../../config/database', () => ({
  prisma: {
    patient: { findFirst: vi.fn(async () => ({ id: 'patient-A' })) },
    reminder: { create: mocks.reminderCreate },
  },
}));

// Mock the queue, not the producer, so the options BullMQ receives are checked.
vi.mock('../../jobs/queues', () => ({ appointmentRemindersQueue: { add: mocks.add } }));

import { RemindersService } from './reminders.service';

describe('RemindersService.create', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.reminderCreate.mockResolvedValue({ id: 'reminder-A' });
    mocks.add.mockResolvedValue({ id: 'job-A' });
  });

  it('queues the send with a job ID BullMQ accepts', async () => {
    await new RemindersService({} as any).create('practice-A', {
      patientId: 'patient-A',
      channel: 'sms',
      type: 'appointment_reminder',
      to: '+14165550100',
      scheduledAt: '2030-01-01T10:00:00.000Z',
      metadata: { body: 'Reminder' },
    } as any);

    const [, data, opts] = mocks.add.mock.calls[0];
    expect(data).toMatchObject({ reminderId: 'reminder-A', practiceId: 'practice-A' });
    expect(opts.jobId).toBe('reminder-reminder-A');
    expect(opts.jobId).not.toContain(':');
    expect(opts.delay).toBeGreaterThan(0);
  });
});
