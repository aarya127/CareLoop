import { timingSafeEqual } from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';
import { isIP } from 'node:net';

/**
 * How many proxies in front of the API to believe when reading X-Forwarded-For.
 * Set TRUST_PROXY_HOPS to the exact number for the host. Off by default: trusting
 * too many lets a caller invent its own address and dodge rate limits.
 */
export function trustedProxyHops(value = process.env.TRUST_PROXY_HOPS): number | false {
  const hops = Number(value);
  return Number.isInteger(hops) && hops > 0 ? hops : false;
}

function secretMatches(given: unknown, expected: string | undefined): boolean {
  if (typeof given !== 'string' || !expected) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Sign-in and password-reset requests are relayed by the web server, so req.ip would
 * be the web server for everyone. The web server sends the visitor's address with a
 * shared secret (API_PROXY_SECRET); without a match the header is ignored.
 */
export async function applyForwardedClientIp(req: { headers: IncomingHttpHeaders }): Promise<void> {
  const ip = req.headers['x-careloop-client-ip'];
  if (typeof ip !== 'string' || !isIP(ip)) return;
  if (!secretMatches(req.headers['x-careloop-proxy-secret'], process.env.API_PROXY_SECRET)) return;
  Object.defineProperty(req, 'ip', { value: ip, configurable: true });
}
