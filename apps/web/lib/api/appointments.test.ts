import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { bookableSlots } from './appointments';

const slot = (time: string, available = true) => ({
  start: `2026-03-02T${time}:00.000Z`,
  end: `2026-03-02T${time}:30.000Z`,
  available,
});

describe('bookableSlots', () => {
  const slots = [slot('14:00'), slot('14:30'), slot('15:00', false), slot('15:30')];
  const starts = (now: string) =>
    bookableSlots(slots, new Date(now).getTime()).map((s) => s.start.slice(11, 16));

  it('hides times that have started and times that are taken', () => {
    assert.deepEqual(starts('2026-03-02T14:10:00Z'), ['14:30', '15:30']);
    assert.deepEqual(starts('2026-03-02T14:30:00Z'), ['15:30']);
  });

  it('keeps every free time on a later day and none on an earlier one', () => {
    assert.deepEqual(starts('2026-03-01T23:00:00Z'), ['14:00', '14:30', '15:30']);
    assert.deepEqual(starts('2026-03-03T00:00:00Z'), []);
  });
});
