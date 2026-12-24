import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { ApiError } from './api-error';
import { apiFetch } from './api-fetch';

const realFetch = globalThis.fetch;
let sent: { url: string; init: RequestInit };

function respondWith(body: string | null, status = 200) {
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    sent = { url, init };
    return new Response(body, { status });
  }) as typeof fetch;
}
const sentHeader = (name: string) => (sent.init.headers as Headers).get(name);

describe('apiFetch', () => {
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  it('sends no content type without a body, so actions like "send invoice" are accepted', async () => {
    respondWith('{"id":"1"}');
    await apiFetch('/billing/invoices/1/send', { method: 'POST' });
    assert.equal(sentHeader('content-type'), null);
    assert.equal(sent.init.credentials, 'include');
  });

  it('keeps the JSON content type when the caller adds its own header', async () => {
    respondWith('{"id":"1"}');
    await apiFetch('/appointments', {
      method: 'POST',
      body: '{}',
      headers: { 'Idempotency-Key': 'key-1' },
    });
    assert.equal(sentHeader('content-type'), 'application/json');
    assert.equal(sentHeader('idempotency-key'), 'key-1');
  });

  it('returns undefined for an empty response', async () => {
    respondWith(null, 204);
    assert.equal(await apiFetch('/allergies/1', { method: 'DELETE' }), undefined);
    respondWith('');
    assert.equal(await apiFetch('/x'), undefined);
  });

  it('throws ApiError with the status and the API message', async () => {
    respondWith('{"message":["start is required","end is required"]}', 400);
    await assert.rejects(apiFetch('/appointments'), (err: unknown) => {
      assert.ok(err instanceof ApiError);
      assert.equal(err.status, 400);
      assert.equal(err.message, 'start is required, end is required');
      return true;
    });
    respondWith('<html>', 502);
    await assert.rejects(apiFetch('/x'), { status: 502, message: 'Request failed: 502' });
  });
});
