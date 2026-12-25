import { beforeEach, describe, expect, it, vi } from 'vitest';

const tx = vi.hoisted(() => ({
  $queryRawUnsafe: vi.fn(async () => [{ id: 'draft', practiceId: 'practice-A', status: 'draft' }]),
  patient: { findFirst: vi.fn(), create: vi.fn(async () => ({ id: 'created' })) },
  patientInsurance: { create: vi.fn() },
  intakeSubmission: { create: vi.fn(async (_args: unknown) => ({ id: 'submission' })) },
  intakeDraft: { update: vi.fn() },
}));
vi.mock('../../config/database', () => ({
  prisma: { $transaction: (run: (client: typeof tx) => unknown) => run(tx) },
}));

import { IntakeRepository } from './intake.repository';

const born = new Date('1990-02-03T00:00:00.000Z');
const submit = (firstName: string) =>
  new IntakeRepository().submitDraft(
    'draft',
    'practice-A',
    {
      demographics: {
        firstName,
        lastName: 'Shah',
        phone: '(416) 555-0142',
        email: 'shah@example.com',
        address: { city: 'Toronto' },
      },
      insurance: { payerName: 'Payer', memberId: 'member-123' },
    },
    born,
    'key',
  );

describe('sign-up with a phone number', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.ENCRYPTION_KEY = 'test-only-intake-encryption-key';
  });

  it('saves a new patient with a clean number, email and address', async () => {
    tx.patient.findFirst.mockResolvedValue(null);
    await submit('Priya');

    expect(tx.patient.findFirst).toHaveBeenCalledWith({
      where: {
        practiceId: 'practice-A',
        phoneE164: '+14165550142',
        dateOfBirth: born,
        firstName: { equals: 'Priya', mode: 'insensitive' },
        lastName: { equals: 'Shah', mode: 'insensitive' },
      },
    });
    expect(tx.patient.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        phoneE164: '+14165550142',
        email: 'shah@example.com',
        addressCity: 'Toronto',
      }),
    });
  });

  it('links a returning patient without touching their record', async () => {
    tx.patient.findFirst.mockResolvedValue({
      id: 'on-file',
      firstName: 'priya',
      lastName: 'SHAH',
      dateOfBirth: born,
    });
    await submit('Priya');

    expect(tx.patient.create).not.toHaveBeenCalled();
    expect(tx.patientInsurance.create).not.toHaveBeenCalled();
    expect(tx.intakeSubmission.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ patientId: 'on-file' }),
    });
  });
});
