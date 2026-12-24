import type { CalendarAppointment } from '../types/calendar';

export interface PlacedAppointment {
  appointment: CalendarAppointment;
  /** Which side-by-side lane it sits in, and how many lanes that group needs. */
  lane: number;
  lanes: number;
}

/** Puts appointments that overlap in time side by side, so none hides another. */
export function placeAppointments(appointments: CalendarAppointment[]): PlacedAppointment[] {
  const sorted = [...appointments].sort(
    (a, b) => a.startTime.getTime() - b.startTime.getTime() || a.id.localeCompare(b.id),
  );
  const placed: PlacedAppointment[] = [];
  let group: PlacedAppointment[] = [];
  let laneEnds: number[] = [];

  const closeGroup = () => {
    for (const item of group) item.lanes = laneEnds.length;
    group = [];
    laneEnds = [];
  };

  for (const appointment of sorted) {
    const start = appointment.startTime.getTime();
    if (laneEnds.every((end) => end <= start)) closeGroup();
    const free = laneEnds.findIndex((end) => end <= start);
    const lane = free === -1 ? laneEnds.length : free;
    laneEnds[lane] = appointment.endTime.getTime();
    const item = { appointment, lane, lanes: 1 };
    group.push(item);
    placed.push(item);
  }
  closeGroup();
  return placed;
}
