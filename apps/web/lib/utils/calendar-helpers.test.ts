import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { CalendarAppointment } from '../types/calendar';
import { nextVisitAfterView } from './calendar-helpers';

const visit = (id: string, start: string, status = 'scheduled') =>
  ({ id, startTime: new Date(`${start}:00`), status }) as CalendarAppointment;

const thursday = new Date('2026-12-24T21:20:00');
const next = (view: 'day' | 'week' | 'month', ...visits: CalendarAppointment[]) =>
  nextVisitAfterView(thursday, view, visits)?.id;

describe('nextVisitAfterView', () => {
  it('finds the first visit after an empty week', () => {
    const later = visit('later', '2026-12-30T09:00');
    assert.equal(next('week', later, visit('first', '2026-12-29T10:00')), 'first');
  });

  it('says nothing when the view already shows a visit, even one earlier in the week', () => {
    const later = visit('later', '2026-12-29T10:00');
    assert.equal(next('week', visit('shown', '2026-12-21T09:00'), later), undefined);
    assert.equal(next('month', later), undefined);
  });

  it('ignores cancelled and past visits', () => {
    const cancelled = visit('cancelled', '2026-12-28T09:00', 'cancelled');
    const later = visit('later', '2026-12-29T10:00');
    assert.equal(next('week', cancelled, later, visit('past', '2026-12-01T09:00')), 'later');
    assert.equal(next('day', cancelled), undefined);
  });
});
