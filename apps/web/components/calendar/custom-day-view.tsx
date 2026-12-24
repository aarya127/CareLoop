'use client';

import { format, isSameDay } from 'date-fns';
import type { CalendarAppointment } from '@/lib/types/calendar';
import { TimeGrid } from './time-grid';

interface CustomDayViewProps {
  date: Date;
  appointments: CalendarAppointment[];
  onSlotClick: (time: Date) => void;
  onAppointmentClick: (appointment: CalendarAppointment) => void;
}

export function CustomDayView({
  date,
  appointments,
  onSlotClick,
  onAppointmentClick,
}: CustomDayViewProps) {
  return (
    <TimeGrid
      days={[{ date, appointments: appointments.filter((a) => isSameDay(a.startTime, date)) }]}
      onSlotClick={onSlotClick}
      onAppointmentClick={onAppointmentClick}
      renderDayHeader={() => (
        <p className="px-4 py-2 text-sm font-semibold text-gray-700">
          {format(date, 'EEEE, MMMM d, yyyy')}
        </p>
      )}
    />
  );
}
