import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import crypto from 'crypto';
import { prisma } from '../../config/database';
import type { IntakeDraftData } from './dto';
import { encryptSensitiveField } from '../../common/security/field-encryption';
import { toE164 } from '../../common/utils/phone';
import { INTAKE_FORM } from './intake-form';
import { openIntakeData, sealIntakeData } from './intake-data';

const openDraft = <T extends { data: unknown }>(draft: T | null) =>
  draft && { ...draft, data: openIntakeData(draft.data) };

/** The filled-in rows of a list, or none when the patient answered "no" above it. */
const listed = <K extends string, T extends Record<K, string>>(
  answer: string | undefined,
  rows: T[] | undefined,
  key: K,
): T[] => (answer === 'yes' ? (rows ?? []).filter((row) => row[key].trim()) : []);

@Injectable()
export class IntakeRepository {
  readonly prisma = prisma;

  async createDraft(practiceId: string, tokenHash: string, expiresAt: Date): Promise<any> {
    return this.prisma.intakeDraft.create({
      data: { practiceId, tokenHash, expiresAt, data: {} },
    });
  }

  async findDraftByCapability(id: string, tokenHash: string): Promise<any> {
    return openDraft(
      await this.prisma.intakeDraft.findFirst({
        where: { id, tokenHash, expiresAt: { gt: new Date() } },
      }),
    );
  }

  async findDraftByPractice(id: string, practiceId: string): Promise<any> {
    return openDraft(await this.prisma.intakeDraft.findFirst({ where: { id, practiceId } }));
  }

  async updateDraft(id: string, data: IntakeDraftData): Promise<any> {
    return openDraft(
      await this.prisma.intakeDraft.update({
        where: { id },
        data: { data: sealIntakeData(data) },
      }),
    );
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
            gender: demographics.gender || null,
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

      // Allergies and medicines have to be on the chart, where the dentist looks for them.
      if (!alreadyOnFile) {
        const onChart = { practiceId, patientId: patient.id };
        const allergies = listed(data.health?.hasAllergies, data.health?.allergies, 'allergen');
        if (allergies.length) {
          await tx.allergy.createMany({
            data: allergies.map((a) => ({
              ...onChart,
              allergen: a.allergen.trim(),
              severity: a.emergency ? 'life_threatening' : 'moderate',
              reaction: a.reaction?.trim() || 'Not described on the sign-up form',
            })),
          });
        }
        const medications = listed(data.health?.takesMedications, data.health?.medications, 'name');
        if (medications.length) {
          await tx.medication.createMany({
            data: medications.map((m) => ({
              ...onChart,
              name: m.name.trim(),
              dosage: m.dose?.trim() || null,
              notes: m.reason?.trim() || null,
            })),
          });
        }
        if (data.health?.conditions?.length) {
          await tx.condition.createMany({
            data: data.health.conditions.map((name) => ({
              ...onChart,
              name,
              notes: 'Reported by the patient on the sign-up form (now or in the past)',
            })),
          });
        }
      }

      const submission = await tx.intakeSubmission.create({
        data: {
          practiceId,
          patientId: patient.id,
          formType: 'new_patient',
          status: 'pending',
          data: sealIntakeData({
            ...data,
            form: INTAKE_FORM,
            signedAt: new Date().toISOString(),
          }),
        },
      });

      await tx.intakeDraft.update({
        where: { id },
        data: {
          status: 'submitted',
          data: {}, // the submission holds the answers; no second copy is kept
          patientId: patient.id,
          idempotencyKey,
          submittedAt: new Date(),
        },
      });

      return { patient, insurance: insuranceRecord, submission };
    });
  }
}
