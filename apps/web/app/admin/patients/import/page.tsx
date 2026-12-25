'use client';

import React, { useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, Download, FileSpreadsheet } from 'lucide-react';
import {
  decodeCsv,
  isTooLarge,
  patientImportApi,
  type DateFormat,
  type ImportPreview,
  type ImportResult,
  type ImportRowStatus,
} from '@/lib/api/patient-import';
import { formatBirthDate } from '@/lib/api/patients';
import { useAuth } from '@/lib/auth/auth-context';
import { MANAGEMENT_ROLES } from '@/lib/auth/types';

/** Long lists are cut off on screen; every row is still imported. */
const ROWS_SHOWN = 200;

const TEMPLATE =
  'Patient ID,First name,Last name,Date of birth,Last visit,Phone,Email,Gender,Address,City,Province,' +
  'Postal code,Country,Insurance company,Insurance plan,Member ID,Group number\r\n';

const STATUSES: Array<{ status: ImportRowStatus; label: string; help: string; color: string }> = [
  {
    status: 'error',
    label: 'Need fixing',
    help: 'These won’t be added. Fix them in the spreadsheet and upload it again; patients already added are skipped when the file has a Patient ID column.',
    color: 'text-red-700',
  },
  {
    status: 'duplicate',
    label: 'Possible duplicates',
    help: 'These look like someone already listed, so they won’t be added unless you tick them.',
    color: 'text-amber-700',
  },
  {
    status: 'ready',
    label: 'Ready to add',
    help: 'These will be added as patients.',
    color: 'text-green-700',
  },
  {
    status: 'already_imported',
    label: 'Already in CareLoop',
    help: 'These were imported before and will be skipped. Their details won’t change.',
    color: 'text-gray-700',
  },
];

const patientCount = (n: number) => `${n} ${n === 1 ? 'patient' : 'patients'}`;

