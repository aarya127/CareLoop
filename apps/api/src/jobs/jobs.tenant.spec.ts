import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenException, NotFoundException, type ExecutionContext } from '@nestjs/common';

type Row = { id: string; practiceId: string | null; queue: string; retriedAt: Date | null };

// In-memory FailedJob table that applies `where` the way Prisma does, including
// ignoring keys whose value is undefined, so a dropped filter leaks rows here too.
const { prismaMock, table } = vi.hoisted(() => {
  const table: { rows: any[] } = { rows: [] };
  const matches = (row: any, where: any) =>
    Object.entries(where).every(([key, value]) => value === undefined || row[key] === value);
  const prismaMock = {
    failedJob: {
      findMany: vi.fn(async ({ where, take }: any) =>
        table.rows.filter((row) => matches(row, where)).slice(0, take),
      ),
      findFirst: vi.fn(
        async ({ where }: any) => table.rows.find((row) => matches(row, where)) ?? null,
      ),
      update: vi.fn(async ({ where, data }: any) =>
        Object.assign(
          table.rows.find((row) => row.id === where.id),
          data,
        ),
      ),
    },
  };
  return { prismaMock, table };
});

vi.mock('@careloop/db', () => ({ prisma: prismaMock }));
// The real module opens Redis connections on import.
vi.mock('./queues', () => ({ ALL_QUEUES: [] }));

import { RolesGuard } from '../common/guards/roles.guard';
import { JobsController } from './jobs.controller';
import { JobsService } from './jobs.service';

const controller = new JobsController(new JobsService());
const asPractice = (practiceId: string) => ({ user: { practiceId } });
const row = (id: string, practiceId: string | null, queue = 'reminders'): Row => ({
  id,
  practiceId,
  queue,
  retriedAt: null,
});

beforeEach(() => {
  vi.clearAllMocks();
  table.rows = [
    row('a1', 'practice-A'),
    row('a2', 'practice-A', 'exports'),
    row('b1', 'practice-B'),
    row('none', null),
  ];
});

describe('Jobs tenant isolation', () => {
  it("lists only the caller practice's failed jobs", async () => {
    const jobs = await controller.listFailed(asPractice('practice-A'));
    expect(jobs.map((job) => job.id)).toEqual(['a1', 'a2']);
  });

  it('keeps the practice scope when filtering by queue', async () => {
    const jobs = await controller.listFailed(asPractice('practice-B'), 'reminders');
    expect(jobs.map((job) => job.id)).toEqual(['b1']);
  });

  it("404s and changes nothing when retrying another practice's job", async () => {
    await expect(controller.retryFailed('a1', asPractice('practice-B'))).rejects.toThrow(
      NotFoundException,
    );
    expect(prismaMock.failedJob.update).not.toHaveBeenCalled();
  });

  it("marks the caller practice's own job as retried", async () => {
    await controller.retryFailed('a1', asPractice('practice-A'));
    expect(table.rows[0].retriedAt).toBeInstanceOf(Date);
  });
});

describe('Jobs role rules', () => {
  const guard = new RolesGuard();
  const allowed = (handler: keyof JobsController, role: string) =>
    guard.canActivate({
      getHandler: () => JobsController.prototype[handler],
      getClass: () => JobsController,
      switchToHttp: () => ({ getRequest: () => ({ user: { roles: [role] } }) }),
    } as unknown as ExecutionContext);

  it.each(['staff', 'provider', 'hygienist'])('denies %s on every route', (role) => {
    expect(() => allowed('getMetrics', role)).toThrow(ForbiddenException);
    expect(() => allowed('listFailed', role)).toThrow(ForbiddenException);
    expect(() => allowed('retryFailed', role)).toThrow(ForbiddenException);
  });

  it('lets managers read but not retry', () => {
    expect(allowed('getMetrics', 'manager')).toBe(true);
    expect(allowed('listFailed', 'manager')).toBe(true);
    expect(() => allowed('retryFailed', 'manager')).toThrow(ForbiddenException);
  });

  it('lets admins do everything', () => {
    expect(allowed('listFailed', 'admin')).toBe(true);
    expect(allowed('retryFailed', 'admin')).toBe(true);
  });
});
