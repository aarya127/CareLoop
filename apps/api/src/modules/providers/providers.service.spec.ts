import { beforeEach, describe, expect, it, vi } from 'vitest';

const tx = vi.hoisted(() => ({
  provider: {
    updateMany: vi.fn(async () => ({ count: 1 })),
    create: vi.fn(async () => ({ id: 'new-dentist' })),
  },
  providerSchedule: { deleteMany: vi.fn(), createMany: vi.fn() },
}));
vi.mock('../../config/database', () => ({
  prisma: { $transaction: async (run: (client: typeof tx) => unknown) => run(tx) },
}));

import { ProvidersService } from './providers.service';

const invalidateCache = vi.fn(async () => {});
const service = new ProvidersService({ invalidateCache } as any, { record: async () => {} } as any);
const morning = { dayOfWeek: 1, startMin: 540, endMin: 720 };
const afternoon = { dayOfWeek: 1, startMin: 780, endMin: 1020 };
const dentist = (hours = [morning, afternoon]) => ({ name: ' Dr. Shah ', isActive: true, hours });

describe('ProvidersService', () => {
  beforeEach(() => vi.clearAllMocks());

  it('adds a dentist with hours split around lunch', async () => {
    await expect(service.save('practice-A', null, dentist(), 'user')).resolves.toMatchObject({
      id: 'new-dentist',
      name: 'Dr. Shah',
    });
    expect(tx.providerSchedule.createMany).toHaveBeenCalledWith({
      data: [
        { practiceId: 'practice-A', providerId: 'new-dentist', ...morning },
        { practiceId: 'practice-A', providerId: 'new-dentist', ...afternoon },
      ],
    });
    expect(invalidateCache).toHaveBeenCalledWith('practice-A', 'new-dentist', '*');
  });

  it("does not touch another practice's dentist", async () => {
    tx.provider.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(service.save('practice-B', 'dentist', dentist(), 'user')).rejects.toThrow(
      'Provider not found',
    );
    expect(tx.providerSchedule.deleteMany).not.toHaveBeenCalled();
  });

  it('refuses hours that overlap or end before they start', async () => {
    const overlapping = dentist([morning, { ...afternoon, startMin: 700 }]);
    const backwards = dentist([{ ...morning, endMin: 500 }]);
    await expect(service.save('practice-A', null, overlapping, 'user')).rejects.toThrow('overlap');
    await expect(service.save('practice-A', null, backwards, 'user')).rejects.toThrow('end after');
    expect(tx.provider.create).not.toHaveBeenCalled();
  });
});
