import { Injectable, UnauthorizedException } from '@nestjs/common';
import { prisma } from '@careloop/db';
import { authConfig } from '../../config/auth';
import { hashToken, hashUserAgent, randomToken } from './auth.utils';
import { getRedisClient } from '../../config/redis';

export const SESSION_COOKIE = 'cl_session';

// Redis cache TTL for validated session context (60 s is short enough that
// revocations propagate within one minute, long enough to avoid per-request
// DB round-trips under normal load).
const SESSION_CACHE_TTL_SECONDS = 60;
// Bump when SessionContext changes shape, so entries from an older release are not read.
const SESSION_CACHE_VERSION = 'v2';

function sessionCacheKey(tokenHash: string): string {
  return `sess:${SESSION_CACHE_VERSION}:${tokenHash}`;
}

export function sessionCacheTtlSeconds(
  expiresAt: Date,
  idleExpiresAt: Date,
  now = new Date(),
): number {
  const remainingMs = Math.min(expiresAt.getTime(), idleExpiresAt.getTime()) - now.getTime();
  return Math.max(0, Math.min(SESSION_CACHE_TTL_SECONDS, Math.floor(remainingMs / 1000)));
}

export type SessionContext = {
  sessionId: string;
  userId: string;
  roles: string[];
  email: string;
  firstName: string;
  lastName: string;
  practiceId: string;
};

@Injectable()
export class SessionService {
  /** Database checks under way, by token hash. A page sends many requests at once. */
  private readonly pendingChecks = new Map<string, Promise<SessionContext>>();

  async createSession(params: {
    userId: string;
    ip?: string;
    userAgent?: string;
  }): Promise<{ rawToken: string; sessionId: string }> {
    const token = randomToken();
    const tokenHash = hashToken(token);
    const csrfToken = randomToken(32);
    const csrfHash = hashToken(csrfToken);

    const now = Date.now();
    const expiresAt = new Date(now + authConfig.sessionTtlSeconds * 1000);
    const idleExpiresAt = new Date(now + authConfig.sessionIdleTtlSeconds * 1000);

    const session = await prisma.session.create({
      data: {
        userId: params.userId,
        sessionTokenHash: tokenHash,
        csrfSecretHash: csrfHash,
        expiresAt,
        idleExpiresAt,
        createdByIp: params.ip,
        createdByUserAgentHash: hashUserAgent(params.userAgent),
      },
      select: { id: true },
    });

    return { rawToken: token, sessionId: session.id };
  }

  async validateSession(rawToken: string): Promise<SessionContext> {
    const tokenHash = hashToken(rawToken);
    const cacheKey = sessionCacheKey(tokenHash);

    // ── L1: Redis cache ──────────────────────────────────────────────────────
    // Avoids any DB work on most authenticated requests. The entry lives for at most
    // a minute, so the check below still runs, and still extends the idle timeout,
    // once a minute while someone is active. Revocation evicts it immediately.
    try {
      const redis = getRedisClient();
      const cached = await redis.get(cacheKey);
      if (cached) return JSON.parse(cached) as SessionContext;
    } catch {
      // Redis unavailable — fall through to DB
    }

    // ── L2: DB lookup, shared by requests that arrive together ───────────────
    const pending = this.pendingChecks.get(tokenHash);
    if (pending) return pending;
    const check = this.checkSessionInDb(tokenHash).finally(() =>
      this.pendingChecks.delete(tokenHash),
    );
    this.pendingChecks.set(tokenHash, check);
    return check;
  }

  private async checkSessionInDb(tokenHash: string): Promise<SessionContext> {
    const session = await prisma.session.findUnique({
      where: { sessionTokenHash: tokenHash },
      include: {
        user: {
          include: {
            roles: {
              include: {
                role: true,
              },
            },
          },
        },
      },
    });

    if (!session || session.revokedAt) {
      throw new UnauthorizedException('Session not found');
    }

    if (!session.user || session.user.status !== 'active' || session.user.deletedAt) {
      throw new UnauthorizedException('Session not found');
    }

    const now = new Date();
    if (session.expiresAt <= now || session.idleExpiresAt <= now) {
      await prisma.session.update({
        where: { id: session.id },
        data: {
          revokedAt: now,
          revokeReason: 'expired',
        },
      });
      throw new UnauthorizedException('Session expired');
    }

    const { count } = await prisma.session.updateMany({
      where: { id: session.id, revokedAt: null },
      data: {
        lastSeenAt: now,
        idleExpiresAt: new Date(Date.now() + authConfig.sessionIdleTtlSeconds * 1000),
      },
    });
    // Revoked since it was read above: refuse it rather than cache it again.
    if (count === 0) throw new UnauthorizedException('Session not found');

    const ctx: SessionContext = {
      sessionId: session.id,
      userId: session.userId,
      roles: session.user.roles.map((item) => item.role.name),
      email: session.user.email,
      firstName: session.user.firstName ?? '',
      lastName: session.user.lastName ?? '',
      practiceId: session.user.practiceId,
    };

    // Cache the validated context for subsequent requests
    const cacheTtl = sessionCacheTtlSeconds(session.expiresAt, session.idleExpiresAt, now);
    if (cacheTtl > 0) {
      try {
        const redis = getRedisClient();
        await redis.set(sessionCacheKey(tokenHash), JSON.stringify(ctx), 'EX', cacheTtl);
      } catch {
        // Non-fatal — next request will re-validate from DB
      }
    }

    return ctx;
  }

