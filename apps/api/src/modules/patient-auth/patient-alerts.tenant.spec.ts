import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ findMany: vi.fn() }));

vi.mock('../../config/database', () => ({ prisma: { reminder: { findMany: mocks.findMany } } }));
vi.mock('../../jobs/producers', () => ({ enqueueAppointmentReminder: vi.fn() }));
vi.mock('./patient-auth.service', () => ({ PatientAuthService: class {} }));

import { RemindersService } from '../reminders/reminders.service';
import { PatientAuthController } from './patient-auth.controller';
import { PatientAuthGuard } from './patient-auth.guard';

const controller = new PatientAuthController({} as any, new RemindersService({} as any));

describe('patient portal alerts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findMany.mockResolvedValue([]);
  });

  it('requires a patient session', () => {
    expect(Reflect.getMetadata('__guards__', PatientAuthController.prototype.alerts)).toEqual([
      PatientAuthGuard,
    ]);
  });

  it("reads only the signed-in patient's own unfinished tasks that are over 90 days late", async () => {
    await controller.alerts({
      patient: { practiceId: 'practice-A', patientId: 'patient-A' },
      query: { patientId: 'patient-B' },
    } as any);

    const { where } = mocks.findMany.mock.calls[0][0];
    expect(where).toMatchObject({
      practiceId: 'practice-A',
      patientId: 'patient-A',
      // Sent reminders stay listed until completed; appointment reminders never are.
      status: { notIn: ['completed', 'cancelled'] },
      type: { not: 'appointment_reminder' },
    });
    const days = (Date.now() - where.scheduledAt.lt.getTime()) / (24 * 60 * 60 * 1000);
    expect(days).toBeCloseTo(90, 2);
  });

  it('never returns message destinations or bodies', async () => {
    const dueAt = new Date('2026-01-01T00:00:00.000Z');
    mocks.findMany.mockResolvedValue([
      { id: 'r1', type: 'recall', scheduledAt: dueAt, metadata: { to: '+15555550100' } },
    ]);
    const alerts = await controller.alerts({
      patient: { practiceId: 'practice-A', patientId: 'patient-A' },
    });
    expect(alerts).toEqual([{ id: 'r1', type: 'recall', dueAt }]);
  });
});
