import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// Runs against a migrated database (CI sets DATABASE_URL), in a practice of its own that
// it deletes afterwards. Modules are imported inside the hooks on purpose: importing
// @careloop/db fills in a localhost DATABASE_URL, which would defeat the skip below.
describe.skipIf(!process.env.DATABASE_URL)('health answers on the sign-up form', () => {
  const practiceId = `intake-chart-test-${Date.now()}`;
  const born = new Date('1990-02-03T00:00:00.000Z');
  let prisma: (typeof import('../../config/database'))['prisma'];
  let repository: import('./intake.repository').IntakeRepository;
  let inbox: import('./intake-inbox.module').IntakeInboxService;

  beforeAll(async () => {
    vi.stubEnv('ENCRYPTION_KEY', process.env.ENCRYPTION_KEY ?? 'test-only-encryption-key');
    ({ prisma } = await import('../../config/database'));
    const { IntakeRepository } = await import('./intake.repository');
    const { IntakeInboxService } = await import('./intake-inbox.module');
    repository = new IntakeRepository();
    inbox = new IntakeInboxService({ record: vi.fn() } as never);
    await prisma.practice.create({ data: { id: practiceId, name: practiceId } });
  });

  afterAll(async () => {
    await prisma.practice.delete({ where: { id: practiceId } });
    await prisma.$disconnect();
    vi.unstubAllEnvs();
  });

  const send = async (allergen: string) => {
    const key = `${practiceId}-${Math.random()}`;
    const draft = await repository.createDraft(practiceId, key, new Date(Date.now() + 60_000));
    const data = {
      demographics: { firstName: 'Priya', lastName: 'Shah', phone: '416 555 0142' },
      insurance: { payerName: 'Sun Life', memberId: 'SECRET-123' },
      health: {
        hasAllergies: 'yes' as const,
        allergies: [{ allergen, emergency: true }, { allergen: ' ' }],
        takesMedications: 'no' as const,
        medications: [{ name: 'Left over from an earlier Yes' }],
        conditions: ['Diabetes'],
      },
    };
    await repository.updateDraft(draft.id, data);
    const saved = await prisma.intakeDraft.findUniqueOrThrow({ where: { id: draft.id } });
    expect(JSON.stringify(saved.data)).not.toContain('SECRET-123');
    expect((await repository.findDraftByCapability(draft.id, key)).data).toEqual(data);

    const { patient } = await repository.submitDraft(draft.id, practiceId, data, born, key);
    const done = await prisma.intakeDraft.findUniqueOrThrow({ where: { id: draft.id } });
    expect(done.data).toEqual({});
    return patient.id;
  };

  it('puts a new patient’s allergies and conditions on the chart, and keeps the form for staff', async () => {
    const patientId = await send('Penicillin');
    expect(await prisma.allergy.findMany({ where: { patientId } })).toEqual([
      expect.objectContaining({ allergen: 'Penicillin', severity: 'life_threatening' }),
    ]);
    expect(await prisma.medication.count({ where: { patientId } })).toBe(0);
    expect(await prisma.condition.count({ where: { patientId, name: 'Diabetes' } })).toBe(1);

    const stored = await prisma.intakeSubmission.findFirstOrThrow({ where: { patientId } });
    expect(JSON.stringify(stored.data)).not.toMatch(/SECRET-123|Penicillin/);

    const [form] = await inbox.findForPatient({ id: 'staff', practiceId }, patientId);
    expect(form.data.insurance?.memberId).toBe('SECRET-123');
    expect(form.data.form).toMatchObject({ consents: expect.any(Array) });
    expect(await inbox.findForPatient({ id: 'staff', practiceId: 'other' }, patientId)).toEqual([]);
  });

  it('leaves the chart of a returning patient alone', async () => {
    const patientId = await send('Latex');
    const allergies = await prisma.allergy.findMany({ where: { patientId } });
    expect(allergies.map((a) => a.allergen)).toEqual(['Penicillin']);
    expect(await inbox.findForPatient({ id: 'staff', practiceId }, patientId)).toHaveLength(2);
  });

  it('is reviewed once, stays waiting to be booked, and only in its own practice', async () => {
    const [{ id }] = await prisma.intakeSubmission.findMany({ where: { practiceId } });
    await expect(inbox.markReviewed({ id: 'x', practiceId: 'other' }, id)).rejects.toThrow();
    await inbox.markReviewed({ id: 'dentist', practiceId }, id);
    await expect(inbox.markReviewed({ id: 'dentist', practiceId }, id)).rejects.toThrow();
    expect(await inbox.findWaiting(practiceId)).toHaveLength(1);
  });
});
