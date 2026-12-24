import { describe, expect, it } from 'vitest';

// Runs against a migrated database (CI sets DATABASE_URL). Mocked tests cannot
// notice when schema.prisma and the migrations disagree. Read-only.
//
// The client is imported inside the test on purpose: importing @careloop/db fills
// in a localhost DATABASE_URL, which would defeat the skip below.
describe.skipIf(!process.env.DATABASE_URL)('Document against the migrated database', () => {
  it('can filter by category', async () => {
    const { prisma } = await import('../../config/database');
    await expect(
      prisma.document.findMany({ where: { category: 'consent' }, select: { id: true }, take: 1 }),
    ).resolves.toBeInstanceOf(Array);
    await prisma.$disconnect();
  });
});
