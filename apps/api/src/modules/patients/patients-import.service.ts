import crypto from 'crypto';
import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import type { Prisma } from '@careloop/db';
import { encryptSensitiveField } from '../../common/security/field-encryption';
import { AuditService } from '../audit/audit.service';
import { checkPatientFile, PatientFileError, type ExistingPatient } from './patient-import';
import type { PreviewPatientImportDto, SavePatientImportDto } from './patients-import.dto';
import { PatientsRepository } from './patients.repository';

const SAVE_TIMEOUT_MS = 60_000;

@Injectable()
export class PatientsImportService {
  constructor(
    private readonly patientsRepository: PatientsRepository,
    private readonly audit: AuditService,
  ) {}

  private existingPatients(
    db: Prisma.TransactionClient,
    practiceId: string,
  ): Promise<ExistingPatient[]> {
    return db.patient.findMany({
      where: { practiceId },
      select: { firstName: true, lastName: true, dateOfBirth: true, externalId: true },
    });
  }

  private check(dto: PreviewPatientImportDto, existing: ExistingPatient[]) {
    try {
      return checkPatientFile(dto.csv, dto.dateFormat, existing);
    } catch (err) {
      if (err instanceof PatientFileError) throw new BadRequestException(err.message);
      throw err;
    }
  }

  /** Checks the file against the practice's patients. Saves nothing. */
  async preview(practiceId: string, dto: PreviewPatientImportDto) {
    const existing = await this.existingPatients(this.patientsRepository.prisma, practiceId);
    const { columns, rows } = this.check(dto, existing);
    return {
      columns,
      rows: rows.map(({ patient, ...row }) => ({
        ...row,
        dateOfBirth: patient?.dateOfBirth?.toISOString().slice(0, 10) ?? null,
      })),
    };
  }

  /**
   * Checks the file again and saves the good rows, all or nothing. Imports for one
   * practice run one at a time, so a double click cannot add everyone twice.
   */
  async save(practiceId: string, dto: SavePatientImportDto, actorUserId?: string) {
    try {
      const result = await this.patientsRepository.prisma.$transaction(
        async (tx) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`patient-import:${practiceId}`}))`;

          const { rows } = this.check(dto, await this.existingPatients(tx, practiceId));
          const chosen = new Set(dto.includeDuplicateRows);
          const toSave = rows.filter(
            (row) =>
              row.status === 'ready' || (row.status === 'duplicate' && chosen.has(row.rowNumber)),
          );
          if (toSave.length !== dto.expectedCount) {
            throw new ConflictException(
              'The patient list has changed since this file was checked. Check the file again.',
            );
          }

          const patients: Prisma.PatientCreateManyInput[] = [];
          const insurance: Prisma.PatientInsuranceCreateManyInput[] = [];
          for (const { patient } of toSave) {
            if (!patient) continue;
            const { insurance: cover, ...fields } = patient;
            const id = crypto.randomUUID();
            patients.push({ id, practiceId, patientType: 'existing', ...fields });
            if (cover) {
              insurance.push({
                patientId: id,
                payerName: cover.payerName,
                planName: cover.planName,
                memberIdEnc: encryptSensitiveField(cover.memberId),
                memberIdHash: crypto.createHash('sha256').update(cover.memberId).digest('hex'),
                groupNumberEnc: cover.groupNumber ? encryptSensitiveField(cover.groupNumber) : null,
              });
            }
          }
          await tx.patient.createMany({ data: patients });
          await tx.patientInsurance.createMany({ data: insurance });
          return { patientsAdded: patients.length, insuranceAdded: insurance.length };
        },
        { timeout: SAVE_TIMEOUT_MS, maxWait: 10_000 },
      );

      void this.audit.record({
        practiceId,
        eventType: 'patients_imported',
        outcome: 'success',
        actorUserId,
        metadata: result,
      });
      return result;
    } catch (err) {
      void this.audit.record({
        practiceId,
        eventType: 'patients_imported',
        outcome: 'failure',
        actorUserId,
        metadata: { error: err instanceof Error ? err.name : 'unknown' },
      });
      throw err;
    }
  }
}
