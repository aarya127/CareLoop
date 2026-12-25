import { createDecipheriv, createHash } from 'node:crypto';
import { prisma } from '@careloop/db';
import type { AutomationConfig } from './automation';

const PREFIX = 'v1:';

/** Opens what the API's `encryptSensitiveField` wrote. */
function decrypt(value: string): string {
  const secret = process.env.ENCRYPTION_KEY;
  if (!secret || !value.startsWith(PREFIX)) throw new Error('The form cannot be read');
  const payload = Buffer.from(value.slice(PREFIX.length), 'base64');
  const key = createHash('sha256').update(secret).digest();
  const decipher = createDecipheriv('aes-256-gcm', key, payload.subarray(0, 12));
  decipher.setAuthTag(payload.subarray(12, 28));
  return Buffer.concat([decipher.update(payload.subarray(28)), decipher.final()]).toString('utf8');
}

/** The answer on one signed form, or null if that form did not ask. */
function answerOn(stored: unknown): boolean | null {
  try {
    const enc = (stored as { enc?: unknown } | null)?.enc;
    const form = (typeof enc === 'string' ? JSON.parse(decrypt(enc)) : stored) as {
      consent?: { reminders?: unknown };
    } | null;
    return form?.consent ? form.consent.reminders === true : null;
  } catch {
    return false; // unreadable, so it may well be a no
  }
}

/**
 * What patients answered on their sign-up form about being sent reminders. The newest
 * form that asked counts. Patients who were never asked, such as imported ones, are missing.
 */
export async function reminderAnswers(
  practiceId: string,
  patientIds: string[],
): Promise<Map<string, boolean>> {
  const forms = await prisma.intakeSubmission.findMany({
    where: { practiceId, patientId: { in: patientIds }, formType: 'new_patient' },
    orderBy: { submittedAt: 'desc' },
    select: { patientId: true, data: true },
  });
  const answers = new Map<string, boolean>();
  for (const { patientId, data } of forms) {
    if (answers.has(patientId!)) continue;
    const answer = answerOn(data);
    if (answer !== null) answers.set(patientId!, answer);
  }
  return answers;
}

/**
 * A "no" always holds. Without an answer, patients are still reminded of a visit they
 * booked, but only invited back if the clinic has chosen that.
 */
export function mayRemind(
  kind: 'visit' | 'recall',
  answer: boolean | undefined,
  config: Pick<AutomationConfig, 'inviteUnanswered'>,
): boolean {
  return answer ?? (kind === 'visit' || config.inviteUnanswered);
}
