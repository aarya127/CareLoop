import { isValidEmail } from '@careloop/shared';
import { toE164 } from '../../common/utils/phone';

/**
 * Reads a clinic's patient spreadsheet (CSV) and decides what would happen to each row.
 * Pure: no database and no writes, so the preview and the save apply the same rules.
 */

export const DATE_FORMATS = ['YMD', 'MDY', 'DMY'] as const;
export type DateFormat = (typeof DATE_FORMATS)[number];

export const MAX_IMPORT_ROWS = 5_000;

/** A problem with the file as a whole. The message is shown to staff. */
export class PatientFileError extends Error {}

/**
 * Accepted headings per field, compared without case, spaces or punctuation. When a file
 * has several headings for one field, the first one listed here that has a value wins.
 */
const HEADINGS = {
  externalId: ['patientid', 'patientnumber', 'patientno', 'chartnumber', 'chartno', 'chart', 'id'],
  firstName: ['firstname', 'first', 'givenname', 'patientfirstname'],
  lastName: ['lastname', 'last', 'surname', 'familyname', 'patientlastname'],
  dateOfBirth: ['dateofbirth', 'dob', 'birthdate', 'birthday'],
  previousLastVisit: ['lastvisit', 'lastvisitdate', 'lastappointment', 'lastseen'],
  phone: ['mobilephone', 'cellphone', 'mobile', 'cell', 'phone', 'phonenumber', 'homephone'],
  email: ['email', 'emailaddress'],
  gender: ['gender', 'sex'],
  addressStreet: ['address', 'street', 'streetaddress', 'address1', 'addressline1'],
  addressCity: ['city', 'town'],
  addressProvince: ['province', 'state', 'provincestate', 'stateprovince'],
  addressPostalCode: ['postalcode', 'postcode', 'zip', 'zipcode'],
  addressCountry: ['country'],
  payerName: [
    'insurancecompany',
    'insurance',
    'insurancecarrier',
    'carrier',
    'insurer',
    'primaryinsurance',
  ],
  planName: ['insuranceplan', 'planname', 'plan'],
  memberId: ['memberid', 'insurancememberid', 'certificatenumber', 'certificate', 'subscriberid'],
  groupNumber: ['groupnumber', 'policynumber', 'group', 'policy', 'grouppolicynumber'],
} as const;

type Field = keyof typeof HEADINGS;
const FIELDS = Object.keys(HEADINGS) as Field[];

const MAX_LENGTH: Partial<Record<Field, [label: string, max: number]>> = {
  externalId: ['Patient ID', 64],
  firstName: ['First name', 100],
  lastName: ['Last name', 100],
  email: ['Email', 254],
  addressStreet: ['Address', 200],
  addressCity: ['City', 100],
  addressProvince: ['Province', 100],
  addressPostalCode: ['Postal code', 20],
  addressCountry: ['Country', 100],
  payerName: ['Insurance company', 150],
  planName: ['Insurance plan', 150],
  memberId: ['Member ID', 100],
  groupNumber: ['Group number', 100],
};

const GENDERS: Record<string, string> = {
  m: 'male',
  male: 'male',
  f: 'female',
  female: 'female',
  x: 'other',
  other: 'other',
  prefernottosay: 'prefer_not_to_say',
};

export interface ExistingPatient {
  firstName: string;
  lastName: string;
  dateOfBirth: Date | null;
  externalId: string | null;
}

export interface ImportedPatient {
  externalId: string | null;
  firstName: string;
  lastName: string;
  dateOfBirth: Date | null;
  previousLastVisit: Date | null;
  phoneE164: string | null;
  email: string | null;
  gender: string | null;
  addressStreet: string | null;
  addressCity: string | null;
  addressProvince: string | null;
  addressPostalCode: string | null;
  addressCountry: string | null;
  insurance: {
    payerName: string;
    planName: string | null;
    memberId: string;
    groupNumber: string | null;
  } | null;
}

/**
 * ready: will be added. duplicate: looks like someone else, added only if staff say so.
 * already_imported: same old-system ID as a patient we have. error: must be fixed in the file.
 */
export type ImportRowStatus = 'ready' | 'duplicate' | 'already_imported' | 'error';

export interface CheckedRow {
  /** Row number as the spreadsheet shows it; the headings are row 1. */
  rowNumber: number;
  name: string;
  status: ImportRowStatus;
  /** Why the row will not be added, or what will be left out of it. */
  messages: string[];
  patient: ImportedPatient | null;
}

