import {
  decryptSensitiveField,
  encryptSensitiveField,
} from '../../common/security/field-encryption';
import type { IntakeDraftData } from './dto';

/** A signed form also keeps the questions as they were worded, and when it was signed. */
export type IntakeData = IntakeDraftData & { form?: unknown; signedAt?: string };

/** The form holds health details and insurance numbers, so it is stored encrypted as a whole. */
export function sealIntakeData(data: IntakeData) {
  return { enc: encryptSensitiveField(JSON.stringify(data)) };
}

/** Reads a stored form. Forms saved before encryption was added are plain, and still open. */
export function openIntakeData(stored: unknown): IntakeData {
  const enc = (stored as { enc?: unknown } | null)?.enc;
  if (typeof enc === 'string') return JSON.parse(decryptSensitiveField(enc)) as IntakeData;
  return (stored as IntakeData | null) ?? {};
}
