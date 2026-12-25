'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { addHours, format, isToday, startOfDay } from 'date-fns';
import { cn } from '@/lib/utils';
import type { CalendarAppointment } from '@/lib/types/calendar';
import { getBookingSourceColor } from '@/lib/utils/calendar-helpers';
import { placeAppointments } from '@/lib/utils/day-layout';

/** Lines, appointments and the "now" marker are all placed with this one scale. */
const HOUR_HEIGHT = 72;
const FIRST_HOUR = 6;
const LAST_HOUR = 20;
const OPENING_SCROLL_HOUR = 8;

const hourOfDay = (date: Date) => date.getHours() + date.getMinutes() / 60;

export interface TimeGridDay {
  date: Date;
  appointments: CalendarAppointment[];
}

/** Hour-by-hour grid for one or more days. Clicking an empty hour starts a booking there. */
export function TimeGrid({
  days,
  renderDayHeader,
  onSlotClick,
  onAppointmentClick,
}: {
  days: TimeGridDay[];
  renderDayHeader: (day: TimeGridDay) => ReactNode;
  onSlotClick: (time: Date) => void;
  onAppointmentClick: (appointment: CalendarAppointment) => void;
}) {
  // Widen the day if something is booked outside the usual hours.
  const booked = days.flatMap((day) => day.appointments);
  const firstHour = Math.min(FIRST_HOUR, ...booked.map((a) => a.startTime.getHours()));
  const lastHour = Math.max(LAST_HOUR, ...booked.map((a) => a.startTime.getHours()));
  const hours = Array.from({ length: lastHour - firstHour + 1 }, (_, i) => firstHour + i);
  const columns = { gridTemplateColumns: `4rem repeat(${days.length}, minmax(0, 1fr))` };

  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scroller.current?.scrollTo({ top: (OPENING_SCROLL_HOUR - FIRST_HOUR) * HOUR_HEIGHT });
  }, []);

  const now = new Date();

  return (
    <div ref={scroller} className="h-full overflow-y-auto bg-white">
      <div className="sticky top-0 z-20 grid border-b border-gray-200 bg-white" style={columns}>
        <div />
        {days.map((day) => (
          <div key={day.date.toISOString()} className="border-l border-gray-200">
            {renderDayHeader(day)}
          </div>
        ))}
      </div>

      <div className="grid" style={columns}>
        <div>
          {hours.map((hour) => (
            <div
              key={hour}
              className="pr-2 pt-1 text-right text-xs text-gray-500"
              style={{ height: HOUR_HEIGHT }}
            >
              {format(addHours(startOfDay(now), hour), 'h a')}
            </div>
          ))}
        </div>

        {days.map((day) => (
          <div
            key={day.date.toISOString()}
            className={cn('relative border-l border-gray-200', isToday(day.date) && 'bg-sky-50/60')}
          >
            {hours.map((hour) => {
              const time = new Date(day.date);
              time.setHours(hour, 0, 0, 0);
              return (
                <button
                  key={hour}
                  type="button"
                  aria-label={`Book ${format(time, 'EEEE, MMMM d')} at ${format(time, 'h a')}`}
                  onClick={() => onSlotClick(time)}
                  className="block w-full border-b border-gray-100 hover:bg-sky-100/50"
                  style={{ height: HOUR_HEIGHT }}
                />
              );
            })}

            {placeAppointments(day.appointments).map(({ appointment, lane, lanes }) => (
              <AppointmentCard
                key={appointment.id}
                appointment={appointment}
                onClick={() => onAppointmentClick(appointment)}
                style={{
                  top: (hourOfDay(appointment.startTime) - firstHour) * HOUR_HEIGHT,
                  height: Math.max((appointment.duration / 60) * HOUR_HEIGHT - 2, 18),
                  left: `calc(${(lane / lanes) * 100}% + 2px)`,
                  width: `calc(${100 / lanes}% - 4px)`,
                }}
              />
            ))}

            {isToday(day.date) && hourOfDay(now) >= firstHour && hourOfDay(now) <= lastHour + 1 && (
              <div
                className="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-red-500"
                style={{ top: (hourOfDay(now) - firstHour) * HOUR_HEIGHT }}
              />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function AppointmentCard({
  appointment,
  onClick,
  style,
}: {
  appointment: CalendarAppointment;
  onClick: () => void;
  style: React.CSSProperties;
}) {
  const cancelled = appointment.status === 'cancelled';
  const time = format(appointment.startTime, 'h:mm a');
  return (
    <button
      type="button"
      onClick={onClick}
      title={`${time} – ${format(appointment.endTime, 'h:mm a')} · ${[appointment.patientName, appointment.doctorName].filter(Boolean).join(' · ')}`}
      className={cn(
        'absolute overflow-hidden rounded-md border border-gray-200 bg-white px-1.5 text-left text-xs leading-4 shadow-sm hover:z-10 hover:shadow-md',
        cancelled && 'opacity-60',
      )}
      style={{
        ...style,
        borderLeft: `3px solid ${getBookingSourceColor(appointment.source)}`,
      }}
    >
      <span
        className={cn('block truncate font-semibold text-gray-900', cancelled && 'line-through')}
      >
        {appointment.patientName}
      </span>
      <span className="block truncate text-gray-600">
        {[time, ...(cancelled ? ['Cancelled'] : [appointment.doctorName, appointment.procedure])]
          .filter(Boolean)
          .join(' · ')}
      </span>
    </button>
  );
}
