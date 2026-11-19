import {
  ConflictException,
  ForbiddenException,
  GoneException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma, prisma } from '@careloop/db';
import type { LoginDto } from './dto/login.dto';
import type { RegisterDto } from './dto/register.dto';
import type { SignupDto } from './dto/signup.dto';
import type { ForgotPasswordDto } from './dto/forgot-password.dto';
import type { ResetPasswordDto } from './dto/reset-password.dto';
import {
  AUTH_ERRORS,
  AUTH_LIMITS,
  AUTH_ROLES,
  PASSWORD_RESET_TOKEN_TTL_MS,
} from './auth.constants';
import {
  hashPassword,
  hashToken,
  hashUserAgent,
  passwordNeedsRehash,
  randomToken,
  verifyPassword,
} from './auth.utils';
import { SessionService } from './session.service';
import { EmailService } from '../messaging/email.service';
import { renderPasswordReset } from '../messaging/templates';

type SafeUser = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  roles: string[];
};

type LoginResult = {
  sessionToken: string;
  user: SafeUser;
};

type AdminOverview = {
  users: {
    total: number;
    active: number;
    newThisMonth: number;
    leftThisMonth: number;
    monthlyGrowthPct: number;
    leftReasons: Array<{ reason: string; count: number }>;
  };
  patients: {
    total: number;
    newThisMonth: number;
  };
  appointments: {
    thisMonth: number;
    completedThisMonth: number;
    completionRatePct: number;
  };
  activity: {
    transcriptsThisMonth: number;
    conversationsThisMonth: number;
  };
};

