import { Controller, Get, Injectable, Module, Req } from '@nestjs/common';
import { prisma } from '../../config/database';

/** Sign-up forms shown at once; older ones appear as these are booked. */
const MAX_WAITING = 50;

@Injectable()
export class IntakeInboxService {
  /** Patients who sent in the sign-up form and have no appointment booked since. */
  async findWaiting(practiceId: string) {
    const submissions = await prisma.intakeSubmission.findMany({
      where: { practiceId, formType: 'new_patient', status: 'pending', patientId: { not: null } },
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
        phone:
          patient!.phoneE164 ??
          (data as { demographics?: { phone?: string } }).demographics?.phone ??
          '',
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
}

@Module({ controllers: [IntakeInboxController], providers: [IntakeInboxService] })
export class IntakeInboxModule {}
