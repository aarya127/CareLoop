import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyForwardedClientIp, trustedProxyHops } from './client-ip';
import { patientSessionRateLimitKey, rateLimitKey } from './rate-limit-key';

const request = (headers: Record<string, string>) => ({ ip: '10.0.0.1', headers }) as any;

describe('applyForwardedClientIp', () => {
  afterEach(() => vi.unstubAllEnvs());

  const headers = {
    'x-careloop-client-ip': '203.0.113.7',
    'x-careloop-proxy-secret': 'shared-secret',
  };

  it('uses the visitor address when the web server proves itself', async () => {
    vi.stubEnv('API_PROXY_SECRET', 'shared-secret');
    const req = request(headers);
    await applyForwardedClientIp(req);
    expect(req.ip).toBe('203.0.113.7');
  });

  it.each([
    ['the secret is wrong', 'other-secret', headers],
    ['no secret is configured', '', headers],
    ['no secret is configured or sent', '', { ...headers, 'x-careloop-proxy-secret': '' }],
    ['the address is not an IP', 'shared-secret', { ...headers, 'x-careloop-client-ip': 'x' }],
  ])('ignores the header when %s', async (_name, secret, sent) => {
    vi.stubEnv('API_PROXY_SECRET', secret);
    const req = request(sent);
    await applyForwardedClientIp(req);
    expect(req.ip).toBe('10.0.0.1');
  });
});

describe('trustedProxyHops', () => {
  it('trusts no proxy unless given a whole positive number', () => {
    expect([undefined, '', '0', '-1', 'true', '1.5'].map((v) => trustedProxyHops(v ?? ''))).toEqual(
      Array(6).fill(false),
    );
    expect(trustedProxyHops('2')).toBe(2);
  });
});

describe('rate limit keys', () => {
  it('separates staff who share an address, and falls back to the address', async () => {
    const at = { ip: '10.0.0.1' };
    expect(await rateLimitKey({ ...at, user: { id: 'a' } })).not.toBe(
      await rateLimitKey({ ...at, user: { id: 'b' } }),
    );
    expect(await rateLimitKey(at)).toBe('10.0.0.1');
  });

  it('separates patients without storing their session token', async () => {
    const key = (token: string) =>
      patientSessionRateLimitKey({ ip: '10.0.0.1', headers: { authorization: `Bearer ${token}` } });
    expect(await key('token-a')).not.toBe(await key('token-b'));
    expect(await key('token-a')).not.toContain('token-a');
  });
});
