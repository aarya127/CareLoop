import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { getServerApiUrl } from '@/lib/config/api-server';

/**
 * Tells the API which visitor a signed-out request came from. Without it every
 * sign-in appears to come from this web server and shares one rate limit. The API
 * trusts the address only alongside API_PROXY_SECRET, so it cannot be faked.
 */
function visitorHeaders(req: NextRequest): Record<string, string> {
  const secret = process.env.API_PROXY_SECRET;
  const ip = req.headers.get('x-real-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0];
  if (!secret || !ip) return {};
  return { 'X-CareLoop-Proxy-Secret': secret, 'X-CareLoop-Client-IP': ip.trim() };
}

async function postToApi(req: NextRequest, path: string): Promise<Response> {
  const body = await req.json();
  return fetch(`${getServerApiUrl()}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...visitorHeaders(req) },
    body: JSON.stringify(body),
  });
}

/**
 * Forwards a request that signs someone in, and passes the API's httpOnly session
 * cookie back to the browser. `principal` is the field naming who signed in.
 */
export async function proxySignIn(
  req: NextRequest,
  path: string,
  principal: 'user' | 'patient',
  fallbackError: string,
): Promise<NextResponse> {
  let res: Response;
  try {
    res = await postToApi(req, path);
  } catch (err) {
    console.error('[auth-proxy] API unreachable:', err);
    return NextResponse.json({ error: 'API unreachable' }, { status: 502 });
  }

  const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok) {
    return NextResponse.json({ error: data?.message ?? fallbackError }, { status: res.status });
  }

  const sessionCookie = res.headers.get('set-cookie');
  if (!data || !sessionCookie) {
    return NextResponse.json({ error: 'Invalid API response' }, { status: 502 });
  }
  const response = NextResponse.json({ [principal]: data[principal] });
  response.headers.append('set-cookie', sessionCookie);
  return response;
}

/** Always answers the same way, so it never reveals whether an account exists. */
export async function proxyForgotPassword(req: NextRequest, path: string): Promise<NextResponse> {
  try {
    const res = await postToApi(req, path);
    // The throttle doesn't depend on whether the account exists, so surfacing it
    // leaks nothing — and swallowing it would tell the user an email is coming
    // when none was sent.
    if (res.status === 429) {
      return NextResponse.json(
        { error: 'Too many requests. Please wait a minute and try again.' },
        { status: 429 },
      );
    }
  } catch (err) {
    // A network error on our side must not become a "no account" signal either.
    console.error('[auth-proxy] forgot-password request failed:', err);
  }
  return NextResponse.json({ ok: true });
}

/** Route handlers for an emailed link: GET previews it, POST uses it and signs in. */
export function tokenLinkRoutes(
  basePath: string,
  principal: 'user' | 'patient',
  fallbackError: string,
) {
  type Context = { params: Promise<{ token: string }> };
  const pathFor = async (ctx: Context) =>
    `${basePath}/${encodeURIComponent((await ctx.params).token)}`;

  return {
    async GET(req: NextRequest, ctx: Context): Promise<NextResponse> {
      const res = await fetch(`${getServerApiUrl()}${await pathFor(ctx)}`, {
        headers: visitorHeaders(req),
        cache: 'no-store',
      });
      return NextResponse.json(await res.json().catch(() => ({})), { status: res.status });
    },
    async POST(req: NextRequest, ctx: Context): Promise<NextResponse> {
      return proxySignIn(req, await pathFor(ctx), principal, fallbackError);
    },
  };
}
