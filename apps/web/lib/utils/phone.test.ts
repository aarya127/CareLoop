import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { toE164 } from './phone';

describe('toE164', () => {
  it('reads the ways people type a number', () => {
    for (const typed of ['(416) 555-0142', '416.555.0142', '1 416 555 0142', '+1 416-555-0142']) {
      assert.equal(toE164(typed), '+14165550142');
    }
    assert.equal(toE164('+44 20 7946 0958'), '+442079460958');
  });

  it('refuses what is not a full number', () => {
    for (const typed of ['', '555-0142', '116 555 0142', 'call me', '416-555-0142 ext 5']) {
      assert.equal(toE164(typed), null);
    }
  });
});
