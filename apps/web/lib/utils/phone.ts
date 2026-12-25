/**
 * Turn a phone number as people type it into +14165550123, the form the API accepts.
 * Keep in step with the API's common/utils/phone.ts.
 */
export function toE164(value: string): string | null {
  const typed = value.trim();
  if (!typed || /[^\d\s().+-]/.test(typed)) return null;
  const digits = typed.replace(/\D/g, '');
  if (typed.startsWith('+')) return /^[1-9]\d{7,14}$/.test(digits) ? `+${digits}` : null;
  if (/^[2-9]\d{9}$/.test(digits)) return `+1${digits}`;
  return /^1[2-9]\d{9}$/.test(digits) ? `+${digits}` : null;
}
