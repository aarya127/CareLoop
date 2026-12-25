'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { AlertTriangle } from 'lucide-react';
import { addMonths, endOfMonth, format, startOfMonth, subMonths } from 'date-fns';
import { appointmentsApi, type AppointmentRecord } from '@/lib/api/appointments';
import {
  AppointmentFormModal,
  type MovingAppointment,
} from '@/components/appointments/appointment-form-modal';
import { useAppointmentEvents, type AppointmentEvent } from '@/hooks/useAppointmentEvents';
import { useAuth } from '@/lib/auth/auth-context';
import { PUBLIC_API_URL } from '@/lib/config/api-client';
import { classifyHttpStatus } from '@/lib/patient-record/load-state';
import type { ApiPatient } from '@/lib/patient-record/profile';
import TopNavigation from '@/components/shared/top-navigation';
import { CalendarControls } from '@/components/calendar/calendar-controls';
import { CustomMonthView } from '@/components/calendar/custom-month-view';
import { CustomDayView } from '@/components/calendar/custom-day-view';
import { CustomWeekView } from '@/components/calendar/custom-week-view';
import { PatientDetailDrawer } from '@/components/calendar/patient-detail-drawer';
import type {
  CalendarView,
  CalendarAppointment,
  CalendarState,
  PatientDrawerData,
} from '@/lib/types/calendar';
import {
  generateMonthViewDays,
  generateWeekViewDays,
  navigateCalendar,
  getNavigationDisplayText,
  nextVisitAfterView,
} from '@/lib/utils/calendar-helpers';

/** API sources: manual | ai_booked | rescheduled (older rows may say `ai`). */
function toCalendarSource(source?: string | null): CalendarAppointment['source'] {
  if (source === 'ai_booked' || source === 'ai') return 'AI';
  if (source === 'rescheduled') return 'Rescheduled';
  return 'Manual';
}

/** API statuses: scheduled | confirmed | pending | completed | cancelled | no_show. */
function toCalendarStatus(status?: string | null): CalendarAppointment['status'] {
  if (status === 'no_show') return 'no-show';
  if (status === 'completed' || status === 'cancelled') return status;
  return 'scheduled';
}

/** Map an API AppointmentRecord to CalendarAppointment */
function toCalendarAppt(a: AppointmentRecord): CalendarAppointment {
  return {
    id: a.id,
    patientId: a.patientId ?? '',
    patientName: a.title,
    startTime: new Date(a.start),
    endTime: new Date(a.end),
    duration: Math.round((new Date(a.end).getTime() - new Date(a.start).getTime()) / 60_000),
    procedure: a.procedureCode ?? '',
    doctorId: a.providerId,
    doctorName: '',
    source: toCalendarSource(a.source),
    status: toCalendarStatus(a.status),
  };
}

async function fetchDrawerPatient(patientId: string): Promise<PatientDrawerData['patient']> {
  try {
    const res = await fetch(`${PUBLIC_API_URL}/patients/${encodeURIComponent(patientId)}`, {
      credentials: 'include',
    });
    const outcome = classifyHttpStatus(res.status);
    if (outcome !== 'ok') return { status: 'error', reason: outcome };
    const p = (await res.json()) as ApiPatient;
    const insurance = p.insuranceRecords?.[0];
    return {
      status: 'ready',
      isEmpty: false,
      data: {
        id: p.id,
        firstName: p.firstName,
        lastName: p.lastName,
        dateOfBirth: p.dateOfBirth ? String(p.dateOfBirth).slice(0, 10) : '',
        phone: p.phoneE164 ?? '',
        gender: p.gender ?? '',
        insurance: insurance
          ? {
              payerName: insurance.payerName,
              planName: insurance.planName ?? '',
              memberIdMasked: insurance.memberIdMasked ?? '',
            }
          : undefined,
      },
    };
  } catch {
    return { status: 'error', reason: 'network' };
  }
}

/** A YYYY-MM-DD day as a local date, or today when it is missing or not a day. */
function openingDate(day?: string): Date {
  const date = new Date(`${day}T12:00:00`);
  return Number.isNaN(date.getTime()) ? new Date() : date;
}

