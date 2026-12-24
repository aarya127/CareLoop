import { apiFetch } from '../http/api-fetch';

/** A row of GET /patients. */
export interface PatientListItem {
  id: string;
  first_name: string;
  last_name: string;
  phone: string;
  date_of_birth?: string | null;
}

export const patientName = (p: PatientListItem): string => `${p.first_name} ${p.last_name}`;

/** Dates of birth have no time zone; reading them as local time can show the day before. */
export function formatBirthDate(value?: string | null): string {
  if (!value) return 'not recorded';
  return new Date(value).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export const patientsApi = {
  search: (term: string, limit: number) =>
    apiFetch<{ rows: PatientListItem[]; total: number }>(
      `/patients?${new URLSearchParams({ search: term, limit: String(limit) })}`,
    ),
};
