import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@careloop/db';
import { prisma } from '../../config/database';
import { AvailabilityService } from '../appointments/availability.service';
import { AuditService } from '../audit/audit.service';
import type { SaveProviderDto, WorkingHoursDto } from './dto';

const FIELDS = {
  id: true,
  name: true,
  specialty: true,
  isActive: true,
  schedules: {
    where: { isActive: true },
    select: { dayOfWeek: true, startMin: true, endMin: true },
    orderBy: [{ dayOfWeek: 'asc' }, { startMin: 'asc' }],
  },
} satisfies Prisma.ProviderSelect;

/** Dentists and hygienists, and the weekly hours that bookings are offered in. */
@Injectable()
export class ProvidersService {
  constructor(
    private readonly availability: AvailabilityService,
    private readonly audit: AuditService,
  ) {}

  async findAll(practiceId: string) {
    const providers = await prisma.provider.findMany({
      where: { practiceId },
      select: FIELDS,
      orderBy: { name: 'asc' },
    });
    return providers.map(({ schedules, ...provider }) => ({ ...provider, hours: schedules }));
  }

  /** Adds a provider, or replaces the details and weekly hours of the one with this id. */
  async save(practiceId: string, id: string | null, dto: SaveProviderDto, actorUserId: string) {
    this.assertHours(dto.hours);
    const details = {
      name: dto.name.trim(),
      specialty: dto.specialty?.trim() || null,
      isActive: dto.isActive,
    };

    const savedId = await prisma
      .$transaction(async (tx) => {
        if (id) {
          const { count } = await tx.provider.updateMany({
            where: { id, practiceId },
            data: details,
          });
          if (count === 0) throw new NotFoundException('Provider not found');
          await tx.providerSchedule.deleteMany({ where: { practiceId, providerId: id } });
        }
        const providerId =
          id ?? (await tx.provider.create({ data: { practiceId, ...details } })).id;
        await tx.providerSchedule.createMany({
          data: dto.hours.map(({ dayOfWeek, startMin, endMin }) => ({
            practiceId,
            providerId,
            dayOfWeek,
            startMin,
            endMin,
          })),
        });
        return providerId;
      })
      .catch((err: unknown) => {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
          throw new ConflictException('Someone with this name is already on the list');
        }
        throw err;
      });

    // Every date is affected, so clear them all.
    await this.availability.invalidateCache(practiceId, savedId, '*');
    await this.audit.record({
      practiceId,
      eventType: id ? 'provider_updated' : 'provider_created',
      outcome: 'success',
      actorUserId,
      metadata: { providerId: savedId },
    });
    return { id: savedId, ...details, hours: dto.hours };
  }

  private assertHours(hours: WorkingHoursDto[]): void {
    const sorted = [...hours].sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startMin - b.startMin);
    sorted.forEach((h, i) => {
      if (h.endMin <= h.startMin) {
        throw new BadRequestException('Working hours must end after they start');
      }
      const previous = sorted[i - 1];
      if (previous?.dayOfWeek === h.dayOfWeek && h.startMin < previous.endMin) {
        throw new BadRequestException('Working hours on the same day must not overlap');
      }
    });
  }
}
