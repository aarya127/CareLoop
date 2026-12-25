import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { RedisThrottlerStorage } from './common/services/redis-throttler.storage';
import { HealthModule } from './modules/health/health.module';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { IntakeModule } from './modules/intake/intake.module';
import { IntakeInboxModule } from './modules/intake/intake-inbox.module';
import { PatientsModule } from './modules/patients/patients.module';
import { InsuranceModule } from './modules/insurance/insurance.module';
import { AppointmentsModule } from './modules/appointments/appointments.module';
import { ProvidersModule } from './modules/providers/providers.module';
import { TreatmentsModule } from './modules/treatments/treatments.module';
import { BillingModule } from './modules/billing/billing.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { DocumentsModule } from './modules/documents/documents.module';
import { MessagingModule } from './modules/messaging/messaging.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { AuditModule } from './modules/audit/audit.module';
import { SearchModule } from './modules/search/search.module';
import { WebhooksModule } from './modules/webhooks/webhooks.module';
import { RemindersModule } from './modules/reminders/reminders.module';
import { EmrModule } from './modules/emr/emr.module';
import { InvitationsModule } from './modules/invitations/invitations.module';
import { PatientAuthModule } from './modules/patient-auth/patient-auth.module';
import { ClaimsModule } from './modules/claims/claims.module';
import { JobsModule } from './jobs/jobs.module';
import { SessionAuthGuard } from './common/guards/session-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { rateLimitKey } from './common/security/rate-limit-key';
import { IdempotencyService } from './common/services/idempotency.service';

@Module({
  imports: [
    // Global rate limiting: 100 req/min per route by default; login overrides to 10/min.
    // Counted per signed-in user, or per IP when signed out (see rateLimitKey).
    // RedisThrottlerStorage ensures counters are shared across all API replicas.
    ThrottlerModule.forRoot({
      getTracker: rateLimitKey,
      throttlers: [{ ttl: 60000, limit: 100 }],
      storage: new RedisThrottlerStorage(),
    }),
    HealthModule,
    AuthModule,
    UsersModule,
    IntakeModule,
    IntakeInboxModule,
    PatientsModule,
    InsuranceModule,
    AppointmentsModule,
    ProvidersModule,
    TreatmentsModule,
    BillingModule,
    PaymentsModule,
    DocumentsModule,
    MessagingModule,
    AnalyticsModule,
    AuditModule,
    SearchModule,
    WebhooksModule,
    RemindersModule,
    EmrModule,
    InvitationsModule,
    PatientAuthModule,
    ClaimsModule,
    JobsModule,
  ],
  providers: [
    // Apply session auth globally; use @Public() on routes that don't need it
    { provide: APP_GUARD, useClass: SessionAuthGuard },
    // Apply role guard globally; use @Roles() to restrict
    { provide: APP_GUARD, useClass: RolesGuard },
    // Apply throttler globally
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    // Idempotency service available to all modules
    IdempotencyService,
  ],
})
export class AppModule {}
