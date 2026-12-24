import { describe, expect, it, vi } from 'vitest';

type Row = { practiceId: string; kpiDate: Date; metricName: string; metricValue: number };
const db = vi.hoisted(() => ({ rows: [] as any[] }));

vi.mock('@careloop/db', () => ({
  prisma: {
    patient: { count: async () => 12 },
    appointment: { count: async () => 4, groupBy: async () => [] },
    invoice: { aggregate: async () => ({ _sum: { totalAmountCents: 500 } }) },
    practiceKPI: {
      deleteMany: ({ where }: any) => {
        db.rows = db.rows.filter(
          (r: Row) =>
            !(
              r.practiceId === where.practiceId &&
              r.kpiDate.getTime() === where.kpiDate.getTime() &&
              where.metricName.in.includes(r.metricName)
            ),
        );
      },
      createMany: ({ data }: any) => void db.rows.push(...data),
    },
    $transaction: async () => {},
  },
}));

import { analyticsRefreshProcessor } from './analytics-refresh.processor';

describe('analyticsRefreshProcessor', () => {
  it('leaves one row per metric when run twice, and other practices alone', async () => {
    const run = (practiceId: string) =>
      analyticsRefreshProcessor({ data: { practiceId }, log: vi.fn() } as any);
    await run('practice-B');
    await run('practice-A');
    await run('practice-A');

    const names = (id: string) =>
      db.rows.filter((r: Row) => r.practiceId === id).map((r: Row) => r.metricName);
    expect(names('practice-A')).toHaveLength(4);
    expect(new Set(names('practice-A')).size).toBe(4);
    expect(names('practice-B')).toHaveLength(4);
  });
});
