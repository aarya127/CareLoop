import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ userFindUnique: vi.fn() }));

vi.mock('@careloop/db', () => ({
  Prisma: { PrismaClientKnownRequestError: class {} },
  prisma: {
    user: { findUnique: mocks.userFindUnique, update: vi.fn().mockResolvedValue({}) },
    userRole: { findMany: vi.fn().mockResolvedValue([{ role: { name: 'admin' } }]) },
    auditLog: { create: vi.fn().mockResolvedValue({}) },
  },
}));

vi.mock('./auth.utils', () => ({
  passwordNeedsRehash: vi.fn(() => false),
  verifyPassword: vi.fn().mockResolvedValue(true),
}));

import { AuthService } from './auth.service';

const account: Record<string, unknown> = {
  id: 'user-1',
  email: 'sam@example.com',
  firstName: 'Sam',
  lastName: 'Owner',
  passwordHash: 'hash',
  status: 'active',
  practiceId: 'practice-A',
};

describe('signing in', () => {
  beforeEach(() => {
    // Return only the columns asked for, as the database does.
    mocks.userFindUnique.mockImplementation(({ select }) =>
      Promise.resolve(Object.fromEntries(Object.keys(select).map((key) => [key, account[key]]))),
    );
  });

  // The calendar and appointments pages load nothing until they know the practice.
  it('tells the web app which practice the user belongs to', async () => {
    const sessions = {
      createSession: vi.fn().mockResolvedValue({ rawToken: 't', sessionId: 's' }),
    };
    const auth = new AuthService(sessions as never, {} as never);

    const { user } = await auth.login({ email: 'sam@example.com', password: 'pw' }, {});

    expect(user).toMatchObject({ id: 'user-1', roles: ['admin'], practiceId: 'practice-A' });
  });
});