export interface AuthUser {
  id: string;
  email: string;
  /** Primary role, kept for display/back-compat. Authorization uses `roles`. */
  role: string;
  /** All roles assigned to the user — the full set used for RBAC checks. */
  roles: string[];
  firstName: string;
  lastName: string;
  practiceId: string;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @Inject(SessionService) private readonly sessionService: SessionService,
    @Inject(EmailService) private readonly email: EmailService,
  ) {}

  private appBaseUrl(): string {
    return process.env.APP_BASE_URL ?? process.env.WEB_URL ?? 'http://localhost:3000';
  }

  private monthStartFor(date: Date): Date {
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1, 0, 0, 0, 0));
  }

  private monthEndExclusive(start: Date): Date {
    return new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1, 0, 0, 0, 0));
  }

  private pctChange(current: number, previous: number): number {
    if (previous <= 0 && current <= 0) return 0;
    if (previous <= 0) return 100;
    return Number((((current - previous) / previous) * 100).toFixed(2));
  }

  private nowMs(): number {
    return Date.now();
  }

  private async addAuditLog(params: {
    practiceId?: string;
    eventType: string;
    outcome: 'success' | 'failure';
    actorUserId?: string;
    targetUserId?: string;
    sessionId?: string;
    ip?: string;
    userAgent?: string;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    try {
      await prisma.auditLog.create({
        data: {
          practiceId: params.practiceId,
          eventType: params.eventType,
          outcome: params.outcome,
          actorUserId: params.actorUserId,
          targetUserId: params.targetUserId,
          sessionId: params.sessionId,
          ip: params.ip,
          userAgentHash: params.userAgent ? hashUserAgent(params.userAgent) : undefined,
          authMethod: 'password',
          metadata: (params.metadata ?? {}) as Prisma.InputJsonValue,
        },
      });
    } catch (error) {
      this.logger.warn(`Audit write failed for event ${params.eventType}`);
      this.logger.debug(error);
    }
  }

  private rethrowMappedAuthError(error: unknown): never {
    if (error instanceof HttpException) {
      throw error;
    }

    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2021' || error.code === 'P2022') {
        throw new HttpException(
          'Authentication backend is not initialized. Run database migrations for auth tables.',
          HttpStatus.SERVICE_UNAVAILABLE,
        );
      }
    }

    throw error;
  }

  private async getUserRoles(userId: string): Promise<string[]> {
    const rows = await prisma.userRole.findMany({
      where: { userId },
      include: { role: true },
    });
    return rows.map((row) => row.role.name);
  }

  private async toSafeUser(userId: string): Promise<SafeUser> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
      },
    });

    if (!user) {
      throw new UnauthorizedException(AUTH_ERRORS.INVALID_CREDENTIALS);
    }

    const roles = await this.getUserRoles(userId);
    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName ?? 'CareLoop',
      lastName: user.lastName ?? 'User',
      roles,
    };
  }

  async login(dto: LoginDto, context: { ip?: string; userAgent?: string }): Promise<LoginResult> {
    try {
      const email = (dto?.email ?? '').trim().toLowerCase();
      if (!email) {
        throw new UnauthorizedException(AUTH_ERRORS.INVALID_CREDENTIALS);
      }
      const user = await prisma.user.findUnique({
        where: { email },
        select: {
          id: true,
          email: true,
          passwordHash: true,
          status: true,
          lockedUntil: true,
          failedLoginCount: true,
          practiceId: true,
        },
      });

      if (!user?.passwordHash || user.status !== 'active') {
        await this.addAuditLog({
          practiceId: user?.practiceId,
          eventType: 'login_failed',
          outcome: 'failure',
          ip: context.ip,
          userAgent: context.userAgent,
          metadata: { email },
        });
        throw new UnauthorizedException(AUTH_ERRORS.INVALID_CREDENTIALS);
      }

      if (user.lockedUntil && user.lockedUntil.getTime() > this.nowMs()) {
        throw new HttpException(AUTH_ERRORS.ACCOUNT_LOCKED, HttpStatus.TOO_MANY_REQUESTS);
      }

      const valid = await verifyPassword(dto.password, user.passwordHash);
      if (!valid) {
        // Atomic increment prevents concurrent failures on separate replicas
        // from overwriting one another. Per-IP throttling is handled globally
        // by the Redis-backed ThrottlerGuard on the login route.
        const failed = await prisma.user.update({
          where: { id: user.id },
          data: { failedLoginCount: { increment: 1 } },
          select: { failedLoginCount: true },
        });
        if (failed.failedLoginCount >= AUTH_LIMITS.LOGIN_ACCOUNT_MAX_ATTEMPTS) {
          await prisma.user.update({
            where: { id: user.id },
            data: {
              failedLoginCount: 0,
              lockedUntil: new Date(this.nowMs() + AUTH_LIMITS.LOGIN_ACCOUNT_LOCK_MS),
            },
          });
        }

        await this.addAuditLog({
          practiceId: user.practiceId,
          eventType: 'login_failed',
          outcome: 'failure',
          targetUserId: user.id,
          ip: context.ip,
          userAgent: context.userAgent,
        });

        throw new UnauthorizedException(AUTH_ERRORS.INVALID_CREDENTIALS);
      }

      await prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginCount: 0,
          lockedUntil: null,
          lastLoginAt: new Date(),
        },
      });

      // Rehash to the configured BCRYPT_ROUNDS in the background — never blocks
      // the login response. This migrates existing users to a cheaper (or
      // stronger) cost over time so tuning the work factor actually affects login
      // latency. No-op once the user is already on the target cost.
      if (passwordNeedsRehash(user.passwordHash)) {
        void hashPassword(dto.password)
          .then((newHash) =>
            prisma.user.update({ where: { id: user.id }, data: { passwordHash: newHash } }),
          )
          .catch(() => undefined);
      }

      const { rawToken, sessionId } = await this.sessionService.createSession({
        userId: user.id,
        ip: context.ip,
        userAgent: context.userAgent,
      });

      await this.addAuditLog({
        practiceId: user.practiceId,
        eventType: 'login_success',
        outcome: 'success',
        actorUserId: user.id,
        targetUserId: user.id,
        sessionId,
        ip: context.ip,
        userAgent: context.userAgent,
      });

      return {
        sessionToken: rawToken,
        user: await this.toSafeUser(user.id),
      };
    } catch (error) {
      this.rethrowMappedAuthError(error);
    }
  }

  /**
   * Self-serve organization signup: atomically creates a new Practice + its first
   * admin User, then issues a session (same result shape as login). Public, so the
   * controller rate-limits it. The new user is the admin of a brand-new, isolated
   * practice — there is no cross-tenant exposure.
   */
  async signup(dto: SignupDto, context: { ip?: string; userAgent?: string }): Promise<LoginResult> {
    const email = dto.email.trim().toLowerCase();

    const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (existing) {
      throw new ConflictException('An account with this email already exists');
    }

    const passwordHash = await hashPassword(dto.password);

    // Practice + admin role + user + role assignment must all succeed together —
    // never leave an orphan practice with no admin.
    const { userId, practiceId } = await prisma.$transaction(async (tx) => {
      const practice = await tx.practice.create({
        data: {
          name: dto.practiceName.trim(),
          timeZone: dto.timeZone?.trim() || 'America/New_York',
        },
        select: { id: true },
      });

      const role = await tx.role.upsert({
        where: { name: AUTH_ROLES.ADMIN },
        update: {},
        create: { name: AUTH_ROLES.ADMIN, description: 'admin role' },
        select: { id: true },
      });

      const user = await tx.user.create({
        data: {
          email,
          firstName: dto.firstName.trim(),
          lastName: dto.lastName.trim(),
          passwordHash,
          passwordAlgo: 'bcrypt',
          practiceId: practice.id,
          status: 'active',
        },
        select: { id: true },
      });

      await tx.userRole.create({ data: { userId: user.id, roleId: role.id } });

      return { userId: user.id, practiceId: practice.id };
    });

    const { rawToken, sessionId } = await this.sessionService.createSession({
      userId,
      ip: context.ip,
      userAgent: context.userAgent,
    });

    await this.addAuditLog({
      practiceId,
      eventType: 'signup',
      outcome: 'success',
      actorUserId: userId,
      targetUserId: userId,
      sessionId,
      ip: context.ip,
      userAgent: context.userAgent,
      metadata: { practiceId },
    });

    return { sessionToken: rawToken, user: await this.toSafeUser(userId) };
  }

  async logout(
    sessionToken: string | undefined,
    context: { userId?: string; practiceId?: string; ip?: string; userAgent?: string },
  ): Promise<void> {
    if (!sessionToken) return;

    await this.sessionService.revokeSession(sessionToken, 'logout');

    await this.addAuditLog({
      practiceId: context.practiceId,
      eventType: 'logout',
      outcome: 'success',
      actorUserId: context.userId,
      targetUserId: context.userId,
      ip: context.ip,
      userAgent: context.userAgent,
    });
  }

  /**
   * Request a password-reset email. Always returns successfully regardless of
   * whether the email matches an account — same no-enumeration principle as
   * login's identical error for "unknown email" vs "wrong password".
   */
  async forgotPassword(
    dto: ForgotPasswordDto,
    context: { ip?: string; userAgent?: string },
  ): Promise<void> {
    const email = dto.email.trim().toLowerCase();
    const user = await prisma.user.findUnique({
      where: { email },
      select: { id: true, firstName: true, status: true },
    });

    if (!user || user.status !== 'active') {
      return;
    }

    const rawToken = randomToken();
    await prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(rawToken),
        expiresAt: new Date(this.nowMs() + PASSWORD_RESET_TOKEN_TTL_MS),
        createdByIp: context.ip,
      },
    });

    const resetUrl = `${this.appBaseUrl()}/reset-password/${rawToken}`;
    const msg = renderPasswordReset({ recipientName: user.firstName ?? undefined, resetUrl });

    // Not awaited: SMTP latency would otherwise make responses for real
    // accounts measurably slower than for unknown emails (enumeration).
    void this.email
      .send({ to: email, subject: msg.subject, html: msg.html, text: msg.text })
      .catch((err) =>
        this.logger.warn(
          `Password reset email to ${email} not sent: ${err instanceof Error ? err.message : err}`,
        ),
      );
  }

  /** Public: what the reset page shows before the user sets a new password. */
  async previewResetToken(rawToken: string): Promise<{ email: string }> {
    const token = await this.loadValidResetToken(rawToken);
    return { email: token.user.email };
  }

  private async loadValidResetToken(rawToken: string) {
    const token = await prisma.passwordResetToken.findUnique({
      where: { tokenHash: hashToken(rawToken) },
      include: { user: { select: { id: true, email: true, practiceId: true, status: true } } },
    });
    // An account deactivated after the email was sent must not be revivable via the link.
    if (!token || token.usedAt || token.user.status !== 'active') {
      throw new NotFoundException('Reset link not found');
    }
    if (token.expiresAt.getTime() <= this.nowMs()) {
      throw new GoneException('This reset link has expired');
    }
    return token;
  }

  /**
   * Consume a reset token: set the new password, revoke every existing session
   * (a leaked old session must not survive a reset), then log the user in fresh.
   */
  async resetPassword(
    rawToken: string,
    dto: ResetPasswordDto,
    context: { ip?: string; userAgent?: string },
  ): Promise<LoginResult> {
    const token = await this.loadValidResetToken(rawToken);
    const passwordHash = await hashPassword(dto.password);

    const consumed = await prisma.passwordResetToken.updateMany({
      where: { id: token.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    if (consumed.count !== 1) {
      throw new GoneException('This reset link has already been used');
    }

    // Any other outstanding links (earlier requests, or an intercepted email)
    // must die with this reset, or they could undo it within the TTL.
    await prisma.passwordResetToken.updateMany({
      where: { userId: token.userId, usedAt: null },
      data: { usedAt: new Date() },
    });

    await prisma.user.update({
      where: { id: token.userId },
      data: { passwordHash, passwordAlgo: 'bcrypt', failedLoginCount: 0, lockedUntil: null },
    });

    await this.sessionService.revokeAllUserSessions(token.userId, 'password_reset');

    await this.addAuditLog({
      practiceId: token.user.practiceId,
      eventType: 'password_reset',
      outcome: 'success',
      actorUserId: token.userId,
      targetUserId: token.userId,
      ip: context.ip,
      userAgent: context.userAgent,
    });

    const { rawToken: sessionToken } = await this.sessionService.createSession({
      userId: token.userId,
      ip: context.ip,
      userAgent: context.userAgent,
    });

    return { sessionToken, user: await this.toSafeUser(token.userId) };
  }

  async getSession(sessionToken: string | undefined): Promise<{ user: SafeUser } | null> {
    if (!sessionToken) return null;

    const session = await this.sessionService.validateSession(sessionToken);
    const user = await this.toSafeUser(session.userId);
    return { user };
  }

  async register(
    practiceId: string,
    actorUserId: string,
    dto: RegisterDto,
  ): Promise<{ userId: string }> {
    const email = dto.email.trim().toLowerCase();
    const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });

    if (existing) {
      throw new ConflictException('User already exists');
    }

    const roleName = (dto.role ?? AUTH_ROLES.STAFF).trim().toLowerCase();
    const assignableRoles = [AUTH_ROLES.STAFF, AUTH_ROLES.MANAGER, AUTH_ROLES.ADMIN] as string[];
    if (!assignableRoles.includes(roleName)) {
      throw new ForbiddenException('Role cannot be assigned to a user account');
    }

    const passwordHash = await hashPassword(dto.password);
    let user: { id: string };
    try {
      user = await prisma.$transaction(async (tx) => {
        const role = await tx.role.upsert({
          where: { name: roleName },
          update: {},
          create: {
            name: roleName,
            description: `${roleName} role`,
          },
          select: { id: true },
        });

        const created = await tx.user.create({
          data: {
            email,
            firstName: dto.firstName.trim(),
            lastName: dto.lastName.trim(),
            passwordHash,
            passwordAlgo: 'bcrypt',
            practiceId,
            status: 'active',
          },
          select: { id: true },
        });

        await tx.userRole.create({
          data: {
            userId: created.id,
            roleId: role.id,
          },
        });
        return created;
      });
    } catch (error) {
      if ((error as { code?: string })?.code === 'P2002') {
        throw new ConflictException('User already exists');
      }
      throw error;
    }

    await this.addAuditLog({
      practiceId,
      eventType: 'register_user',
      outcome: 'success',
      actorUserId,
      targetUserId: user.id,
      metadata: { roleName },
    });

    return { userId: user.id };
  }

  async getAdminOverview(practiceId: string): Promise<AdminOverview> {
    const now = new Date();
    const currentMonthStart = this.monthStartFor(now);
    const nextMonthStart = this.monthEndExclusive(currentMonthStart);
    const previousMonthStart = this.monthStartFor(
      new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)),
    );

    const [
      totalUsers,
      activeUsers,
      joinedCurrent,
      joinedPrevious,
      leftCurrent,
      leftUsers,
      patientTotal,
      patientNewThisMonth,
      appointmentThisMonth,
      appointmentCompletedThisMonth,
      transcriptsThisMonth,
      conversationsThisMonth,
    ] = await Promise.all([
      prisma.user.count({ where: { practiceId } }),
      prisma.user.count({
        where: {
          practiceId,
          status: 'active',
          deletedAt: null,
        },
      }),
      prisma.user.count({
        where: {
          practiceId,
          createdAt: { gte: currentMonthStart, lt: nextMonthStart },
        },
      }),
      prisma.user.count({
        where: {
          practiceId,
          createdAt: { gte: previousMonthStart, lt: currentMonthStart },
        },
      }),
      prisma.user.count({
        where: {
          practiceId,
          deletedAt: { gte: currentMonthStart, lt: nextMonthStart },
        },
      }),
      prisma.user.findMany({
        where: {
          practiceId,
          deletedAt: { gte: currentMonthStart, lt: nextMonthStart },
        },
        select: {
          deletedReason: true,
        },
      }),
      prisma.patient.count({ where: { practiceId } }),
      prisma.patient.count({
        where: { practiceId, createdAt: { gte: currentMonthStart, lt: nextMonthStart } },
      }),
      prisma.appointment.count({
        where: { practiceId, start: { gte: currentMonthStart, lt: nextMonthStart } },
      }),
      prisma.appointment.count({
        where: {
          practiceId,
          start: { gte: currentMonthStart, lt: nextMonthStart },
          status: { in: ['completed'] },
        },
      }),
      prisma.callTranscript.count({
        where: { practiceId, createdAt: { gte: currentMonthStart, lt: nextMonthStart } },
      }),
      prisma.conversation.count({
        where: { practiceId, createdAt: { gte: currentMonthStart, lt: nextMonthStart } },
      }),
    ]);

    const completionRate =
      appointmentThisMonth > 0
        ? Number(((appointmentCompletedThisMonth / appointmentThisMonth) * 100).toFixed(2))
        : 0;

    return {
      users: {
        total: totalUsers,
        active: activeUsers,
        newThisMonth: joinedCurrent,
        leftThisMonth: leftCurrent,
        monthlyGrowthPct: this.pctChange(joinedCurrent, joinedPrevious),
        leftReasons: this.countRemovalReasons(leftUsers),
      },
      patients: {
        total: patientTotal,
        newThisMonth: patientNewThisMonth,
      },
      appointments: {
        thisMonth: appointmentThisMonth,
        completedThisMonth: appointmentCompletedThisMonth,
        completionRatePct: completionRate,
      },
      activity: {
        transcriptsThisMonth,
        conversationsThisMonth,
      },
    };
  }

  private countRemovalReasons(users: Array<{ deletedReason: string | null }>) {
    const reasonCounts = new Map<string, number>();

    for (const user of users) {
      const reason = user.deletedReason?.trim() || 'Not provided';
      reasonCounts.set(reason, (reasonCounts.get(reason) ?? 0) + 1);
    }

    return Array.from(reasonCounts.entries())
      .map(([reason, count]) => ({ reason, count }))
      .sort((left, right) => right.count - left.count);
  }

  async validateSession(token: string): Promise<{ user: AuthUser; sessionId: string } | null> {
    try {
      const session = await this.sessionService.validateSession(token);
      const user = await prisma.user.findUnique({
        where: { id: session.userId },
        select: { id: true, email: true, firstName: true, lastName: true, practiceId: true },
      });
      if (!user) return null;
      return {
        user: {
          id: user.id,
          email: user.email,
          role: session.roles[0] ?? 'STAFF',
          roles: session.roles.length > 0 ? session.roles : ['STAFF'],
          firstName: user.firstName ?? '',
          lastName: user.lastName ?? '',
          practiceId: user.practiceId,
        },
        sessionId: session.sessionId,
      };
    } catch {
      return null;
    }
  }
}
