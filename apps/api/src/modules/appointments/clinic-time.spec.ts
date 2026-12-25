import { describe, expect, it, vi } from 'vitest';
import { AppointmentsService, localDate } from './appointments.service';

vi.mock('../../config/redis', () => ({
  getRedisClient: () => ({ publish: vi.fn(async () => 1) }),
}));

describe('clinic time', () => {
  it('books in the clinic time zone and refreshes the right day in the evening', async () => {
    const createIfAvailable = vi.fn(async (data: any) => ({ id: 'appt', ...data }));
    const invalidateCache = vi.fn(async () => {});
    const service = new AppointmentsService(
      {
        findInvalidReferences: async () => [],
        findPracticeTimeZone: async () => 'America/Vancouver',
        createIfAvailable,
      } as any,
      { invalidateCache } as any,
      { record: async () => {} } as any,
      {} as any,
    );

    // 5:30 pm on Jan 12 in Vancouver is already Jan 13 in UTC.
    await service.create('practice-A', {
      userId: 'user',
      providerId: 'dentist',
      start: '2027-01-13T01:30:00Z',
      end: '2027-01-13T02:00:00Z',
    });

    expect(createIfAvailable).toHaveBeenCalledWith(
      expect.objectContaining({ timeZone: 'America/Vancouver' }),
    );
    expect(invalidateCache).toHaveBeenCalledWith('practice-A', 'dentist', '2027-01-12');
  });

  it('writes dates as YYYY-MM-DD', () => {
    expect(localDate(new Date('2027-01-05T12:00:00Z'), 'America/Toronto')).toBe('2027-01-05');
  });
});
