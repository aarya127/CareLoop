import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  cache: new Map<string, string>(),
  findUnique: vi.fn(),
  findFirst: vi.fn(),
  findMany: vi.fn(),
  update: vi.fn(),
  updateMany: vi.fn(),
}));

vi.mock('@careloop/db', () => ({
  prisma: {
    session: {
      findUnique: mocks.findUnique,
      findFirst: mocks.findFirst,
      findMany: mocks.findMany,
      update: mocks.update,
      updateMany: mocks.updateMany,
    },
  },
}));

vi.mock('../../config/redis', () => ({
  getRedisClient: () => ({
    get: async (key: string) => mocks.cache.get(key) ?? null,
    set: async (key: string, value: string) => void mocks.cache.set(key, value),
    del: async (key: string) => void mocks.cache.delete(key),
  }),
}));

import { AuthService } from './auth.service';
import { hashToken } from './auth.utils';
import { SessionService } from './session.service';

const TOKEN = 'token-1';
const inAnHour = () => new Date(Date.now() + 3_600_000);

function sessionRow(user: Record<string, unknown> = {}) {
  return {
    id: 'session-1',
    userId: 'user-1',
    revokedAt: null,
    expiresAt: inAnHour(),
    idleExpiresAt: inAnHour(),
    user: {
      status: 'active',
      deletedAt: null,
      email: 'sam@example.com',
      firstName: 'Sam',
      lastName: null,
      practiceId: 'practice-A',
      roles: [{ role: { name: 'manager' } }, { role: { name: 'staff' } }],
      ...user,
    },
  };
}

describe('SessionService.validateSession', () => {
  let service: SessionService;

  beforeEach(() => {
    vi.resetAllMocks();
    mocks.cache.clear();
    mocks.findUnique.mockImplementation(async () => sessionRow());
    mocks.findMany.mockResolvedValue([{ sessionTokenHash: hashToken(TOKEN) }]);
    mocks.updateMany.mockResolvedValue({ count: 1 });
    service = new SessionService();
  });

  it('checks the database once for requests that arrive together, then not at all', async () => {
    await Promise.all(Array.from({ length: 15 }, () => service.validateSession(TOKEN)));
    await service.validateSession(TOKEN);

    expect(mocks.findUnique).toHaveBeenCalledOnce();
    expect(mocks.updateMany).toHaveBeenCalledOnce(); // last seen + idle timeout
  });

  it('keeps different sessions apart when they are checked at the same time', async () => {
    mocks.findUnique.mockImplementation(async ({ where }: any) => ({
      ...sessionRow(),
      userId: where.sessionTokenHash === hashToken(TOKEN) ? 'user-1' : 'user-2',
    }));
    const [one, two] = await Promise.all([
      service.validateSession(TOKEN),
      service.validateSession('token-2'),
    ]);
    expect([one.userId, two.userId]).toEqual(['user-1', 'user-2']);
  });

  it('gives the guard the full user, from the database and from the cache', async () => {
    const auth = Object.assign(Object.create(AuthService.prototype), { sessionService: service });
    const expected = {
      sessionId: 'session-1',
      user: {
        id: 'user-1',
        email: 'sam@example.com',
        role: 'manager',
        roles: ['manager', 'staff'],
        firstName: 'Sam',
        lastName: '',
        practiceId: 'practice-A',
      },
    };
    await expect(auth.validateSession(TOKEN)).resolves.toEqual(expected);
    await expect(auth.validateSession(TOKEN)).resolves.toEqual(expected);
    expect(mocks.findUnique).toHaveBeenCalledOnce();
  });

  it.each([
    ['removed', { deletedAt: new Date() }],
    ['inactive', { status: 'inactive' }],
  ])('refuses a %s user, and does not cache the refusal', async (_name, user) => {
    mocks.findUnique.mockImplementation(async () => sessionRow(user));
    await expect(service.validateSession(TOKEN)).rejects.toThrow('Session not found');
    expect(mocks.cache.size).toBe(0);

    mocks.findUnique.mockImplementation(async () => sessionRow());
    await expect(service.validateSession(TOKEN)).resolves.toMatchObject({ userId: 'user-1' });
  });

  it.each([
    ['signing out', () => service.revokeSession(TOKEN)],
    ['signing out everywhere', () => service.revokeAllUserSessions('user-1')],
  ])('stops working straight after %s', async (_name, revoke) => {
    await service.validateSession(TOKEN);
    await revoke();
    mocks.findUnique.mockImplementation(async () => ({ ...sessionRow(), revokedAt: new Date() }));
    await expect(service.validateSession(TOKEN)).rejects.toThrow('Session not found');
  });

  it('refuses, and does not cache, a session revoked while it was being checked', async () => {
    mocks.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.validateSession(TOKEN)).rejects.toThrow('Session not found');
    expect(mocks.cache.size).toBe(0);
  });

  it('shows changed details straight after a refresh', async () => {
    await service.validateSession(TOKEN);
    mocks.findUnique.mockImplementation(async () => sessionRow({ firstName: 'Alex' }));
    await service.refreshUserSessions('user-1');
    await expect(service.validateSession(TOKEN)).resolves.toMatchObject({ firstName: 'Alex' });
  });
});
