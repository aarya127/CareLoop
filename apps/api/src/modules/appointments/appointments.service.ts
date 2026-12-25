import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { AppointmentsRepository } from './appointments.repository';
import { AvailabilityService } from './availability.service';
import { AuditService } from '../audit/audit.service';
import { IdempotencyService } from '../../common/services/idempotency.service';
import { getRedisClient } from '../../config/redis';
import type {
  CreateAppointmentDto,
  RescheduleDto,
  CancelDto,
  GetSlotsDto,
  ListAppointmentsQueryDto,
} from './dto';

export const APPT_EVENTS_CHANNEL = (practiceId: string) => `appt-events:${practiceId}`;

/** YYYY-MM-DD at the clinic. Availability is cached per clinic day, not per UTC day. */
export function localDate(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at);
}

export interface AppointmentEventPayload {
  type: 'created' | 'cancelled' | 'rescheduled';
  id: string;
  practiceId: string;
  providerId: string;
  patientId: string | null;
  title: string;
  start: string;
  end: string;
  status: string;
  source: string;
  ts: number;
}

@Injectable()
export class AppointmentsService {
  constructor(
    private readonly repo: AppointmentsRepository,
    private readonly availability: AvailabilityService,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
  ) {}

  // ── Tenancy helper ────────────────────────────────────────────────────────

  /**
   * Load an appointment and confirm it belongs to the caller's practice. Cross-
   * tenant (or missing) ids raise 404 so existence isn't disclosed. practiceId
   * always comes from the authenticated session, never client input.
   */
  private async getOwnedAppt(practiceId: string, id: string) {
    const appt = await this.repo.findById(id);
    if (!appt || appt.practiceId !== practiceId) {
      throw new NotFoundException('Appointment not found');
    }
    return appt;
  }

  /** The clinic's own time zone, which decides both its bookings and what day it is there. */
  private async practiceTimeZone(practiceId: string): Promise<string> {
    return (await this.repo.findPracticeTimeZone(practiceId)) ?? 'America/New_York';
  }

  // ── Queries ───────────────────────────────────────────────────────────────

  async findAll(practiceId: string, query: ListAppointmentsQueryDto) {
    return this.repo.findAll({
      practiceId,
      providerId: query.providerId,
      patientId: query.patientId,
      from: query.from ? new Date(query.from) : undefined,
      to: query.to ? new Date(query.to) : undefined,
      status: query.status,
      limit: query.limit,
      offset: query.offset,
    });
  }

  findProviders(practiceId: string) {
    return this.repo.findActiveProviders(practiceId);
  }

  async findById(practiceId: string, id: string) {
    return this.getOwnedAppt(practiceId, id);
  }

  async getAvailability(practiceId: string, query: GetSlotsDto) {
    if (!query.providerId || !query.date || query.duration == null) {
      throw new BadRequestException('providerId, date, and duration are required');
    }
    return this.availability.getSlots({
      practiceId,
      providerId: query.providerId,
      date: query.date,
      duration: query.duration,
    });
  }

  // ── Mutations ─────────────────────────────────────────────────────────────

  async create(
    practiceId: string,
    dto: CreateAppointmentDto,
    idempotencyKey?: string,
    actorUserId?: string,
  ) {
    if (!dto.providerId || !dto.start || !dto.end) {
      throw new BadRequestException('providerId, start, and end are required');
    }
    if (!dto.userId) {
      throw new BadRequestException('userId (the booking staff member) is required');
    }

    const start = new Date(dto.start);
    const end = new Date(dto.end);
    if (isNaN(start.getTime()) || isNaN(end.getTime())) {
      throw new BadRequestException('Invalid start or end datetime');
    }
    if (end <= start) throw new BadRequestException('end must be after start');

    const invalidReferences = await this.repo.findInvalidReferences(practiceId, {
      userId: dto.userId,
      providerId: dto.providerId,
      patientId: dto.patientId,
      roomId: dto.roomId,
    });
    if (invalidReferences.length > 0) {
      throw new BadRequestException(
        `Invalid appointment references: ${invalidReferences.join(', ')}`,
      );
    }

    if (dto.timeZone) {
      try {
        new Intl.DateTimeFormat('en-US', { timeZone: dto.timeZone }).format(start);
      } catch {
        throw new BadRequestException('timeZone must be a valid IANA time zone');
      }
    }

    // Idempotency — return cached result on replay
    const scopedIdempotencyKey = idempotencyKey
      ? `appointments:${practiceId}:${idempotencyKey}`
      : undefined;
    if (scopedIdempotencyKey) {
      const cached = await this.idempotency.claim(scopedIdempotencyKey);
      if (cached) return cached.body;
    }

    const practiceTimeZone = await this.practiceTimeZone(practiceId);
    const appointment = await this.repo.createIfAvailable({
      practiceId,
      userId: dto.userId,
      providerId: dto.providerId,
      patientId: dto.patientId,
      roomId: dto.roomId ?? undefined,
      title: dto.title ?? 'Appointment',
      start,
      end,
      timeZone: dto.timeZone ?? practiceTimeZone,
      notes: dto.notes,
      procedureCode: dto.procedureCode,
      source: dto.source ?? 'manual',
      status: 'confirmed',
    });
    if (!appointment) {
      if (scopedIdempotencyKey) await this.idempotency.release(scopedIdempotencyKey);
      throw new ConflictException('Provider has a conflicting appointment at this time');
    }

    await this.audit.record({
      practiceId,
      eventType: 'appointment_created',
      outcome: 'success',
      actorUserId: actorUserId ?? dto.userId,
      metadata: {
        appointmentId: appointment.id,
        providerId: dto.providerId,
        patientId: dto.patientId,
        start: dto.start,
        end: dto.end,
      },
    });

    // Bust availability cache
    const dateStr = localDate(start, practiceTimeZone);
    await this.availability.invalidateCache(practiceId, dto.providerId, dateStr);

    if (scopedIdempotencyKey) {
      await this.idempotency.complete(scopedIdempotencyKey, 201, appointment);
    }

    this.publishEvent({
      type: 'created',
      id: appointment.id,
      practiceId: appointment.practiceId,
      providerId: appointment.providerId,
      patientId: appointment.patientId ?? null,
      title: appointment.title,
      start: appointment.start.toISOString(),
      end: appointment.end.toISOString(),
      status: appointment.status,
      source: appointment.source,
      ts: Date.now(),
    });

    return appointment;
  }

