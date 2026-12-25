'use client';

import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '@/lib/http/api-error';
import {
  minutesToTime,
  providersApi,
  timeToMinutes,
  type Provider,
  type ProviderInput,
  type WorkingHours,
} from '@/lib/api/providers';

/** Monday first; the numbers are the API's, where Sunday is 0. */
const DAYS = [
  [1, 'Monday'],
  [2, 'Tuesday'],
  [3, 'Wednesday'],
  [4, 'Thursday'],
  [5, 'Friday'],
  [6, 'Saturday'],
  [0, 'Sunday'],
] as const;

const NEW_DENTIST: ProviderInput = {
  name: '',
  isActive: true,
  hours: [1, 2, 3, 4, 5].map((dayOfWeek) => ({ dayOfWeek, startMin: 540, endMin: 1020 })),
};

const inputClass =
  'rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500';

export default function DentistsPage() {
  const [dentists, setDentists] = useState<Provider[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [editing, setEditing] = useState<{ id: string | null; input: ProviderInput } | null>(null);

  const load = useCallback(async () => {
    try {
      setDentists(await providersApi.list());
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Dentists &amp; Hours</h1>
          <p className="mt-1 text-sm text-gray-600">
            Appointments can only be booked with the people listed here, during their hours.
          </p>
        </div>
        {!editing && (
          <button
            onClick={() => setEditing({ id: null, input: NEW_DENTIST })}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-white hover:bg-indigo-700"
          >
            Add dentist
          </button>
        )}
      </div>

      {editing ? (
        <DentistForm
          key={editing.id ?? 'new'}
          {...editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void load();
          }}
        />
      ) : status === 'loading' ? (
        <p className="text-sm text-gray-500">Loading…</p>
      ) : status === 'error' ? (
        <p className="text-sm text-red-600">
          Could not load the dentists. Please refresh the page.
        </p>
      ) : dentists.length === 0 ? (
        <p className="rounded-lg border border-gray-200 bg-white p-6 text-sm text-gray-600">
          No dentists yet. Add one to start booking appointments.
        </p>
      ) : (
        <ul className="divide-y divide-gray-200 rounded-lg border border-gray-200 bg-white">
          {dentists.map(({ id, specialty, ...rest }) => (
            <li key={id} className="flex items-start justify-between gap-4 p-4">
              <div className="text-sm">
                <p className="font-medium text-gray-900">
                  {rest.name}
                  {!rest.isActive && (
                    <span className="ml-2 text-gray-500">(not taking bookings)</span>
                  )}
                </p>
                {specialty && <p className="text-gray-600">{specialty}</p>}
                <p className="mt-1 text-gray-600">{describeHours(rest.hours)}</p>
              </div>
              <button
                onClick={() =>
                  setEditing({ id, input: { ...rest, specialty: specialty ?? undefined } })
                }
                className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm hover:bg-gray-50"
              >
                Edit
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function describeHours(hours: WorkingHours[]): string {
  const days = DAYS.flatMap(([day, name]) => {
    const spans = hours
      .filter((h) => h.dayOfWeek === day)
      .map((h) => `${minutesToTime(h.startMin)}–${minutesToTime(h.endMin)}`);
    return spans.length ? [`${name.slice(0, 3)} ${spans.join(', ')}`] : [];
  });
  return days.join(' · ') || 'No working hours';
}

function DentistForm({
  id,
  input,
  onClose,
  onSaved,
}: {
  id: string | null;
  input: ProviderInput;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState(input);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const setHours = (hours: WorkingHours[]) => setForm((prev) => ({ ...prev, hours }));
  const changeSpan = (span: WorkingHours, change: Partial<WorkingHours>) =>
    setHours(form.hours.map((h) => (h === span ? { ...h, ...change } : h)));

  /** The first span is a full day; another one starts an hour after the last ends. */
  const addSpan = (dayOfWeek: number, spans: WorkingHours[]) => {
    const last = spans.at(-1);
    const startMin = last ? Math.min(last.endMin + 60, 1380) : 540;
    const endMin = last ? Math.min(startMin + 180, 1439) : 1020;
    setHours([...form.hours, { dayOfWeek, startMin, endMin }]);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.hours.some((h) => Number.isNaN(h.startMin) || Number.isNaN(h.endMin))) {
      setError('Fill in every start and end time');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await providersApi.save(id, form);
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save. Please try again.');
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} className="space-y-5 rounded-lg border border-gray-200 bg-white p-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-medium text-gray-700">
          Name
          <input
            required
            maxLength={150}
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Dr. Jane Smith"
            className={`mt-1 block w-full ${inputClass}`}
          />
        </label>
        <label className="text-sm font-medium text-gray-700">
          Specialty (optional)
          <input
            maxLength={100}
            value={form.specialty ?? ''}
            onChange={(e) => setForm({ ...form, specialty: e.target.value })}
            placeholder="General dentistry"
            className={`mt-1 block w-full ${inputClass}`}
          />
        </label>
      </div>

      <label className="flex items-center gap-2 text-sm text-gray-700">
        <input
          type="checkbox"
          checked={form.isActive}
          onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
        />
        Taking bookings
      </label>

      <fieldset>
        <legend className="text-sm font-medium text-gray-700">
          Weekly hours (split a day to leave time for lunch)
        </legend>
        <div className="mt-2 divide-y divide-gray-100">
          {DAYS.map(([day, name]) => {
            const spans = form.hours.filter((h) => h.dayOfWeek === day);
            return (
              <div key={day} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                <span className="w-24 text-gray-900">{name}</span>
                {spans.length === 0 && <span className="text-gray-500">Not working</span>}
                {spans.map((span, i) => (
                  <span key={i} className="flex items-center gap-2">
                    <input
                      type="time"
                      required
                      aria-label={`${name} start`}
                      value={Number.isNaN(span.startMin) ? '' : minutesToTime(span.startMin)}
                      onChange={(e) =>
                        changeSpan(span, { startMin: timeToMinutes(e.target.value) })
                      }
                      className={inputClass}
                    />
                    to
                    <input
                      type="time"
                      required
                      aria-label={`${name} end`}
                      value={Number.isNaN(span.endMin) ? '' : minutesToTime(span.endMin)}
                      onChange={(e) => changeSpan(span, { endMin: timeToMinutes(e.target.value) })}
                      className={inputClass}
                    />
                    <button
                      type="button"
                      aria-label={`Remove ${name} hours`}
                      onClick={() => setHours(form.hours.filter((h) => h !== span))}
                      className="text-gray-500 hover:text-red-600"
                    >
                      ✕
                    </button>
                  </span>
                ))}
                <button
                  type="button"
                  onClick={() => addSpan(day, spans)}
                  className="text-indigo-600 hover:underline"
                >
                  {spans.length ? 'Split' : 'Add hours'}
                </button>
              </div>
            );
          })}
        </div>
      </fieldset>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="flex justify-end gap-3">
        <button
          type="button"
          onClick={onClose}
          disabled={saving}
          className="rounded-lg border border-gray-300 px-4 py-2 text-sm hover:bg-gray-50"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={saving}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm text-white hover:bg-indigo-700 disabled:opacity-60"
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
    </form>
  );
}
