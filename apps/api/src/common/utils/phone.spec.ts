import { describe, expect, it } from 'vitest';
import { toE164 } from './phone';

describe('toE164', () => {
  it.each([
    ['(416) 555-0142', '+14165550142'],
    ['416.555.0142', '+14165550142'],
    ['1 416 555 0142', '+14165550142'],
    ['+1 416-555-0142', '+14165550142'],
    ['+44 20 7946 0958', '+442079460958'],
  ])('reads %s as %s', (typed, expected) => expect(toE164(typed)).toBe(expected));

  it.each(['', '555-0142', '116 555 0142', 'call me', '416-555-0142 ext 5', '+0123456789', null])(
    'refuses %s',
    (typed) => expect(toE164(typed)).toBeNull(),
  );
});
