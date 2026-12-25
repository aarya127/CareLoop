/**
 * Turn a phone number as people type it into E.164, the form reminders are sent to.
 * Ten digits are read as a Canadian or US number. Returns null when it isn't a usable number.
 */
export function toE164(value: string | null | undefined): string | null {
  const typed = value?.trim() ?? '';
  if (!typed || /[^\d\s().+-]/.test(typed)) return null;
  const digits = typed.replace(/\D/g, '');
  if (typed.startsWith('+')) return /^[1-9]\d{7,14}$/.test(digits) ? `+${digits}` : null;
  if (/^[2-9]\d{9}$/.test(digits)) return `+1${digits}`;
  return /^1[2-9]\d{9}$/.test(digits) ? `+${digits}` : null;
}
