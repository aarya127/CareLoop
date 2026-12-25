import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// Runs against a migrated database (CI sets DATABASE_URL), in a practice of its own that
// it deletes afterwards. Modules are imported inside the hooks on purpose: importing
// @careloop/db fills in a localhost DATABASE_URL, which would defeat the skip below.
describe.skipIf(!process.env.DATABASE_URL)('sign-up when a family shares a phone', () => {
  const practiceId = `intake-test-${Date.now()}`;
  let prisma: (typeof import('../../config/database'))['prisma'];
  let repository: import('./intake.repository').IntakeRepository;

  beforeAll(async () => {
    vi.stubEnv('ENCRYPTION_KEY', process.env.ENCRYPTION_KEY ?? 'test-only-encryption-key');
    ({ prisma } = await import('../../config/database'));
    const { IntakeRepository } = await import('./intake.repository');
    repository = new IntakeRepository();
    await prisma.practice.create({ data: { id: practiceId, name: practiceId } });
  });

  afterAll(async () => {
    await prisma.practice.delete({ where: { id: practiceId } });
    await prisma.$disconnect();
    vi.unstubAllEnvs();
  });

  const signUp = async (firstName: string, born: string) => {
    const key = `${practiceId}-${firstName}-${born}-${Math.random()}`;
    const draft = await repository.createDraft(practiceId, key, new Date(Date.now() + 60_000));
    const demographics = { firstName, lastName: 'Shah', phone: '416 555 0142' };
    const { patient } = await repository.submitDraft(
      draft.id,
      practiceId,
      { demographics },
      new Date(`${born}T00:00:00.000Z`),
      key,
    );
    return patient;
  };

  it('gives each relative their own record with the number, and finds a returning one', async () => {
    const parent = await signUp('Anil', '1980-01-02');
    const child = await signUp('Priya', '2012-05-06');
    // A parent and child can even share a name; the birth date tells them apart.
    const junior = await signUp('Anil', '2014-07-08');
    expect(new Set([parent.id, child.id, junior.id]).size).toBe(3);
    expect(child.phoneE164).toBe('+14165550142');

    expect((await signUp('PRIYA', '2012-05-06')).id).toBe(child.id);
    expect(await prisma.patient.count({ where: { practiceId } })).toBe(3);
  });
});
