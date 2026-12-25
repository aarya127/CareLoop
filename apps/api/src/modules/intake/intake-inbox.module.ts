import {
  Controller,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { prisma } from '../../config/database';
import { CurrentUser } from '../../common/decorators';
import { RequireRole } from '../../common/guards';
import { AuditModule } from '../audit/audit.module';
import { AuditService } from '../audit/audit.service';
import { EMR_CLINICAL_ROLES } from '../auth/auth.constants';
import { openIntakeData } from './intake-data';

/** Sign-up forms shown at once; older ones appear as these are booked. */
const MAX_WAITING = 50;

interface Actor {
  id: string;
  practiceId: string;
}

@Injectable()
export class IntakeInboxService {
  constructor(private readonly audit: AuditService) {}

  /** The forms a patient has signed, newest first, with every answer. */
  async findForPatient(actor: Actor, patientId: string) {
    const forms = await prisma.intakeSubmission.findMany({
      where: { practiceId: actor.practiceId, patientId },
      orderBy: { submittedAt: 'desc' },
    });
    void this.audit.record({
      practiceId: actor.practiceId,
      eventType: 'intake_form_viewed',
      outcome: 'success',
      actorUserId: actor.id,
      metadata: { patientId },
    });
    const reviewers = await prisma.user.findMany({
      where: { id: { in: forms.flatMap((f) => f.reviewedBy ?? []) } },
      select: { id: true, firstName: true, lastName: true },
    });
    return forms.map(({ id, submittedAt, reviewedAt, reviewedBy, data }) => {
      const reviewer = reviewers.find((u) => u.id === reviewedBy);
      return {
        id,
        submittedAt,
        reviewedAt,
        reviewedBy: reviewer
          ? `${reviewer.firstName ?? ''} ${reviewer.lastName ?? ''}`.trim() || null
          : null,
        data: openIntakeData(data),
      };
    });
  }

  /** The regulator expects the dentist to review and date the patient's history. */
  async markReviewed(actor: Actor, id: string) {
    const { count } = await prisma.intakeSubmission.updateMany({
      where: { id, practiceId: actor.practiceId, reviewedAt: null },
      data: { status: 'reviewed', reviewedAt: new Date(), reviewedBy: actor.id },
    });
    if (!count) throw new NotFoundException('This form was not found, or is already reviewed');
    void this.audit.record({
      practiceId: actor.practiceId,
      eventType: 'intake_form_reviewed',
      outcome: 'success',
      actorUserId: actor.id,
      metadata: { submissionId: id },
    });
    return { reviewed: true };
  }

  /** Patients who sent in the sign-up form and have no appointment booked since. */
  async findWaiting(practiceId: string) {
    const submissions = await prisma.intakeSubmission.findMany({
      where: {
        practiceId,
        formType: 'new_patient',
        status: { not: 'archived' },
        patientId: { not: null },
      },
      orderBy: { submittedAt: 'desc' },
      include: {
        patient: {
          select: { id: true, firstName: true, lastName: true, dateOfBirth: true, phoneE164: true },
        },
      },
    });
    const booked = await prisma.appointment.findMany({
      where: {
        practiceId,
        patientId: { in: submissions.map((s) => s.patientId!) },
        status: { not: 'cancelled' },
      },
      select: { patientId: true, start: true },
    });

    const seen = new Set<string>();
    return submissions
      .filter(({ patientId, submittedAt }) => {
        if (seen.has(patientId!)) return false; // the same person sent the form twice
        seen.add(patientId!);
        return !booked.some((a) => a.patientId === patientId && a.start >= submittedAt);
      })
      .slice(0, MAX_WAITING)
      .map(({ id, submittedAt, patient, data }) => ({
        id,
        submittedAt,
        // As typed, because a number shared with a relative is not on the patient's record.
        phone: patient!.phoneE164 ?? openIntakeData(data).demographics?.phone ?? '',
        patient: {
          id: patient!.id,
          first_name: patient!.firstName,
          last_name: patient!.lastName,
          date_of_birth: patient!.dateOfBirth,
        },
      }));
  }
}

@Controller('intake-submissions')
export class IntakeInboxController {
  constructor(private readonly inbox: IntakeInboxService) {}

  /** GET /intake-submissions/waiting — new patients still to be booked (practice from session). */
  @Get('waiting')
  findWaiting(@Req() req: { user: { practiceId: string } }) {
    return this.inbox.findWaiting(req.user.practiceId);
  }

  /** GET /intake-submissions?patientId= — the forms this patient has signed. */
  @Get()
  findForPatient(@CurrentUser() actor: Actor, @Query('patientId') patientId: string) {
    return this.inbox.findForPatient(actor, patientId ?? '');
  }

  /** PUT /intake-submissions/:id/review — clinical staff only. */
  @Put(':id/review')
  @RequireRole(...EMR_CLINICAL_ROLES)
  markReviewed(@CurrentUser() actor: Actor, @Param('id') id: string) {
    return this.inbox.markReviewed(actor, id);
  }
}

@Module({
  imports: [AuditModule],
  controllers: [IntakeInboxController],
  providers: [IntakeInboxService],
})
export class IntakeInboxModule {}
