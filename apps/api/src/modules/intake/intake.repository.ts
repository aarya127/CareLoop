import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import crypto from 'crypto';
import { prisma } from '../../config/database';
import type { IntakeDraftData } from './dto';
import { encryptSensitiveField } from '../../common/security/field-encryption';
import { toE164 } from '../../common/utils/phone';

@Injectable()
export class IntakeRepository {
  readonly prisma = prisma;

  async createDraft(practiceId: string, tokenHash: string, expiresAt: Date): Promise<any> {
    return this.prisma.intakeDraft.create({
      data: { practiceId, tokenHash, expiresAt, data: {} },
    });
  }

  async findDraftByCapability(id: string, tokenHash: string): Promise<any> {
    return this.prisma.intakeDraft.findFirst({
      where: { id, tokenHash, expiresAt: { gt: new Date() } },
    });
  }

  async findDraftByPractice(id: string, practiceId: string): Promise<any> {
    return this.prisma.intakeDraft.findFirst({ where: { id, practiceId } });
  }

  async updateDraft(id: string, data: IntakeDraftData): Promise<any> {
    return this.prisma.intakeDraft.update({
      where: { id },
      data: { data: data as object },
    });
  }

  async submitDraft(
    id: string,
    practiceId: string,
    data: IntakeDraftData,
    dateOfBirth: Date,
    idempotencyKey: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRawUnsafe<
        Array<{ id: string; practiceId: string; status: string }>
      >(`SELECT "id", "practiceId", "status" FROM "IntakeDraft" WHERE "id" = $1 FOR UPDATE`, id);
      const lockedDraft = rows[0];
      if (!lockedDraft || lockedDraft.practiceId !== practiceId) {
        throw new NotFoundException(`IntakeDraft ${id} not found`);
      }
      if (lockedDraft.status !== 'draft') {
        throw new ConflictException('Draft already submitted');
      }

      const demographics = data.demographics!;
      const emergencyContact = data.emergencyContact;
      const insurance = data.insurance;
      const firstName = demographics.firstName!.trim();
      const lastName = demographics.lastName!.trim();
      const phone = toE164(demographics.phone);
      const address = demographics.address;

      // Existing patients fill the form in again, and families share one phone. Only the
      // same name, birth date and phone together mean it is the same person.
      const alreadyOnFile = phone
        ? await tx.patient.findFirst({
            where: {
              practiceId,
              phoneE164: phone,
              dateOfBirth,
              firstName: { equals: firstName, mode: 'insensitive' },
              lastName: { equals: lastName, mode: 'insensitive' },
            },
          })
        : null;

      // The form is public, so it never changes a record that already exists. What
      // was typed is kept on the submission for staff to compare.
      const patient =
        alreadyOnFile ??
        (await tx.patient.create({
          data: {
            practiceId,
            firstName,
            lastName,
            dateOfBirth,
            phoneE164: phone,
            email: demographics.email?.trim() || null,
            addressStreet: address?.street?.trim() || null,
            addressCity: address?.city?.trim() || null,
            addressProvince: address?.state?.trim() || null,
            addressPostalCode: address?.zip?.trim() || null,
            patientType: 'new',
            emergencyContactName: emergencyContact?.name?.trim() || null,
            emergencyContactRelationship: emergencyContact?.relationship?.trim() || null,
            emergencyContactPhone:
              toE164(emergencyContact?.phone) ?? (emergencyContact?.phone?.trim() || null),
          },
        }));

      const insuranceRecord =
        !alreadyOnFile && insurance?.payerName && insurance.memberId
          ? await tx.patientInsurance.create({
              data: {
                patientId: patient.id,
                payerName: insurance.payerName.trim(),
                planName: insurance.planName?.trim() || null,
                memberIdEnc: encryptSensitiveField(insurance.memberId),
                memberIdHash: crypto.createHash('sha256').update(insurance.memberId).digest('hex'),
                groupNumberEnc: insurance.groupNumber
                  ? encryptSensitiveField(insurance.groupNumber)
                  : undefined,
                coverageSummary: {},
              },
            })
          : null;

      const submission = await tx.intakeSubmission.create({
        data: {
          practiceId,
          patientId: patient.id,
          formType: 'new_patient',
          status: 'pending',
          data: data as object,
        },
      });

      await tx.intakeDraft.update({
        where: { id },
        data: {
          status: 'submitted',
          patientId: patient.id,
          idempotencyKey,
          submittedAt: new Date(),
        },
      });

      return { patient, insurance: insuranceRecord, submission };
    });
  }
}