  async reschedule(practiceId: string, id: string, dto: RescheduleDto, actorUserId?: string) {
    const appt = await this.getOwnedAppt(practiceId, id);
    if (appt.status === 'cancelled') {
      throw new BadRequestException('Cannot reschedule a cancelled appointment');
    }

    const newStart = new Date(dto.start);
    const newEnd = new Date(dto.end);
    if (isNaN(newStart.getTime()) || isNaN(newEnd.getTime())) {
      throw new BadRequestException('Invalid dates');
    }
    if (newEnd <= newStart) throw new BadRequestException('end must be after start');

    const updated = await this.repo.rescheduleIfAvailable(
      practiceId,
      id,
      appt.providerId,
      newStart,
      newEnd,
      {
        start: newStart,
        end: newEnd,
        extended: {
          ...(typeof appt.extended === 'object' && appt.extended !== null
            ? (appt.extended as object)
            : {}),
          previousStart: appt.start.toISOString(),
          previousEnd: appt.end.toISOString(),
          rescheduleReason: dto.reason,
          rescheduledAt: new Date().toISOString(),
        },
      },
    );
    if (!updated) {
      throw new ConflictException('Provider has a conflicting appointment at this time');
    }

    await this.audit.record({
      practiceId,
      eventType: 'appointment_rescheduled',
      outcome: 'success',
      actorUserId,
      metadata: {
        appointmentId: id,
        previousStart: appt.start.toISOString(),
        previousEnd: appt.end.toISOString(),
        newStart: dto.start,
        newEnd: dto.end,
        reason: dto.reason,
      },
    });

    // Bust cache for old date and new date
    const timeZone = await this.practiceTimeZone(practiceId);
    const oldDate = localDate(appt.start, timeZone);
    const newDate = localDate(newStart, timeZone);
    await Promise.all([
      this.availability.invalidateCache(practiceId, appt.providerId, oldDate),
      oldDate !== newDate
        ? this.availability.invalidateCache(practiceId, appt.providerId, newDate)
        : Promise.resolve(),
    ]);

    this.publishEvent({
      type: 'rescheduled',
      id: updated.id,
      practiceId: updated.practiceId,
      providerId: updated.providerId,
      patientId: updated.patientId ?? null,
      title: updated.title,
      start: updated.start.toISOString(),
      end: updated.end.toISOString(),
      status: updated.status,
      source: updated.source,
      ts: Date.now(),
    });

    return updated;
  }

  async cancel(practiceId: string, id: string, dto: CancelDto, actorUserId?: string) {
    const appt = await this.getOwnedAppt(practiceId, id);
    if (appt.status === 'cancelled') {
      throw new BadRequestException('Appointment is already cancelled');
    }

    const notes = dto.reason
      ? `${appt.notes ?? ''}\nCancellation reason: ${dto.reason}`.trim()
      : (appt.notes ?? undefined);

    const updated = await this.repo.update(id, {
      status: 'cancelled',
      notes,
      extended: {
        ...(typeof appt.extended === 'object' && appt.extended !== null
          ? (appt.extended as object)
          : {}),
        cancelledAt: new Date().toISOString(),
        cancelReason: dto.reason,
      },
    });

    await this.audit.record({
      practiceId,
      eventType: 'appointment_cancelled',
      outcome: 'success',
      actorUserId,
      metadata: { appointmentId: id, reason: dto.reason },
    });

    // Bust availability cache
    const dateStr = localDate(appt.start, await this.practiceTimeZone(practiceId));
    await this.availability.invalidateCache(practiceId, appt.providerId, dateStr);

    this.publishEvent({
      type: 'cancelled',
      id: updated.id,
      practiceId: updated.practiceId,
      providerId: updated.providerId,
      patientId: updated.patientId ?? null,
      title: updated.title,
      start: updated.start.toISOString(),
      end: updated.end.toISOString(),
      status: updated.status,
      source: updated.source,
      ts: Date.now(),
    });

    return updated;
  }

  // ── Redis pub/sub event publishing ───────────────────────────────────────

  private publishEvent(payload: AppointmentEventPayload): void {
    // Fire-and-forget — SSE is a UX enhancement; don't fail the mutation if Redis is down
    getRedisClient()
      .publish(APPT_EVENTS_CHANNEL(payload.practiceId), JSON.stringify(payload))
      .catch(() => {});
  }
}