export interface CheckedFile {
  columns: { used: string[]; ignored: string[] };
  rows: CheckedRow[];
}

/** Splits CSV text into records, honouring quoted cells that contain commas or line breaks. */
export function parseCsv(text: string): string[][] {
  const input = text.replace(/^\uFEFF/, '');
  const firstLine = input.slice(0, input.search(/[\r\n]|$/));
  const count = (char: string) => firstLine.split(char).length;
  const delimiter = [',', ';', '\t'].reduce((best, c) => (count(c) > count(best) ? c : best));

  const records: string[][] = [];
  let record: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (input[i + 1] === '"') cell += input[++i];
      else quoted = false;
    } else if (char === '"' && cell.trim() === '') {
      cell = '';
      quoted = true;
    } else if (char === delimiter) {
      record.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && input[i + 1] === '\n') i++;
      records.push([...record, cell]);
      record = [];
      cell = '';
    } else {
      cell += char;
    }
  }
  if (quoted) {
    throw new PatientFileError('The file has an opening quote (") that is never closed.');
  }
  if (cell !== '' || record.length > 0) records.push([...record, cell]);
  return records;
}

const simplify = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** A past day, or null when the value is not a real past date in the chosen format. */
export function parsePastDate(value: string, format: DateFormat): Date | null {
  // Exports often add a time ("1980-05-01 00:00:00"); only the day matters here.
  const parts = /^(\d{1,4})[-/.](\d{1,2})[-/.](\d{1,4})(?:[T ].*)?$/.exec(value)?.slice(1);
  if (!parts) return null;
  // A leading four-digit year is unambiguous whatever the chosen format.
  const [year, month, day] =
    format === 'YMD' || parts[0].length === 4
      ? parts
      : format === 'MDY'
        ? [parts[2], parts[0], parts[1]]
        : [parts[2], parts[1], parts[0]];
  if (year.length !== 4 || day.length > 2) return null;

  const date = new Date(`${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}T00:00:00.000Z`);
  const isRealDay = !Number.isNaN(date.getTime()) && date.getUTCDate() === Number(day);
  return isRealDay && date.getUTCFullYear() >= 1900 && date <= new Date() ? date : null;
}

function matchColumns(headings: string[]) {
  const keys = headings.map(simplify);
  const columns = Object.fromEntries(
    FIELDS.map((field) => [
      field,
      (HEADINGS[field] as readonly string[]).flatMap((heading) =>
        keys.flatMap((key, index) => (key === heading ? [index] : [])),
      ),
    ]),
  ) as Record<Field, number[]>;

  if (!columns.firstName.length || !columns.lastName.length) {
    throw new PatientFileError(
      'The first row must have column headings that include "First name" and "Last name".',
    );
  }
  const matched = new Set(Object.values(columns).flat());
  const named = headings.map((h) => h.trim());
  return {
    columns,
    used: named.filter((_, i) => matched.has(i)),
    ignored: named.filter((h, i) => h && !matched.has(i)),
  };
}

function readPatient(cells: Record<Field, string>, dateFormat: DateFormat) {
  const errors: string[] = [];
  const notes: string[] = [];

  if (!cells.firstName) errors.push('First name is missing');
  if (!cells.lastName) errors.push('Last name is missing');
  for (const field of FIELDS) {
    const limit = MAX_LENGTH[field];
    if (limit && cells[field].length > limit[1]) {
      errors.push(`${limit[0]} is longer than ${limit[1]} characters`);
    }
  }

  const dateOfBirth = cells.dateOfBirth ? parsePastDate(cells.dateOfBirth, dateFormat) : null;
  if (cells.dateOfBirth && !dateOfBirth) {
    errors.push(`Date of birth "${cells.dateOfBirth}" doesn't fit the chosen date format`);
  }
  const previousLastVisit = cells.previousLastVisit
    ? parsePastDate(cells.previousLastVisit, dateFormat)
    : null;
  if (cells.previousLastVisit && !previousLastVisit) {
    errors.push(`Last visit "${cells.previousLastVisit}" doesn't fit the chosen date format`);
  }
  // Shown in the clinic's own time zone, where midnight UTC would be the day before.
  previousLastVisit?.setUTCHours(12);
  const phoneE164 = cells.phone ? toE164(cells.phone) : null;
  if (cells.phone && !phoneE164) errors.push(`Phone "${cells.phone}" isn't a complete number`);
  if (cells.email && !isValidEmail(cells.email)) {
    errors.push(`Email "${cells.email}" isn't a valid address`);
  }

  const gender = GENDERS[simplify(cells.gender)] ?? null;
  if (cells.gender && !gender) notes.push(`Gender "${cells.gender}" will be left blank`);

  const { payerName, memberId } = cells;
  if (Boolean(payerName) !== Boolean(memberId)) {
    notes.push(
      `Insurance will be left out: ${payerName ? 'member ID' : 'insurance company'} is missing`,
    );
  }

  const patient: ImportedPatient = {
    externalId: cells.externalId || null,
    firstName: cells.firstName,
    lastName: cells.lastName,
    dateOfBirth,
    previousLastVisit,
    phoneE164,
    email: cells.email || null,
    gender,
    addressStreet: cells.addressStreet || null,
    addressCity: cells.addressCity || null,
    addressProvince: cells.addressProvince || null,
    addressPostalCode: cells.addressPostalCode || null,
    addressCountry: cells.addressCountry || null,
    insurance:
      payerName && memberId
        ? {
            payerName,
            planName: cells.planName || null,
            memberId,
            groupNumber: cells.groupNumber || null,
          }
        : null,
  };
  return { patient, errors, notes };
}

