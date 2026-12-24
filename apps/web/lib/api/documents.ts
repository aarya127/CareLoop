import { api } from '@/lib/api';

export interface DocumentRecord {
  id: string;
  patientId: string | null;
  category: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number | null;
  checksumSha256: string | null;
  status: string;
  uploadedAt: string;
}

export interface UploadUrlResponse {
  uploadUrl: string;
  documentId: string;
}

export const documentsApi = {
  listByPatient(patientId: string): Promise<DocumentRecord[]> {
    return api.get<DocumentRecord[]>(`/documents/patient/${patientId}`);
  },

  getUploadUrl(payload: {
    patientId: string;
    category: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    checksumSha256: string;
  }): Promise<UploadUrlResponse> {
    return api.post<UploadUrlResponse>('/documents/upload-url', payload);
  },

  confirmUpload(documentId: string, checksumSha256?: string): Promise<DocumentRecord> {
    return api.post<DocumentRecord>(`/documents/${documentId}/confirm`, {
      checksumSha256,
    });
  },

  getDownloadUrl(documentId: string): Promise<{ url: string; fileName: string }> {
    return api.get<{ url: string; fileName: string }>(`/documents/${documentId}/download-url`);
  },

  delete(documentId: string): Promise<void> {
    return api.delete<void>(`/documents/${documentId}`);
  },
};

// ── Client-side SHA-256 computation ────────────────────────────────────────

export async function computeSha256Hex(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

// The API enforces the same limits.
export const ALLOWED_UPLOAD_TYPES = [
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'image/heic',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
];

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

/** Why a file can't be uploaded, or null if it can. */
export function uploadProblem(file: Pick<File, 'type' | 'size'>): string | null {
  if (!ALLOWED_UPLOAD_TYPES.includes(file.type)) {
    return 'That file type is not allowed. Use a PDF, Word, image or text file.';
  }
  if (file.size === 0) return 'That file is empty.';
  if (file.size > MAX_UPLOAD_BYTES) return 'That file is over the 50 MB limit.';
  return null;
}

/** Store a file for a patient and return its document id. Throws unless storage has the file. */
export async function uploadPatientFile(
  patientId: string,
  category: string,
  file: File,
): Promise<string> {
  const problem = uploadProblem(file);
  if (problem) throw new Error(problem);

  const checksum = await computeSha256Hex(file);
  const { uploadUrl, documentId } = await documentsApi.getUploadUrl({
    patientId,
    category,
    fileName: file.name,
    mimeType: file.type,
    sizeBytes: file.size,
    checksumSha256: checksum,
  });

  const stored = await fetch(uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': file.type, 'x-amz-server-side-encryption': 'AES256' },
    body: file,
  }).catch(() => null);
  if (!stored?.ok) throw new Error('The file could not be sent to storage. Please try again.');

  await documentsApi.confirmUpload(documentId, checksum);
  return documentId;
}

export function formatBytes(bytes: number | null): string {
  if (!bytes) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export const CATEGORY_LABELS: Record<string, string> = {
  consent: 'Consent Form',
  insurance_card: 'Insurance Card',
  lab_report: 'Lab Report',
  referral: 'Referral',
  other: 'Other',
};
