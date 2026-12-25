'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  appointmentsApi,
  bookableSlots,
  formatSlotTime,
  type AppointmentRecord,
  type CreateAppointmentInput,
  type TimeSlot,
} from '@/lib/api/appointments';
import { patientName, type PatientListItem } from '@/lib/api/patients';
import { PatientPicker } from './patient-picker';

interface Provider {
  id: string;
  name: string;
}

interface AppointmentFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Called with the appointment that was booked or moved */
  onSaved?: (appt: AppointmentRecord) => void;
  practiceId: string;
  userId: string; // logged-in staff user
  /** Pre-fill start date/time (ISO string) */
  defaultStart?: string;
  /** Book for this patient */
  defaultPatient?: PatientListItem;
  /** Move this appointment to another time instead of booking a new one */
  moving?: MovingAppointment;
}

export type MovingAppointment = Pick<
  AppointmentRecord,
  'id' | 'title' | 'providerId' | 'start' | 'end'
>;

const DURATIONS = [15, 30, 45, 60, 90, 120];

// Build a YYYY-MM-DD string from a Date object
function toDateInput(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/** Mounted only while open, so every booking starts from an empty form. */
export function AppointmentFormModal({ isOpen, ...props }: AppointmentFormModalProps) {
  return isOpen ? <AppointmentForm {...props} /> : null;
}

function AppointmentForm({
  onClose,
  onSaved,
  practiceId,
  userId,
  defaultStart,
  defaultPatient,
  moving,
}: Omit<AppointmentFormModalProps, 'isOpen'>) {
  const today = toDateInput(new Date());

  // Form fields
  const [providers, setProviders] = useState<Provider[] | null>(null);
  const [providersError, setProvidersError] = useState(false);
  const [providerId, setProviderId] = useState(moving?.providerId ?? '');
  const [date, setDate] = useState(() => {
    const opened = moving?.start ?? defaultStart;
    const day = opened ? toDateInput(new Date(opened)) : today;
    return day < today ? today : day;
  });
  const currentLength = moving
    ? Math.round((new Date(moving.end).getTime() - new Date(moving.start).getTime()) / 60_000)
    : 30;
  const [duration, setDuration] = useState(currentLength);
  const durations = DURATIONS.includes(currentLength) ? DURATIONS : [currentLength, ...DURATIONS];
  const [patient, setPatient] = useState<PatientListItem | null>(defaultPatient ?? null);
  const [patientQuery, setPatientQuery] = useState('');
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [procedureCode, setProcedureCode] = useState('');
  const [chosenSlot, setSelectedSlot] = useState<TimeSlot | null>(null);

  // Availability
  const [slots, setSlots] = useState<TimeSlot[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [slotsError, setSlotsError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const availableSlots = bookableSlots(slots, now);
  // A chosen time stops being chosen once it passes.
  const selectedSlot = availableSlots.find((s) => s.start === chosenSlot?.start) ?? null;

  // Submit
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const iKeyRef = useRef(`appt-${Date.now()}-${Math.random().toString(36).slice(2)}`);

  // Load slots whenever provider / date / duration change
  useEffect(() => {
    if (!providerId || !date) {
      setSlots([]);
      return;
    }
    setSlotsLoading(true);
    setSlotsError(null);
    setSelectedSlot(null);
    setSubmitError(null);
    appointmentsApi
      .getSlots({ practiceId, providerId, date, duration })
      .then((found) => {
        setSlots(found);
        // Opened from an hour on the calendar: choose that time if it is free.
        const wanted = defaultStart ? new Date(defaultStart).getTime() : null;
        setSelectedSlot(
          found.find((s) => s.available && new Date(s.start).getTime() === wanted) ?? null,
        );
      })
      .catch(() => setSlotsError('Could not load availability'))
      .finally(() => setSlotsLoading(false));
  }, [practiceId, providerId, date, duration, defaultStart]);

  // Drop times as they pass while the form is open.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    appointmentsApi
      .providers()
      .then(setProviders)
      .catch(() => setProvidersError(true));
  }, []);

  // The calendar labels each appointment with its title.
  const defaultTitle = patient ? patientName(patient) : 'Appointment';

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedSlot) {
      setSubmitError('Please select a time slot');
      return;
    }
    if (bookableSlots([selectedSlot], Date.now()).length === 0) {
      setNow(Date.now());
      setSubmitError('That time has just passed. Please choose another');
      return;
    }
    if (!patient && patientQuery.trim()) {
      setSubmitError('Choose a patient from the list, or clear the search');
      return;
    }
    setSubmitting(true);
    setSubmitError(null);

    const time = { start: selectedSlot.start, end: selectedSlot.end };
    const dto: CreateAppointmentInput = {
      practiceId,
      userId,
      providerId,
      patientId: patient?.id,
      title: title || defaultTitle,
      ...time,
      notes: notes || undefined,
      procedureCode: procedureCode || undefined,
      source: 'manual',
    };

    try {
      const appt = moving
        ? await appointmentsApi.reschedule(moving.id, time)
        : await appointmentsApi.create(dto, iKeyRef.current);
      onSaved?.(appt);
      onClose();
    } catch (err: any) {
      setSubmitError(err?.message ?? 'Failed to save the appointment');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-2xl rounded-2xl bg-background shadow-xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b px-6 py-4">
          <h2 className="text-lg font-semibold">
            {moving ? `Move ${moving.title}` : 'New Appointment'}
          </h2>
          <button
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground transition-colors"
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 p-6">
            {/* Left — booking parameters */}
            <div className="space-y-4">
              {/* Provider */}
              <div>
                <label className="block text-sm font-medium mb-1">Provider *</label>
                <select
                  value={providerId}
                  onChange={(e) => setProviderId(e.target.value)}
                  disabled={Boolean(moving)}
                  className="w-full h-10 rounded-lg border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  required
                >
                  <option value="">Select provider…</option>
                  {providers?.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                {!providersError && providers?.length === 0 && (
                  <p className="mt-1 text-sm text-muted-foreground">
                    No dentists yet. An admin or manager can add them under Dentists &amp; Hours.
                  </p>
                )}
                {providersError && (
                  <p className="mt-1 text-sm text-destructive">Could not load providers</p>
                )}
              </div>

              {/* Date */}
              <div>
                <label className="block text-sm font-medium mb-1">Date *</label>
                <input
                  type="date"
                  value={date}
                  min={today}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full h-10 rounded-lg border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  required
                />
              </div>

              {/* Duration */}
              <div>
                <label className="block text-sm font-medium mb-1">Duration *</label>
                <select
                  value={duration}
                  onChange={(e) => setDuration(Number(e.target.value))}
                  className="w-full h-10 rounded-lg border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {durations.map((d) => (
                    <option key={d} value={d}>
                      {d} min
                    </option>
                  ))}
                </select>
              </div>

              {!moving && (
                <>
                  {/* Patient */}
                  <div>
                    <label htmlFor="appointment-patient" className="block text-sm font-medium mb-1">
                      Patient
                    </label>
                    <PatientPicker
                      id="appointment-patient"
                      value={patient}
                      onChange={setPatient}
                      query={patientQuery}
                      onQueryChange={setPatientQuery}
                    />
                    {!patient && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        Without a patient, no reminder can be sent.
                      </p>
                    )}
                  </div>

                  {/* Title */}
                  <div>
                    <label className="block text-sm font-medium mb-1">Title</label>
                    <input
                      type="text"
                      value={title}
                      placeholder={defaultTitle}
                      onChange={(e) => setTitle(e.target.value)}
                      className="w-full h-10 rounded-lg border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                  </div>

                  {/* Procedure code */}
                  <div>
                    <label className="block text-sm font-medium mb-1">Procedure Code</label>
                    <input
                      type="text"
                      value={procedureCode}
                      placeholder="e.g. D1110"
                      onChange={(e) => setProcedureCode(e.target.value)}
                      className="w-full h-10 rounded-lg border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                  </div>

                  {/* Notes */}
                  <div>
                    <label className="block text-sm font-medium mb-1">Notes</label>
                    <textarea
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      rows={3}
                      className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring resize-none"
                    />
                  </div>
                </>
              )}
            </div>

            {/* Right — availability table */}
            <div>
              <p className="text-sm font-medium mb-2">
                Available Slots
                {selectedSlot && (
                  <span className="ml-2 text-primary">— {formatSlotTime(selectedSlot.start)}</span>
                )}
              </p>

              {!providerId || !date ? (
                <p className="text-sm text-muted-foreground">
                  Select a provider and date to see availability.
                </p>
              ) : slotsLoading ? (
                <p className="text-sm text-muted-foreground animate-pulse">Loading slots…</p>
              ) : slotsError ? (
                <p className="text-sm text-destructive">{slotsError}</p>
              ) : availableSlots.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {slots.some((s) => s.available)
                    ? 'The free times on this date have passed. Choose a later date.'
                    : `No available slots on this date for ${duration} min.`}
                </p>
              ) : (
                <div className="grid grid-cols-3 gap-2 max-h-72 overflow-y-auto pr-1">
                  {availableSlots.map((slot) => {
                    const isSelected = selectedSlot?.start === slot.start;
                    return (
                      <button
                        key={slot.start}
                        type="button"
                        onClick={() => {
                          setSelectedSlot(slot);
                          setSubmitError(null);
                        }}
                        className={`rounded-lg border px-2 py-2 text-xs font-medium transition-colors ${
                          isSelected
                            ? 'bg-primary text-primary-foreground border-primary'
                            : 'border-border hover:bg-accent hover:text-accent-foreground'
                        }`}
                      >
                        {formatSlotTime(slot.start)}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Footer */}
          <div className="border-t px-6 py-4 flex items-center justify-between gap-3">
            {submitError && <p className="text-sm text-destructive">{submitError}</p>}
            <div className="ml-auto flex gap-3">
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting || !selectedSlot}>
                {submitting ? 'Saving…' : moving ? 'Move Appointment' : 'Book Appointment'}
              </Button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
