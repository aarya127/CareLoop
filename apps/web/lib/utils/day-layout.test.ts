import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { CalendarAppointment } from '../types/calendar';
import { placeAppointments } from './day-layout';

const at = (id: string, from: string, to: string) =>
  ({
    id,
    startTime: new Date(`2026-12-29T${from}:00`),
    endTime: new Date(`2026-12-29T${to}:00`),
  }) as CalendarAppointment;

const lanes = (...appointments: CalendarAppointment[]) =>
  placeAppointments(appointments).map((p) => `${p.appointment.id} ${p.lane + 1}/${p.lanes}`);

describe('placeAppointments', () => {
  it('gives an appointment on its own the full width, including back-to-back visits', () => {
    assert.deepEqual(lanes(at('b', '09:30', '10:00'), at('a', '09:00', '09:30')), [
      'a 1/1',
      'b 1/1',
    ]);
  });

  it('puts visits at the same time side by side and reuses a lane once it is free', () => {
    assert.deepEqual(
      lanes(
        at('a', '09:00', '10:00'),
        at('b', '09:00', '09:30'),
        at('c', '09:30', '10:00'),
        at('d', '10:00', '10:30'),
      ),
      ['a 1/2', 'b 2/2', 'c 2/2', 'd 1/1'],
    );
  });
});
