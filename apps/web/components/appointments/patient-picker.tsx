'use client';

import { useEffect, useState } from 'react';
import {
  formatBirthDate,
  patientName,
  patientsApi,
  type PatientListItem,
} from '@/lib/api/patients';

const MAX_RESULTS = 8;
const MIN_LETTERS = 2;

type Results =
  | { status: 'loading' | 'error' }
  | { status: 'ready'; rows: PatientListItem[]; total: number };

/** Find a patient by name or phone. Date of birth and phone tell apart people who share a name. */
export function PatientPicker({
  id,
  value,
  onChange,
  query,
  onQueryChange,
}: {
  id: string;
  value: PatientListItem | null;
  onChange: (patient: PatientListItem | null) => void;
  /** Held by the form, so it can tell when a name was typed but nobody was chosen. */
  query: string;
  onQueryChange: (query: string) => void;
}) {
  const [results, setResults] = useState<Results>({ status: 'loading' });
  const term = query.trim();
  const canSearch = !value && term.length >= MIN_LETTERS;

  useEffect(() => {
    if (!canSearch) return;
    setResults({ status: 'loading' });
    let replaced = false; // a newer search has started
    const timer = setTimeout(() => {
      patientsApi
        .search(term, MAX_RESULTS)
        .then((found) => {
          if (!replaced) setResults({ status: 'ready', ...found });
        })
        .catch(() => {
          if (!replaced) setResults({ status: 'error' });
        });
    }, 300);
    return () => {
      replaced = true;
      clearTimeout(timer);
    };
  }, [canSearch, term]);

  if (value) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-lg border border-input px-3 py-2 text-sm">
        <PatientSummary patient={value} />
        <button
          type="button"
          onClick={() => onChange(null)}
          className="shrink-0 text-xs text-primary hover:underline"
        >
          Change
        </button>
      </div>
    );
  }

  return (
    <div className="relative">
      <input
        id={id}
        type="search"
        value={query}
        autoComplete="off"
        placeholder="Search by name or phone"
        onChange={(e) => onQueryChange(e.target.value)}
        onKeyDown={(e) => {
          // Enter here means "search", not "book".
          if (e.key === 'Enter') e.preventDefault();
        }}
        className="w-full h-10 rounded-lg border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
      {canSearch && (
        <div
          aria-live="polite"
          className="absolute z-10 mt-1 max-h-60 w-full overflow-y-auto rounded-lg border bg-background shadow-lg"
        >
          {results.status === 'loading' && <Note>Searching…</Note>}
          {results.status === 'error' && <Note>Could not search patients. Please try again.</Note>}
          {results.status === 'ready' && (
            <>
              {results.rows.map((patient) => (
                <button
                  key={patient.id}
                  type="button"
                  onClick={() => {
                    onChange(patient);
                    onQueryChange('');
                  }}
                  className="block w-full px-3 py-2 text-left text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
                >
                  <PatientSummary patient={patient} />
                </button>
              ))}
              {results.total === 0 && <Note>No patients found</Note>}
              {results.total > results.rows.length && (
                <Note>
                  Showing {results.rows.length} of {results.total}. Type more to narrow it down.
                </Note>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function PatientSummary({ patient }: { patient: PatientListItem }) {
  return (
    <span className="block">
      <span className="block font-medium">{patientName(patient)}</span>
      <span className="block text-xs text-muted-foreground">
        Born {formatBirthDate(patient.date_of_birth)} · {patient.phone}
      </span>
    </span>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return <p className="px-3 py-2 text-xs text-muted-foreground">{children}</p>;
}
