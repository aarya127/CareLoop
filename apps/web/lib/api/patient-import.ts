import { apiFetch } from '../http/api-fetch';

export type DateFormat = 'YMD' | 'MDY' | 'DMY';

export type ImportRowStatus = 'ready' | 'duplicate' | 'already_imported' | 'error';

export interface ImportRow {
  rowNumber: number;
  name: string;
  dateOfBirth: string | null;
  status: ImportRowStatus;
  messages: string[];
}

export interface ImportPreview {
  columns: { used: string[]; ignored: string[] };
  rows: ImportRow[];
}

export interface ImportResult {
  patientsAdded: number;
  insuranceAdded: number;
}

/** Just under the API's 1 MB request limit. */
const MAX_REQUEST_BYTES = 1_000_000;

/** Excel often saves CSV in the older Windows encoding, which would garble names like "Zoé". */
export function decodeCsv(bytes: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

export const isTooLarge = (csv: string): boolean =>
  new Blob([JSON.stringify(csv)]).size > MAX_REQUEST_BYTES - 50_000;

const post = <T>(path: string, body: unknown) =>
  apiFetch<T>(path, { method: 'POST', body: JSON.stringify(body) });

export const patientImportApi = {
  preview: (csv: string, dateFormat: DateFormat) =>
    post<ImportPreview>('/patients/import/preview', { csv, dateFormat }),
  save: (
    csv: string,
    dateFormat: DateFormat,
    includeDuplicateRows: number[],
    expectedCount: number,
  ) =>
    post<ImportResult>('/patients/import', {
      csv,
      dateFormat,
      includeDuplicateRows,
      expectedCount,
    }),
};