  async revokeSession(rawToken: string, reason = 'logout'): Promise<void> {
    if (!rawToken) return;
    const tokenHash = hashToken(rawToken);
    await prisma.session.updateMany({
      where: {
        sessionTokenHash: tokenHash,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
        revokeReason: reason,
      },
    });
    // After the update: evicting first lets a request in between cache it again.
    await this.evictCachedSessions([tokenHash]);
  }

  async revokeAllUserSessions(userId: string, reason = 'security_event'): Promise<void> {
    // Capture token hashes first so we can evict the Redis cache after revoking —
    // otherwise a "sign out everywhere" would leave sessions valid for up to the
    // cache TTL (60s).
    const sessions = await prisma.session.findMany({
      where: { userId, revokedAt: null },
      select: { sessionTokenHash: true },
    });

    await prisma.session.updateMany({
      where: {
        userId,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
        revokeReason: reason,
      },
    });

    await this.evictCachedSessions(sessions.map((s) => s.sessionTokenHash));
  }

  /** Make a user's open sessions pick up changed details, such as a new name. */
  async refreshUserSessions(userId: string): Promise<void> {
    const sessions = await prisma.session.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { sessionTokenHash: true },
    });
    await this.evictCachedSessions(sessions.map((s) => s.sessionTokenHash));
  }

  /**
   * Revoke a specific session by its ID.
   * Only revokes if the session belongs to the given userId (prevents IDOR).
   */
  async revokeSessionById(
    sessionId: string,
    userId: string,
    reason = 'user_revoked',
  ): Promise<void> {
    // Ownership check (id + userId) prevents users from revoking others' sessions.
    const session = await prisma.session.findFirst({
      where: { id: sessionId, userId, revokedAt: null },
      select: { sessionTokenHash: true },
    });
    if (!session) return;

    await prisma.session.update({
      where: { id: sessionId },
      data: {
        revokedAt: new Date(),
        revokeReason: reason,
      },
    });

    await this.evictCachedSessions([session.sessionTokenHash]);
  }

  /** Delete cached session contexts by token hash so revocation takes effect immediately. */
  private async evictCachedSessions(tokenHashes: string[]): Promise<void> {
    if (tokenHashes.length === 0) return;
    try {
      const redis = getRedisClient();
      await Promise.all(tokenHashes.map((h) => redis.del(sessionCacheKey(h))));
    } catch {
      /* non-fatal — DB revocation stands; cache entries expire within the TTL */
    }
  }

  /**
   * Return a user's active (non-revoked, non-expired) sessions for device accountability.
   * Never returns the raw token or its hash.
   */
  async listUserSessions(userId: string): Promise<
    Array<{
      id: string;
      createdAt: Date;
      expiresAt: Date;
      idleExpiresAt: Date;
      lastSeenAt: Date | null;
      createdByIp: string | null;
      userAgentHash: string | null;
    }>
  > {
    const now = new Date();
    return prisma.session
      .findMany({
        where: {
          userId,
          revokedAt: null,
          expiresAt: { gt: now },
        },
        select: {
          id: true,
          createdAt: true,
          expiresAt: true,
          idleExpiresAt: true,
          lastSeenAt: true,
          createdByIp: true,
          createdByUserAgentHash: true,
        },
        orderBy: { lastSeenAt: 'desc' },
      })
      .then((rows) =>
        rows.map((r) => ({
          id: r.id,
          createdAt: r.createdAt,
          expiresAt: r.expiresAt,
          idleExpiresAt: r.idleExpiresAt,
          lastSeenAt: r.lastSeenAt,
          createdByIp: r.createdByIp ?? null,
          userAgentHash: r.createdByUserAgentHash ?? null,
        })),
      );
  }
}
