import { describe, expect, it, vi } from 'vitest';
import type { AuditService } from '../audit/audit.service';
import type { PatientsRepository } from './patients.repository';
import { PatientsService } from './patients.service';

function makeService() {
  const update = vi.fn(async () => ({ id: 'patient-1' }));
  const repo = {
    prisma: {
      patient: { findFirst: vi.fn(async () => ({ id: 'patient-1' })), update },
      patientRecordSection: { upsert: vi.fn(async () => ({ payload: {} })) },
      $transaction: vi.fn(async (steps: Array<Promise<unknown>>) => Promise.all(steps)),
    },
  } as unknown as PatientsRepository;
  const audit = { record: vi.fn(async () => {}) } as unknown as AuditService;
  return { service: new PatientsService(repo, audit), update };
}

describe('contact details in saved record sections', () => {
  it('copies email and address from the saved profile onto the patient', async () => {
    const { service, update } = makeService();
    await service.upsertRecordSection('practice-A', 'patient-1', 'profile', {
      contact: { email: 'ana@example.com', address: { street: '1 King St', city: '' } },
    });
    expect(update).toHaveBeenCalledWith({
      where: { id: 'patient-1' },
      data: expect.objectContaining({
        email: 'ana@example.com',
        addressStreet: '1 King St',
        addressCity: null,
      }),
    });
  });

  it('leaves the patient alone when another section is saved', async () => {
    const { service, update } = makeService();
    await service.upsertRecordSection('practice-A', 'patient-1', 'clinicalChart', {
      contact: { email: 'x@example.com' },
    });
    expect(update).not.toHaveBeenCalled();
  });
});
