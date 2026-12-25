import { describe, expect, it } from 'vitest';
import { checkPatientFile, parsePastDate, parseCsv, type ExistingPatient } from './patient-import';

const existing = (over: Partial<ExistingPatient> = {}): ExistingPatient => ({
  firstName: 'Ana',
  lastName: 'Lee',
  dateOfBirth: new Date('1984-03-09T00:00:00Z'),
  externalId: null,
  ...over,
});
const check = (csv: string, patients: ExistingPatient[] = []) =>
  checkPatientFile(csv, 'YMD', patients);

describe('parseCsv', () => {
  it('handles quoted commas, quotes, line breaks and a byte-order mark', () => {
    expect(parseCsv('\uFEFFa,b\r\n"1, Main","say ""hi""\nthere"\r\n')).toEqual([
      ['a', 'b'],
      ['1, Main', 'say "hi"\nthere'],
    ]);
  });
  it('detects semicolons and tabs', () => {
    expect(parseCsv('a;b\n1;2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
    expect(parseCsv('a\tb\n1\t')[1]).toEqual(['1', '']);
  });
  it('refuses an unclosed quote instead of swallowing the rest of the file', () => {
    expect(() => parseCsv('a,b\n"1,2\n3,4')).toThrow('never closed');
  });
});

describe('parsePastDate', () => {
  const iso = (value: string, format: 'YMD' | 'MDY' | 'DMY') =>
    parsePastDate(value, format)?.toISOString().slice(0, 10) ?? null;

  it('follows the chosen format', () => {
    expect(iso('03/04/1980', 'MDY')).toBe('1980-03-04');
    expect(iso('03/04/1980', 'DMY')).toBe('1980-04-03');
    expect(iso('1980-3-4 00:00:00', 'YMD')).toBe('1980-03-04');
    expect(iso('1980-03-04', 'DMY')).toBe('1980-03-04');
  });
  it('refuses impossible, future, two-digit-year and unreadable dates', () => {
    for (const value of ['2021-02-30', '2999-01-01', '80-01-02', '1980-13-01', 'May 1 1980']) {
      expect(iso(value, 'YMD')).toBeNull();
    }
    expect(iso('12/31/80', 'MDY')).toBeNull();
    expect(iso('31/12/1980', 'MDY')).toBeNull();
  });
});

describe('checkPatientFile', () => {
  it('lets family members share a phone number', () => {
    const { rows } = check(
      'First Name,Last Name,Phone\nAna,Lee,416-555-0100\nBen,Lee,416-555-0100',
    );
    expect(rows.map((r) => r.status)).toEqual(['ready', 'ready']);
    expect(rows[1].patient?.phoneE164).toBe('+14165550100');
  });

  it('skips patients imported before, by old-system ID', () => {
    const { rows } = check('ID,First name,Last name\n7,Ana,Lee-Wong', [
      existing({ externalId: '7' }),
    ]);
    expect(rows[0].status).toBe('already_imported');
  });

  it('flags the same name and birth date, in CareLoop or earlier in the file', () => {
    const { rows } = check(
      'First name,Last name,DOB\nANA,lee,1984-03-09\nBen,Ho,1990-01-01\nBen,Ho,1990-01-01\nBen,Ho,1991-01-01',
      [existing()],
    );
    expect(rows.map((r) => r.status)).toEqual(['duplicate', 'ready', 'duplicate', 'ready']);
    expect(rows[2].messages[0]).toContain('row 3');
  });

  it('flags the same name when a birth date is missing', () => {
    expect(check('First name,Last name\nAna,Lee', [existing()]).rows[0].status).toBe('duplicate');
  });

  it('reports every problem on a row, with its spreadsheet row number', () => {
    const { rows } = check(
      'First name,Last name,DOB,Phone,Email\n\n,Lee,1984-02-31,12,nope\nBen,Ho,,,',
    );
    expect(rows[0]).toMatchObject({ rowNumber: 3, status: 'error', patient: null });
    expect(rows[0].messages).toHaveLength(4);
    expect(rows[1]).toMatchObject({ rowNumber: 4, status: 'ready' });
  });

  it('rejects a repeated old-system ID within the file', () => {
    const { rows } = check('Chart #,ID,First name,Last name\n,5,Ana,Lee\n,5,Ben,Ho');
    expect(rows.map((r) => r.status)).toEqual(['ready', 'error']);
  });

  it('reads insurance, and says when it is incomplete', () => {
    const { rows } = check(
      'First name,Last name,Insurance Company,Member ID\nAna,Lee,Sun Life,A1\nBen,Ho,Manulife,',
    );
    expect(rows[0].patient?.insurance).toMatchObject({ payerName: 'Sun Life', memberId: 'A1' });
    expect(rows[1]).toMatchObject({ status: 'ready' });
    expect(rows[1].patient?.insurance).toBeNull();
    expect(rows[1].messages[0]).toContain('member ID is missing');
  });

  it('reads the last visit in the previous system', () => {
    const { rows } = check('First name,Last name,Last visit\nAna,Lee,2025-11-03\nBen,Ho,soon');
    expect(rows[0].patient?.previousLastVisit?.toISOString()).toBe('2025-11-03T12:00:00.000Z');
    expect(rows[1].status).toBe('error');
  });

  it('prefers the mobile number, then falls back to home', () => {
    const { rows } = check(
      'First name,Last name,Home Phone,Cell Phone\nAna,Lee,4165550100,6475550100\nBen,Ho,4165550100,',
    );
    expect(rows.map((r) => r.patient?.phoneE164)).toEqual(['+16475550100', '+14165550100']);
  });

  it('lists columns it does not use, and refuses files it cannot read', () => {
    expect(check('First name,Last name,Recall\nAna,Lee,x').columns.ignored).toEqual(['Recall']);
    expect(() => check('Name,Phone\nAna Lee,1')).toThrow('column headings');
    expect(() => check('First name,Last name\n')).toThrow('no patients');
  });
});
