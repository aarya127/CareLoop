import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  reminderFindMany: vi.fn(),
  reminderUpdateMany: vi.fn(),
  add: vi.fn(),
}));

vi.mock('@careloop/db', () => ({
  prisma: {
    reminder: { findMany: mocks.reminderFindMany, updateMany: mocks.reminderUpdateMany },
  },
}));

vi.mock('ioredis', () => ({ default: vi.fn() }));

vi.mock('bullmq', () => ({ Queue: vi.fn(() => ({ add: mocks.add })) }));

import { reminderScanProcessor } from './reminder-scan.processor';

const reminder = (id: string, metadata: Record<string, unknown> = { to: '+14165550100' }) => ({
  id,
  patientId: 'patient-A',
  practiceId: 'practice-A',
  appointmentId: null,
  channel: 'sms',
  metadata,
});
const scanJob = () => ({ data: {}, log: vi.fn() }) as any;

describe('reminderScanProcessor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Same rule BullMQ applies to custom job IDs.
    mocks.add.mockImplementation(async (_name: string, _data: unknown, opts: any) => {
      if (opts.jobId.includes(':') && opts.jobId.split(':').length !== 3) {
        throw new Error('Custom Id cannot contain :');
      }
      return { id: opts.jobId };
    });
  });

  afterEach(() => vi.restoreAllMocks());

  it('enqueues due reminders with a job ID the queue accepts', async () => {
    mocks.reminderFindMany.mockResolvedValue([reminder('r1'), reminder('r2')]);
    const job = scanJob();

    await reminderScanProcessor(job);

    expect(mocks.add.mock.calls.map(([, , opts]) => opts.jobId)).toEqual([
      'reminder-r1',
      'reminder-r2',
    ]);
    expect(job.log).toHaveBeenLastCalledWith('[reminder-scan] enqueued=2 failed=0');
  });

  it('does not pick up reminders more than 90 days overdue', async () => {
    mocks.reminderFindMany.mockResolvedValue([]);
    await reminderScanProcessor(scanJob());

    const { gte } = mocks.reminderFindMany.mock.calls[0][0].where.scheduledAt;
    const days = (Date.now() - gte.getTime()) / (24 * 60 * 60 * 1000);
    expect(days).toBeCloseTo(90, 2);
  });

  it('reports enqueue failures instead of counting them as duplicates', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mocks.reminderFindMany.mockResolvedValue([reminder('r1'), reminder('r2')]);
    mocks.add.mockRejectedValueOnce(new Error('queue unavailable'));
    const job = scanJob();

    await reminderScanProcessor(job);

    expect(job.log).toHaveBeenLastCalledWith('[reminder-scan] enqueued=1 failed=1');
    expect(consoleError).toHaveBeenCalledOnce();
  });
});
