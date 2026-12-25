import assert from 'node:assert/strict';
import { it } from 'node:test';
import { minutesToTime, timeToMinutes } from './providers';

it('converts working hours to and from what a time input shows', () => {
  assert.equal(minutesToTime(540), '09:00');
  assert.equal(minutesToTime(1440), '23:59');
  assert.equal(timeToMinutes('17:30'), 1050);
});
