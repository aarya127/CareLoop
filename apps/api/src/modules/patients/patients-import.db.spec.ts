import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { AuditService } from '../audit/audit.service';

// Runs against a migrated database (CI sets DATABASE_URL), in practices of its own that
// it deletes afterwards. Modules are imported inside the hooks on purpose: importing
// @careloop/db fills in a localhost DATABASE_URL, which would defeat the skip below.
describe.skipIf(!process.env.DATABASE_URL)('patient import against the database', () => {
  const suffix = `${Date.now()}`;
  const practiceId = `import-test-${suffix}`;
  const otherPracticeId = `import-test-other-${suffix}`;
  const csv = [
    'Patient ID,First name,Last name,DOB,Phone,Email,City,Insurance company,Member ID',
    '1,Ana,Lee,1984-03-09,416-555-0100,ana@example.com,Toronto,Sun Life,SL-123',
    '2,Ben,Lee,2015-06-01,416-555-0100,,,,',
    '3,Bad,Date,1984-02-31,,,,,',
  ].join('\n');

  let prisma: (typeof import('../../config/database'))['prisma'];
  let service: import('./patients-import.service').PatientsImportService;

  beforeAll(async () => {
    vi.stubEnv('ENCRYPTION_KEY', process.env.ENCRYPTION_KEY ?? 'test-only-encryption-key');
    ({ prisma } = await import('../../config/database'));
    const { PatientsImportService } = await import('./patients-import.service');
    const { PatientsRepository } = await import('./patients.repository');
    const audit = { record: vi.fn(async () => {}) } as unknown as AuditService;
    service = new PatientsImportService(new PatientsRepository(), audit);
    await prisma.practice.createMany({
      data: [practiceId, otherPracticeId].map((id) => ({ id, name: id })),
    });
  });

  afterAll(async () => {
    await prisma.practice.deleteMany({ where: { id: { in: [practiceId, otherPracticeId] } } });
    await prisma.$disconnect();
    vi.unstubAllEnvs();
  });

  const save = (practice: string, expectedCount: number, includeDuplicateRows: number[] = []) =>
    service.save(practice, { csv, dateFormat: 'YMD', includeDuplicateRows, expectedCount });

  it('previews without saving', async () => {
    const { rows } = await service.preview(practiceId, { csv, dateFormat: 'YMD' });
    expect(rows.map((r) => r.status)).toEqual(['ready', 'ready', 'error']);
    expect(await prisma.patient.count({ where: { practiceId } })).toBe(0);
  });

  it('saves nothing when the count no longer matches the preview', async () => {
    await expect(save(practiceId, 3)).rejects.toThrow('has changed');
    expect(await prisma.patient.count({ where: { practiceId } })).toBe(0);
  });

  it('adds a family sharing a phone once, even when two saves arrive together', async () => {
    const results = await Promise.allSettled([save(practiceId, 2), save(practiceId, 2)]);
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);

    const patients = await prisma.patient.findMany({
      where: { practiceId },
      include: { insuranceRecords: true },
      orderBy: { externalId: 'asc' },
    });
    expect(patients.map((p) => p.phoneE164)).toEqual(['+14165550100', '+14165550100']);
    expect(patients[0]).toMatchObject({ email: 'ana@example.com', addressCity: 'Toronto' });
    expect(patients[0].insuranceRecords).toHaveLength(1);
    expect(patients[0].insuranceRecords[0].memberIdEnc).not.toContain('SL-123');
  });

  it('recognises them on a second upload, but not in another practice', async () => {
    const again = await service.preview(practiceId, { csv, dateFormat: 'YMD' });
    expect(again.rows.map((r) => r.status)).toEqual([
      'already_imported',
      'already_imported',
      'error',
    ]);
    await expect(save(otherPracticeId, 2)).resolves.toMatchObject({ patientsAdded: 2 });
  });
});
