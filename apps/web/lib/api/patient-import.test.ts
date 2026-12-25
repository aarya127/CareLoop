import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { decodeCsv, isTooLarge } from './patient-import';

const bytes = (...values: number[]) => new Uint8Array(values).buffer;

describe('decodeCsv', () => {
  it('reads UTF-8 and the older Windows encoding Excel uses', () => {
    assert.equal(decodeCsv(bytes(0x5a, 0x6f, 0xc3, 0xa9)), 'Zoé');
    assert.equal(decodeCsv(bytes(0x5a, 0x6f, 0xe9)), 'Zoé');
  });
});

describe('isTooLarge', () => {
  it('flags a file the API would refuse', () => {
    assert.equal(isTooLarge('First name,Last name'), false);
    assert.equal(isTooLarge('a'.repeat(1_000_000)), true);
  });
});
