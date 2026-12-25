'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Check, Copy, Link2 } from 'lucide-react';
import { useAuth } from '@/lib/auth/auth-context';
import { MANAGEMENT_ROLES } from '@/lib/auth/types';
import { intakeApi, type WaitingPatient } from '@/lib/api/intake';
import { formatBirthDate, patientName, type PatientListItem } from '@/lib/api/patients';
import { ApiError } from '@/lib/http/api-error';

/** The sign-up link for new patients, and those who sent the form in but aren't booked yet. */
export function NewPatientSignUps({
  refreshKey,
  onBook,
}: {
  /** Changes when an appointment is booked, so the list is read again. */
  refreshKey: number;
  onBook: (patient: PatientListItem) => void;
}) {
  const { user } = useAuth();
  const [waiting, setWaiting] = useState<WaitingPatient[]>([]);
  const [waitingError, setWaitingError] = useState(false);
  const [link, setLink] = useState<{ url: string; expiresAt: string } | null>(null);
  const [creating, setCreating] = useState(false);
  const [linkError, setLinkError] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let replaced = false;
    intakeApi
      .waiting()
      .then((found) => {
        if (replaced) return;
        setWaiting(found);
        setWaitingError(false);
      })
      .catch(() => {
        if (!replaced) setWaitingError(true);
      });
    return () => {
      replaced = true;
    };
  }, [refreshKey]);

  const createLink = async () => {
    setCreating(true);
    setLinkError('');
    setCopied(false);
    try {
      setLink(await intakeApi.createLink());
    } catch (err) {
      setLinkError(err instanceof ApiError ? err.message : 'Could not create the link.');
    } finally {
      setCreating(false);
    }
  };

  const copyLink = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link.url);
      setCopied(true);
    } catch {
      /* the link is on screen to copy by hand */
    }
  };

  return (
    <section className="rounded-lg border border-gray-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold text-gray-900">New patient sign-ups</h2>
          <p className="text-sm text-gray-600">
            {waitingError
              ? 'Could not load the sign-ups waiting to be booked.'
              : waiting.length === 0
                ? 'Nobody is waiting to be booked.'
                : `${waiting.length} waiting to be booked`}
          </p>
        </div>
        {user && MANAGEMENT_ROLES.includes(user.role) && (
          <button
            onClick={createLink}
            disabled={creating}
            className="flex items-center gap-2 rounded-lg border border-gray-300 px-4 py-2 hover:bg-gray-50 disabled:opacity-60"
          >
            <Link2 className="h-4 w-4" />
            {creating ? 'Creating…' : 'Get sign-up link'}
          </button>
        )}
      </div>

      {linkError && <p className="mt-3 text-sm text-red-600">{linkError}</p>}

      {link && (
        <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3">
          <p className="text-sm text-emerald-900">
            Send this link to new patients. It works until{' '}
            {new Date(link.expiresAt).toLocaleDateString()}.
          </p>
          <div className="mt-2 flex items-center gap-2">
            <input
              readOnly
              aria-label="Sign-up link"
              value={link.url}
              onFocus={(e) => e.target.select()}
              className="min-w-0 flex-1 rounded-lg border border-emerald-200 bg-white px-3 py-2 text-xs text-gray-700"
            />
            <button
              onClick={copyLink}
              className="flex items-center gap-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm hover:bg-gray-50"
            >
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
        </div>
      )}

      {waiting.length > 0 && (
        <ul className="mt-4 max-h-72 divide-y divide-gray-100 overflow-y-auto border-t border-gray-100">
          {waiting.map(({ id, submittedAt, phone, patient }) => {
            const listed: PatientListItem = { ...patient, phone: phone || 'no phone' };
            return (
              <li key={id} className="flex items-center justify-between gap-4 py-3">
                <div className="text-sm">
                  <p className="font-medium text-gray-900">{patientName(listed)}</p>
                  <p className="text-gray-600">
                    Born {formatBirthDate(patient.date_of_birth)} · {listed.phone} · sent{' '}
                    {new Date(submittedAt).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <Link
                    href={`/admin/patients/${patient.id}/sign-up-form`}
                    className="text-sm text-indigo-700 hover:underline"
                  >
                    View form
                  </Link>
                  <button
                    onClick={() => onBook(listed)}
                    className="rounded-lg bg-indigo-600 px-4 py-2 text-sm text-white hover:bg-indigo-700"
                  >
                    Book
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