type Person = Pick<ExistingPatient, 'firstName' | 'lastName' | 'dateOfBirth'>;

/** Finds people with the same name whose birth dates match, or can't be compared. */
class PeopleByName {
  private readonly people = new Map<string, Array<{ dob: number | null; label: string }>>();

  private key = (p: Person) => `${simplify(p.firstName)}|${simplify(p.lastName)}`;

  add(person: Person, label: string) {
    const key = this.key(person);
    const entry = { dob: person.dateOfBirth?.getTime() ?? null, label };
    this.people.set(key, [...(this.people.get(key) ?? []), entry]);
  }

  /** Describes the first likely match. */
  find(person: Person): string | null {
    const dob = person.dateOfBirth?.getTime() ?? null;
    const match = this.people
      .get(this.key(person))
      ?.find((p) => p.dob === null || dob === null || p.dob === dob);
    if (!match) return null;
    const sameBirthDate = dob !== null && match.dob === dob;
    return `Same name${sameBirthDate ? ' and date of birth' : ''} as ${match.label}`;
  }
}

export function checkPatientFile(
  csv: string,
  dateFormat: DateFormat,
  existing: ExistingPatient[],
): CheckedFile {
  const [headings = [], ...records] = parseCsv(csv);
  const { columns, used, ignored } = matchColumns(headings);

  const filled = records
    .map((record, index) => ({ record, rowNumber: index + 2 }))
    .filter(({ record }) => record.some((cell) => cell.trim()));
  if (filled.length === 0) throw new PatientFileError('The file has headings but no patients.');
  if (filled.length > MAX_IMPORT_ROWS) {
    throw new PatientFileError(
      `The file has ${filled.length} patients. Split it into files of ${MAX_IMPORT_ROWS} or fewer.`,
    );
  }

  const savedIds = new Set(existing.flatMap((p) => p.externalId ?? []));
  const rowByFileId = new Map<string, number>();
  const people = new PeopleByName();
  for (const patient of existing) people.add(patient, 'a patient already in CareLoop');

  const rows = filled.map(({ record, rowNumber }): CheckedRow => {
    const cells = Object.fromEntries(
      FIELDS.map((field) => [
        field,
        columns[field].map((i) => (record[i] ?? '').trim()).find(Boolean) ?? '',
      ]),
    ) as Record<Field, string>;
    const name = `${cells.firstName} ${cells.lastName}`.trim();
    const { patient, errors, notes } = readPatient(cells, dateFormat);
    const { externalId } = patient;

    if (externalId && savedIds.has(externalId)) {
      const messages = [`Patient ID ${externalId} is already in CareLoop`];
      return { rowNumber, name, status: 'already_imported', messages, patient };
    }
    const sameIdRow = externalId ? rowByFileId.get(externalId) : undefined;
    if (sameIdRow) errors.push(`Patient ID ${externalId} is also on row ${sameIdRow}`);
    else if (externalId) rowByFileId.set(externalId, rowNumber);
    if (errors.length) return { rowNumber, name, status: 'error', messages: errors, patient: null };

    const likely = people.find(patient);
    people.add(patient, `row ${rowNumber}`);
    if (likely) {
      return { rowNumber, name, status: 'duplicate', messages: [likely, ...notes], patient };
    }
    return { rowNumber, name, status: 'ready', messages: notes, patient };
  });

  return { columns: { used, ignored }, rows };
}
