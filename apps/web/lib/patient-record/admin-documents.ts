import type { DocumentRecord } from '../api/documents';
import type { AdministrativeDocument } from '../types/dental-record';

type DocumentType = AdministrativeDocument['document_type'];

/** What staff fill in; the rest of an entry comes from the stored file. */
export type AdminDocumentDetails = Pick<
  AdministrativeDocument,
  'title' | 'document_type' | 'status' | 'date_issued' | 'linked_procedure' | 'notes'
>;

const IMAGING = new Set(['radiograph', 'clinical_photo']); // shown on the Imaging tab

const CATEGORY_BY_TYPE: Partial<Record<DocumentType, string>> = {
  consent_form: 'consent',
  hipaa_authorization: 'consent',
  treatment_plan: 'treatment_plan',
  referral_letter: 'referral',
  insurance_card: 'insurance_card',
  lab_report: 'lab_report',
};

const TYPE_BY_CATEGORY: Record<string, DocumentType> = {
  consent: 'consent_form',
  treatment_plan: 'treatment_plan',
  referral: 'referral_letter',
  insurance_card: 'insurance_card',
  lab_report: 'lab_report',
};

/** The storage category for a document type. */
export const categoryForType = (type: DocumentType) => CATEGORY_BY_TYPE[type] ?? 'other';

export const fileFormat = (fileName: string) => /\.([a-z0-9]{1,5})$/i.exec(fileName)?.[1] ?? 'file';

/** Today, or the given moment, as YYYY-MM-DD where the user is. */
export const localDay = (value?: string) =>
  (value ? new Date(value) : new Date()).toLocaleDateString('en-CA');

/**
 * Join the saved details to the files actually in storage. Files uploaded elsewhere are
 * included, entries whose file was deleted are dropped, and `file_name` is set only when
 * the file really exists.
 */
export function mergeAdminDocuments(
  saved: AdministrativeDocument[],
  files: DocumentRecord[],
): AdministrativeDocument[] {
  const stored = new Map(files.filter((f) => !IMAGING.has(f.category)).map((f) => [f.id, f]));
  const known = new Set(saved.map((doc) => doc.id));

  const uploadedElsewhere = [...stored.values()]
    .filter((file) => !known.has(file.id))
    .map(
      (file): AdministrativeDocument => ({
        id: file.id,
        title: file.fileName,
        document_type: TYPE_BY_CATEGORY[file.category] ?? 'other',
        status: 'pending',
        date_issued: localDay(file.uploadedAt),
        file_name: file.fileName,
        file_format: fileFormat(file.fileName),
      }),
    );

  const withDetails = saved
    .filter((doc) => !doc.file_name || stored.has(doc.id))
    .map((doc) => ({ ...doc, file_name: stored.get(doc.id)?.fileName }));

  return [...uploadedElsewhere, ...withDetails];
}