export default function CustomCalendarPage({
  embedded = false,
  openOn,
}: {
  /** Drops the page's own top bar, for use inside the admin layout. */
  embedded?: boolean;
  /** The day to open on, as YYYY-MM-DD. Today when left out. */
  openOn?: string;
}) {
  const { user } = useAuth();
  const practiceId = user?.practiceId ?? '';

  const [loadedAppointments, setAppointments] = useState<CalendarAppointment[]>([]);
  const [dentists, setDentists] = useState<Array<{ id: string; name: string }>>([]);
  const appointments = useMemo(
    () =>
      loadedAppointments.map((a) => ({
        ...a,
        doctorName: dentists.find((d) => d.id === a.doctorId)?.name ?? '',
      })),
    [loadedAppointments, dentists],
  );
  const [apptStatus, setApptStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [reloadKey, setReloadKey] = useState(0);
  const [bookingModalOpen, setBookingModalOpen] = useState(false);
  const [defaultStart, setDefaultStart] = useState<string | undefined>();
  const [moving, setMoving] = useState<MovingAppointment | undefined>();

  const [calendarState, setCalendarState] = useState<CalendarState>(() => ({
    currentDate: openingDate(openOn),
    selectedDate: openingDate(openOn),
    viewMode: 'week',
    selectedAppointment: null,
    isDrawerOpen: false,
    isBookingModalOpen: false,
    focusedAppointmentId: null,
  }));

  const [drawerData, setDrawerData] = useState<PatientDrawerData | null>(null);

  // Load the visible month plus one either side; refetch when navigating to another month.
  const monthKey = format(calendarState.currentDate, 'yyyy-MM');
  useEffect(() => {
    if (!practiceId) return;
    let cancelled = false;
    const anchor = calendarState.currentDate;
    setApptStatus('loading');
    appointmentsApi
      .list({
        practiceId,
        from: startOfMonth(subMonths(anchor, 1)).toISOString(),
        to: endOfMonth(addMonths(anchor, 1)).toISOString(),
      })
      .then((records) => {
        if (cancelled) return;
        setAppointments(records.map(toCalendarAppt));
        setApptStatus('ready');
      })
      .catch(() => {
        if (!cancelled) setApptStatus('error');
      });
    return () => {
      cancelled = true;
    };
    // Keyed on monthKey (not currentDate) so day/week navigation within a month doesn't refetch.
  }, [practiceId, monthKey, reloadKey]);

  // The calendar still works without the names, so a failure here is not shown.
  useEffect(() => {
    if (!practiceId) return;
    appointmentsApi
      .providers()
      .then(setDentists)
      .catch(() => {});
  }, [practiceId]);

  // Live appointment board: apply SSE events from colleagues' mutations
  const handleAppointmentEvent = useCallback((event: AppointmentEvent) => {
    setAppointments((prev) => {
      switch (event.type) {
        case 'created': {
          if (prev.some((a) => a.id === event.id)) return prev; // already present
          const mapped: CalendarAppointment = {
            id: event.id,
            patientId: event.patientId ?? '',
            patientName: event.title,
            startTime: new Date(event.start),
            endTime: new Date(event.end),
            duration: Math.round(
              (new Date(event.end).getTime() - new Date(event.start).getTime()) / 60_000,
            ),
            procedure: '',
            doctorId: event.providerId,
            doctorName: '',
            source: toCalendarSource(event.source),
            status: 'scheduled',
          };
          return [...prev, mapped];
        }
        case 'cancelled':
          return prev.map((a) =>
            a.id === event.id ? { ...a, status: 'cancelled' as CalendarAppointment['status'] } : a,
          );
        case 'rescheduled':
          return prev.map((a) =>
            a.id === event.id
              ? {
                  ...a,
                  startTime: new Date(event.start),
                  endTime: new Date(event.end),
                  duration: Math.round(
                    (new Date(event.end).getTime() - new Date(event.start).getTime()) / 60_000,
                  ),
                  status: toCalendarStatus(event.status),
                }
              : a,
          );
        default:
          return prev;
      }
    });
  }, []);

  useAppointmentEvents(practiceId || undefined, handleAppointmentEvent);

  // Handle view mode change
  const handleViewModeChange = (mode: CalendarView) => {
    setCalendarState((prev) => ({ ...prev, viewMode: mode }));
  };

  // Handle navigation (prev/next)
  const handleNavigate = (dir: 'prev' | 'next') => {
    if (calendarState.viewMode !== 'agenda') {
      const newDate = navigateCalendar(calendarState.currentDate, dir, calendarState.viewMode);
      // The day view shows selectedDate, so it has to move too.
      setCalendarState((prev) => ({ ...prev, currentDate: newDate, selectedDate: newDate }));
    }
  };

  const goToDate = (date: Date) =>
    setCalendarState((prev) => ({ ...prev, currentDate: date, selectedDate: date }));

  // Handle today button
  const handleToday = () => goToDate(new Date());

  // Handle day click (from month view)
  const handleDayClick = (date: Date) => {
    setCalendarState((prev) => ({
      ...prev,
      selectedDate: date,
      viewMode: 'day',
      currentDate: date,
    }));
  };

  // Open the drawer immediately, then fill in the real patient record.
  const handleAppointmentClick = (appointment: CalendarAppointment) => {
    const patientId = appointment.patientId;
    setDrawerData({
      appointment,
      patient: patientId ? { status: 'loading' } : { status: 'ready', data: null, isEmpty: true },
    });
    setCalendarState((prev) => ({
      ...prev,
      selectedAppointment: appointment,
      isDrawerOpen: true,
    }));
    if (!patientId) return;
    fetchDrawerPatient(patientId).then((patient) =>
      setDrawerData((cur) =>
        cur?.appointment.id === appointment.id ? { appointment, patient } : cur,
      ),
    );
  };

  // Handle slot click (booking)
  const handleSlotClick = (time: Date) => {
    setDefaultStart(time.toISOString());
    setBookingModalOpen(true);
  };

  // Close drawer
  const closeDrawer = () => {
    setCalendarState((prev) => ({
      ...prev,
      isDrawerOpen: false,
      selectedAppointment: null,
    }));
  };

  const handleMove = (appointment: CalendarAppointment) => {
    closeDrawer();
    setMoving({
      id: appointment.id,
      title: appointment.patientName,
      providerId: appointment.doctorId,
      start: appointment.startTime.toISOString(),
      end: appointment.endTime.toISOString(),
    });
    setBookingModalOpen(true);
  };

  const handleCancel = async (appointment: CalendarAppointment) => {
    if (!confirm(`Cancel "${appointment.patientName}"?`)) return;
    try {
      await appointmentsApi.cancel(appointment.id, 'Cancelled by staff');
      setAppointments((prev) =>
        prev.map((a) => (a.id === appointment.id ? { ...a, status: 'cancelled' } : a)),
      );
      closeDrawer();
    } catch {
      alert('Failed to cancel appointment.');
    }
  };

  const closeBooking = () => {
    setBookingModalOpen(false);
    setMoving(undefined);
  };

  // Generate view data based on current view mode
  const monthDays = generateMonthViewDays(calendarState.currentDate, appointments);
  const weekDays = generateWeekViewDays(calendarState.currentDate, appointments);
  const nextVisit =
    apptStatus === 'ready' && calendarState.viewMode !== 'agenda'
      ? nextVisitAfterView(calendarState.currentDate, calendarState.viewMode, appointments)
      : null;

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't trigger while booking or typing
      if (bookingModalOpen) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }

      switch (e.key) {
        case 'ArrowLeft':
          e.preventDefault();
          handleNavigate('prev');
          break;
        case 'ArrowRight':
          e.preventDefault();
          handleNavigate('next');
          break;
        case 'd':
          setCalendarState((prev) => ({ ...prev, viewMode: 'day' }));
          break;
        case 'w':
          setCalendarState((prev) => ({ ...prev, viewMode: 'week' }));
          break;
        case 'm':
          setCalendarState((prev) => ({ ...prev, viewMode: 'month' }));
          break;
        case 't':
          handleToday();
          break;
        case 'Escape':
          closeDrawer();
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [calendarState.currentDate, calendarState.viewMode, bookingModalOpen]);

  return (
    <div
      className={
        embedded
          ? 'flex h-[calc(100vh-7rem)] min-h-[32rem] flex-col overflow-hidden rounded-xl border border-gray-200 bg-gray-50'
          : 'min-h-screen bg-gray-50 flex flex-col'
      }
    >
      {!embedded && <TopNavigation />}

      <main className="flex-1 flex flex-col">
        {/* Calendar Controls */}
        <CalendarControls
          viewMode={calendarState.viewMode}
          onViewModeChange={handleViewModeChange}
          displayText={
            calendarState.viewMode === 'agenda'
              ? 'Agenda View'
              : getNavigationDisplayText(calendarState.currentDate, calendarState.viewMode)
          }
          onNavigate={handleNavigate}
          onToday={handleToday}
          onNewAppointment={() => {
            // The day on screen, unless it has already passed.
            const shown = calendarState.currentDate;
            setDefaultStart((shown > new Date() ? shown : new Date()).toISOString());
            setBookingModalOpen(true);
          }}
        />

        {apptStatus === 'error' && (
          <div className="mx-6 mt-3 flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span className="flex-1">
              Couldn&apos;t load appointments. The calendar may be incomplete.
            </span>
            <button
              onClick={() => setReloadKey((k) => k + 1)}
              className="font-medium text-red-700 hover:underline"
            >
              Retry
            </button>
          </div>
        )}
        {apptStatus === 'loading' && (
          <div className="mx-6 mt-3 text-xs text-gray-500">Loading appointments…</div>
        )}

        {nextVisit && (
          <div className="mx-6 my-3 flex items-center gap-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900">
            <span className="flex-1">
              No visits this {calendarState.viewMode}. Next is {nextVisit.patientName} on{' '}
              {format(nextVisit.startTime, "EEEE, MMMM d 'at' h:mm a")}.
            </span>
            <button
              onClick={() => goToDate(nextVisit.startTime)}
              className="font-medium text-sky-700 hover:underline"
            >
              Show it
            </button>
          </div>
        )}

        {/* Calendar Views */}
        <div className="flex-1 relative overflow-hidden">
          <div className="absolute inset-0">
            {calendarState.viewMode === 'month' && (
              <CustomMonthView
                days={monthDays}
                onDayClick={handleDayClick}
                onAppointmentClick={handleAppointmentClick}
                selectedDate={calendarState.selectedDate}
              />
            )}

            {calendarState.viewMode === 'day' && (
              <CustomDayView
                date={calendarState.selectedDate || calendarState.currentDate}
                appointments={appointments}
                onSlotClick={handleSlotClick}
                onAppointmentClick={handleAppointmentClick}
              />
            )}

            {calendarState.viewMode === 'week' && (
              <CustomWeekView
                days={weekDays}
                onDayClick={handleDayClick}
                onSlotClick={handleSlotClick}
                onAppointmentClick={handleAppointmentClick}
              />
            )}

            {calendarState.viewMode === 'agenda' && (
              <div className="p-8 text-center text-gray-500">Agenda view coming soon...</div>
            )}
          </div>
        </div>
      </main>

      {/* Patient Detail Drawer */}
      <PatientDetailDrawer
        isOpen={calendarState.isDrawerOpen}
        onClose={closeDrawer}
        data={drawerData}
        onMove={handleMove}
        onCancel={handleCancel}
      />

      {/* Appointment booking modal */}
      <AppointmentFormModal
        isOpen={bookingModalOpen}
        onClose={closeBooking}
        practiceId={practiceId}
        userId={user?.id ?? ''}
        defaultStart={moving ? undefined : defaultStart}
        moving={moving}
        onSaved={(appt) => {
          // The live update for this change may have arrived first.
          setAppointments((prev) => [
            ...prev.filter((a) => a.id !== appt.id),
            toCalendarAppt(appt),
          ]);
          goToDate(new Date(appt.start));
          closeBooking();
        }}
      />

      {embedded && (
        <Link
          href="/admin/calendar/google"
          className="border-t border-gray-200 bg-white px-6 py-2 text-xs text-gray-500 hover:text-gray-800"
        >
          Open Google Calendar
        </Link>
      )}

      <div className="sr-only">
        Keyboard shortcuts: ← → (navigate), D (day view), W (week view), M (month view), T (today),
        ESC (close)
      </div>
    </div>
  );
}
