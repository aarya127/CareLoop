'use client';
import React, { useCallback, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

// Lazy-load the entire FullCalendar bundle (~300 KB) — only downloaded when the calendar route is visited
const FullCalendar = dynamic(() => import('@fullcalendar/react'), {
  ssr: false,
  loading: () => (
    <div className="flex items-center justify-center h-96 text-gray-400 animate-pulse">
      Loading calendar…
    </div>
  ),
});

// Plugins are tiny re-exports — import them normally so FullCalendar can receive them as props
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import interactionPlugin from '@fullcalendar/interaction';
import listPlugin from '@fullcalendar/list';

/** Google sends a date for all-day events and a dateTime for the rest. */
function toCalendarEvent(evt: any) {
  const start = evt.start?.dateTime ?? evt.start?.date;
  const end = evt.end?.dateTime ?? evt.end?.date;
  const title = evt.summary || '(No Title)';
  const patientId = evt.extendedProperties?.private?.patientId;
  return {
    id: evt.id,
    title,
    start,
    end,
    allDay: !evt.start?.dateTime,
    extendedProps: { title, start, end, status: evt.status, patientId },
  };
}

export default function GoogleCalendarPage() {
  const router = useRouter();
  const [selectedEvent, setSelectedEvent] = useState<any>(null);
  const [isBooking, setIsBooking] = useState(false);
  const [notice, setNotice] = useState('');

  // Stable, because FullCalendar reloads whenever this function changes.
  const fetchEvents = useCallback(
    async (info: any, onLoaded: (events: any[]) => void, onFailed: (err: any) => void) => {
      try {
        const range = new URLSearchParams({
          timeMin: info.start.toISOString(),
          timeMax: info.end.toISOString(),
        });
        const res = await fetch(`/api/calendar/events?${range}`);
        const data = await res.json().catch(() => ({}));
        if (data.error === 'google_not_connected') {
          setNotice('Connect Google Calendar to see your events here.');
          onLoaded([]);
          return;
        }
        if (!res.ok) throw new Error('Failed to fetch events');
        setNotice('');
        onLoaded(data.events.map(toCalendarEvent));
      } catch (err) {
        setNotice('Could not load calendar events. Please try again.');
        onFailed(err);
      }
    },
    [],
  );

  // Helper to fetch a random patient and xray from the vector DB
  async function fetchRandomPatientAndXray() {
    // Query vector search for a random patient
    const patientRes = await fetch('/api/vector/search?q=patient&k=1');
    const patientData = await patientRes.json();
    const patient = patientData?.results?.[0]?.item;
    // Query vector search for a random xray
    const xrayRes = await fetch('/api/vector/search?q=xray&k=1');
    const xrayData = await xrayRes.json();
    const xray = xrayData?.results?.[0]?.item;
    return { patient, xray };
  }

  // Handler for fake booking
  async function handleFakeBooking() {
    setIsBooking(true);
    try {
      const { patient, xray } = await fetchRandomPatientAndXray();
      if (!patient) {
        alert('No demo patient found in vector DB.');
        setIsBooking(false);
        return;
      }
      // Create a new event for the next available slot (now + 1h)
      const now = new Date();
      const start = new Date(now.getTime() + 60 * 60 * 1000);
      const end = new Date(start.getTime() + 30 * 60 * 1000);
      const event = {
        summary: `Exam: ${patient.first_name} ${patient.last_name}`,
        description: xray ? `XRAY: ${xray.text || xray.note || ''}` : '',
        start: start.toISOString(),
        end: end.toISOString(),
        patientId: patient.id,
        xrayId: xray?.id,
      };
      // Call backend to create event
      const res = await fetch('/api/calendar/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(event),
      });
      if (!res.ok) throw new Error('Failed to create event');
      alert('Fake booking created!');
    } catch (err) {
      alert('Error creating fake booking: ' + (err as any).message);
    }
    setIsBooking(false);
  }

  // Handler for event click
  function handleEventClick(clickInfo: any) {
    setSelectedEvent(clickInfo.event.extendedProps);
  }

  // Handler for date selection (create new event)
  function handleDateSelect(selectInfo: any) {
    // Could open a modal for new event creation
    alert(`Create new appointment from ${selectInfo.startStr} to ${selectInfo.endStr}`);
  }

  // Handler for event drop/resize
  async function handleEventChange(changeInfo: any) {
    const event = changeInfo.event;
    const res = await fetch(`/api/calendar/events/${event.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        start: event.start?.toISOString(),
        end: event.end?.toISOString(),
      }),
    }).catch(() => null);
    if (!res?.ok) {
      changeInfo.revert();
      alert('The change was not saved. Only appointments booked in CareLoop can be moved here.');
    }
  }

  // Handler for Google Connect
  async function handleGoogleConnect() {
    const res = await fetch('/api/oauth/google/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    if (!res.ok) {
      alert('Failed to start Google OAuth flow.');
      return;
    }
    const { url } = await res.json();
    window.location.href = url;
  }

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-4">
        <div>
          <Link href="/admin/calendar" className="text-sm text-blue-600 hover:underline">
            ← Back to calendar
          </Link>
          <h1 className="text-3xl font-bold">Google Calendar</h1>
        </div>
        <div className="flex gap-2">
          <button
            className="bg-green-600 text-white px-4 py-2 rounded hover:bg-green-700 disabled:opacity-60"
            onClick={handleFakeBooking}
            disabled={isBooking}
          >
            {isBooking ? 'Booking...' : 'Fake Booking'}
          </button>
          <button
            className="bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700"
            onClick={handleGoogleConnect}
          >
            Connect Google Calendar
          </button>
        </div>
      </div>
      {notice && <p className="mb-4 text-sm text-gray-600">{notice}</p>}
      <div className="bg-white rounded-lg shadow border p-4">
        <FullCalendar
          plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin, listPlugin]}
          initialView="timeGridWeek"
          headerToolbar={{
            left: 'prev,next today',
            center: 'title',
            right: 'dayGridMonth,timeGridWeek,timeGridDay,listWeek',
          }}
          selectable={true}
          editable={true}
          eventResizableFromStart={true}
          selectMirror={true}
          events={fetchEvents}
          select={handleDateSelect}
          eventClick={handleEventClick}
          eventDrop={handleEventChange}
          eventResize={handleEventChange}
          height="auto"
        />
      </div>

      {/* Event Details Modal */}
      {selectedEvent && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg shadow-xl max-w-lg w-full p-6">
            <h2 className="text-xl font-bold mb-4">Appointment Details</h2>
            <div className="mb-2">
              <strong>Title:</strong> {selectedEvent.title}
            </div>
            <div className="mb-2">
              <strong>Start:</strong> {selectedEvent.start}
            </div>
            <div className="mb-2">
              <strong>End:</strong> {selectedEvent.end}
            </div>
            <div className="mb-2">
              <strong>Status:</strong> {selectedEvent.status}
            </div>
            <div className="flex justify-end mt-4">
              <button
                className="px-4 py-2 border rounded mr-2"
                onClick={() => setSelectedEvent(null)}
              >
                Close
              </button>
              <button
                className="px-4 py-2 bg-blue-600 text-white rounded"
                onClick={() =>
                  router.push(`/admin/patient-record?id=${selectedEvent.patientId || ''}`)
                }
              >
                View Patient Record
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
