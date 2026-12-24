import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { DocumentRecord } from '../api/documents';
import type { AdministrativeDocument } from '../types/dental-record';
import { categoryForType, fileFormat, mergeAdminDocuments } from './admin-documents';

const entry = (
  id: string,
  extra: Partial<AdministrativeDocument> = {},
): AdministrativeDocument => ({
  id,
  title: `Entry ${id}`,
  document_type: 'consent_form',
  status: 'signed',
  date_issued: '2026-03-02',
  file_format: 'pdf',
  ...extra,
});

const file = (id: string, category = 'consent') =>
  ({
    id,
    category,
    fileName: `${id}.pdf`,
    uploadedAt: '2026-03-02T15:00:00.000Z',
  }) as DocumentRecord;

describe('mergeAdminDocuments', () => {
  it('keeps the saved details and names the stored file', () => {
    const [doc] = mergeAdminDocuments([entry('a')], [file('a')]);
    assert.equal(doc.title, 'Entry a');
    assert.equal(doc.status, 'signed');
    assert.equal(doc.file_name, 'a.pdf');
  });

  it('keeps an entry that never had a file, without claiming one', () => {
    const [doc] = mergeAdminDocuments([entry('doc-old')], []);
    assert.equal(doc.id, 'doc-old');
    assert.equal(doc.file_name, undefined);
  });

  it('shows files uploaded elsewhere, but leaves imaging to its own tab', () => {
    const docs = mergeAdminDocuments(
      [],
      [file('lab', 'lab_report'), file('xray', 'radiograph'), file('photo', 'clinical_photo')],
    );
    assert.deepEqual(
      docs.map((d) => [d.id, d.document_type, d.file_name]),
      [['lab', 'lab_report', 'lab.pdf']],
    );
  });

  it('drops an entry once its stored file has been deleted', () => {
    assert.deepEqual(mergeAdminDocuments([entry('gone', { file_name: 'gone.pdf' })], []), []);
  });
});

describe('document categories and formats', () => {
  it('uses a category the API accepts for every type', () => {
    assert.equal(categoryForType('hipaa_authorization'), 'consent');
    assert.equal(categoryForType('referral_letter'), 'referral');
    assert.equal(categoryForType('invoice'), 'other');
  });

  it('reads the format from the file name', () => {
    assert.equal(fileFormat('scan.final.PDF'), 'PDF');
    assert.equal(fileFormat('no-extension'), 'file');
  });
});