export default function ImportPatientsPage() {
  const { user } = useAuth();
  const [csv, setCsv] = useState('');
  const [fileName, setFileName] = useState('');
  const [dateFormat, setDateFormat] = useState<DateFormat | ''>('');
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [included, setIncluded] = useState<Set<number>>(new Set());
  const [shown, setShown] = useState<ImportRowStatus>('ready');
  const [result, setResult] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const latestFile = useRef(0);

  const resetCheck = () => {
    setPreview(null);
    setIncluded(new Set());
    setError('');
  };

  const chooseFile = async (file: File | undefined) => {
    const request = ++latestFile.current;
    resetCheck();
    setCsv('');
    setFileName('');
    if (!file) return;
    if (/\.xlsx?$/i.test(file.name)) {
      setError('This is an Excel file. In Excel, use Save As and choose CSV, then upload that.');
      return;
    }
    const text = decodeCsv(await file.arrayBuffer());
    if (request !== latestFile.current) return; // a newer file has replaced this one
    if (isTooLarge(text)) {
      setError('This file is too large. Split it into smaller files and import them one by one.');
      return;
    }
    setCsv(text);
    setFileName(file.name);
  };

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const check = () =>
    run(async () => {
      if (!dateFormat) return;
      const checked = await patientImportApi.preview(csv, dateFormat);
      setIncluded(new Set());
      setPreview(checked);
      const firstWithRows = STATUSES.find((s) => checked.rows.some((r) => r.status === s.status));
      setShown(firstWithRows?.status ?? 'ready');
    });

  const countOf = (status: ImportRowStatus) =>
    preview?.rows.filter((r) => r.status === status).length ?? 0;
  const total = countOf('ready') + included.size;

  const save = () =>
    run(async () => {
      if (!dateFormat) return;
      setResult(await patientImportApi.save(csv, dateFormat, [...included], total));
    });

  const toggle = (rowNumber: number) =>
    setIncluded((prev) => {
      const next = new Set(prev);
      if (!next.delete(rowNumber)) next.add(rowNumber);
      return next;
    });

  if (user && !MANAGEMENT_ROLES.includes(user.role)) {
    return <p className="text-gray-600">Only admins and managers can import patients.</p>;
  }

  if (result) {
    return (
      <div className="mx-auto max-w-xl rounded-lg border border-gray-200 bg-white p-8 text-center">
        <CheckCircle2 className="mx-auto h-12 w-12 text-green-600" />
        <h1 className="mt-4 text-2xl font-bold text-gray-900">
          {patientCount(result.patientsAdded)} added
        </h1>
        <p className="mt-2 text-gray-600">
          Insurance details were added for {result.insuranceAdded}.
        </p>
        <Link
          href="/admin/patients"
          className="mt-6 inline-block rounded-lg bg-indigo-600 px-4 py-2 text-white hover:bg-indigo-700"
        >
          View patient list
        </Link>
      </div>
    );
  }

  const current = STATUSES.find((s) => s.status === shown)!;
  const rows = preview?.rows.filter((r) => r.status === shown) ?? [];

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/admin/patients"
          className="inline-flex items-center gap-1 text-sm text-gray-600 hover:text-gray-900"
        >
          <ArrowLeft className="h-4 w-4" /> Patient list
        </Link>
        <h1 className="mt-2 text-3xl font-bold text-gray-900">Import Patients</h1>
        <p className="mt-2 text-gray-600">
          Bring in patients from your previous system. You’ll see what will happen before anything
          is saved.
        </p>
      </div>

      <div className="space-y-5 rounded-lg border border-gray-200 bg-white p-6">
        <div>
          <label htmlFor="file" className="block text-sm font-medium text-gray-700">
            Patient spreadsheet (CSV)
          </label>
          <input
            id="file"
            type="file"
            accept=".csv,.txt,.xls,.xlsx,text/csv"
            disabled={busy}
            onChange={(e) => void chooseFile(e.target.files?.[0])}
            className="mt-2 block w-full text-sm text-gray-700 file:mr-4 file:rounded-lg file:border-0 file:bg-indigo-50 file:px-4 file:py-2 file:text-indigo-700"
          />
          <p className="mt-2 text-sm text-gray-500">
            The first row needs headings. First name and last name are required. Include a Patient
            ID column if you can, so uploading again never adds the same person twice.{' '}
            <a
              href={`data:text/csv;charset=utf-8,${encodeURIComponent(TEMPLATE)}`}
              download="careloop-patients.csv"
              className="inline-flex items-center gap-1 text-indigo-600 hover:underline"
            >
              <Download className="h-3.5 w-3.5" /> Download a template
            </a>
          </p>
        </div>

        <div>
          <label htmlFor="date-format" className="block text-sm font-medium text-gray-700">
            How are dates written in the file?
          </label>
          <select
            id="date-format"
            value={dateFormat}
            disabled={busy}
            onChange={(e) => {
              resetCheck();
              setDateFormat(e.target.value as DateFormat | '');
            }}
            className="mt-2 rounded-lg border border-gray-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="">Choose one</option>
            <option value="YMD">Year first (1980-12-31)</option>
            <option value="MDY">Month first (12/31/1980)</option>
            <option value="DMY">Day first (31/12/1980)</option>
          </select>
        </div>

        <button
          onClick={() => void check()}
          disabled={!csv || !dateFormat || busy}
          className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <FileSpreadsheet className="h-4 w-4" />
          {busy && !preview ? 'Checking...' : 'Check file'}
        </button>
        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        )}
      </div>

      {preview && (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {STATUSES.map(({ status, label, color }) => (
              <button
                key={status}
                onClick={() => setShown(status)}
                aria-pressed={shown === status}
                className={`rounded-lg border bg-white p-4 text-left ${
                  shown === status ? 'border-indigo-600 ring-1 ring-indigo-600' : 'border-gray-200'
                }`}
              >
                <span className={`block text-2xl font-bold ${color}`}>{countOf(status)}</span>
                <span className="text-sm text-gray-600">{label}</span>
              </button>
            ))}
          </div>

          {preview.columns.ignored.length > 0 && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              These columns won’t be imported: {preview.columns.ignored.join(', ')}. If one of them
              matters, rename its heading to match the template.
            </p>
          )}

          <div className="rounded-lg border border-gray-200 bg-white">
            <p className="border-b border-gray-200 px-6 py-4 text-sm text-gray-600">
              {rows.length === 0 ? 'No rows here.' : current.help}
              {rows.length > ROWS_SHOWN && ` Showing the first ${ROWS_SHOWN} of ${rows.length}.`}
            </p>
            {rows.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                    <tr>
                      {shown === 'duplicate' && <th className="px-6 py-3">Add anyway</th>}
                      <th className="px-6 py-3">Row</th>
                      <th className="px-6 py-3">Patient</th>
                      {shown !== 'error' && <th className="px-6 py-3">Date of birth</th>}
                      <th className="px-6 py-3">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {rows.slice(0, ROWS_SHOWN).map((row) => (
                      <tr key={row.rowNumber}>
                        {shown === 'duplicate' && (
                          <td className="px-6 py-3">
                            <input
                              type="checkbox"
                              aria-label={`Add ${row.name} anyway`}
                              checked={included.has(row.rowNumber)}
                              disabled={busy}
                              onChange={() => toggle(row.rowNumber)}
                            />
                          </td>
                        )}
                        <td className="px-6 py-3 text-gray-500">{row.rowNumber}</td>
                        <td className="px-6 py-3 font-medium text-gray-900">
                          {row.name || 'No name'}
                        </td>
                        {shown !== 'error' && (
                          <td className="px-6 py-3 text-gray-600">
                            {formatBirthDate(row.dateOfBirth)}
                          </td>
                        )}
                        <td className="px-6 py-3 text-gray-600">{row.messages.join('. ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-4">
            <span className="text-sm text-gray-600">From {fileName}</span>
            <button
              onClick={() => void save()}
              disabled={total === 0 || busy}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {busy ? 'Working...' : `Add ${patientCount(total)}`}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
