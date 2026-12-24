import { Injectable } from '@nestjs/common';
import { Prisma } from '@careloop/db';
import { prisma } from '../../config/database';
import type { ListPatientsQueryDto, PatientSort } from './dto';

const NEXT_START = Prisma.sql`(
  SELECT min(a.start) FROM "Appointment" a
  WHERE a."practiceId" = p."practiceId" AND a."patientId" = p.id
    AND a.status IN ('scheduled', 'confirmed') AND a.start >= now() AT TIME ZONE 'UTC'
)`;
const LAST_START = Prisma.sql`(
  SELECT max(a.start) FROM "Appointment" a
  WHERE a."practiceId" = p."practiceId" AND a."patientId" = p.id
    AND a.start < now() AT TIME ZONE 'UTC'
)`;
const NAME = Prisma.sql`lower(p."firstName" || ' ' || p."lastName")`;

/** Patients with nothing to sort on (no visit, no date of birth) go last either way. */
const ORDER_BY: Record<PatientSort, Record<'asc' | 'desc', Prisma.Sql>> = {
  name: { asc: Prisma.sql`${NAME} ASC`, desc: Prisma.sql`${NAME} DESC` },
  age: {
    asc: Prisma.sql`p."dateOfBirth" DESC NULLS LAST`,
    desc: Prisma.sql`p."dateOfBirth" ASC NULLS LAST`,
  },
  nextAppointment: {
    asc: Prisma.sql`${NEXT_START} ASC NULLS LAST`,
    desc: Prisma.sql`${NEXT_START} DESC NULLS LAST`,
  },
  lastVisit: {
    asc: Prisma.sql`${LAST_START} ASC NULLS LAST`,
    desc: Prisma.sql`${LAST_START} DESC NULLS LAST`,
  },
};

@Injectable()
export class PatientsRepository {
  readonly prisma = prisma;

  /**
   * One page of matching patient ids, in order, plus how many match in total. Raw SQL
   * because the list can be sorted by visit dates, which Prisma cannot order by.
   */
  async findListPage(
    practiceId: string,
    query: ListPatientsQueryDto,
  ): Promise<{ ids: string[]; total: number }> {
    const search = query.search?.trim() ?? '';
    const where = Prisma.sql`p."practiceId" = ${practiceId} ${
      search
        ? Prisma.sql`AND (
            position(lower(${search}) in ${NAME}) > 0
            OR position(${search} in coalesce(p."phoneE164", '')) > 0
          )`
        : Prisma.empty
    }`;

    const [page] = await this.prisma.$queryRaw<Array<{ ids: string[]; total: number }>>`
      SELECT
        (SELECT count(*)::int FROM "Patient" p WHERE ${where}) AS total,
        ARRAY(
          SELECT p.id FROM "Patient" p
          WHERE ${where}
          ORDER BY ${ORDER_BY[query.sort][query.direction]}, ${NAME}, p.id
          LIMIT ${query.limit} OFFSET ${query.offset}
        ) AS ids`;
    return page;
  }
}
