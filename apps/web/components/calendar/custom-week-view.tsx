'use client';

import { cn } from '@/lib/utils';
import type { WeekViewDay, CalendarAppointment } from '@/lib/types/calendar';
import { TimeGrid } from './time-grid';

interface CustomWeekViewProps {
  days: WeekViewDay[];
  onDayClick: (date: Date) => void;
  onSlotClick: (time: Date) => void;
  onAppointmentClick: (appointment: CalendarAppointment) => void;
}

export function CustomWeekView({
  days,
  onDayClick,
  onSlotClick,
  onAppointmentClick,
}: CustomWeekViewProps) {
  return (
    <TimeGrid
      days={days}
      onSlotClick={onSlotClick}
      onAppointmentClick={onAppointmentClick}
      renderDayHeader={({ date }) => {
        const day = days.find((d) => d.date === date)!;
        const count = day.appointments.filter((a) => a.status !== 'cancelled').length;
        return (
          <button
            type="button"
            onClick={() => onDayClick(date)}
            className="w-full px-1 py-2 text-center hover:bg-sky-50"
          >
            <span className="block text-xs font-medium text-gray-600">{day.dayName}</span>
            <span
              className={cn(
                'mx-auto my-1 flex h-8 w-8 items-center justify-center rounded-full font-bold',
                day.isToday ? 'bg-sky-600 text-white' : 'text-gray-900',
              )}
            >
              {day.dayNumber}
            </span>
            <span className="block text-xs text-gray-500">
              {count} {count === 1 ? 'visit' : 'visits'}
            </span>
          </button>
        );
      }}
    />
  );
}
