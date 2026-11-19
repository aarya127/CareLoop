import { NextRequest, NextResponse } from 'next/server';
import { getServerApiUrl } from '@/lib/config/api-server';

export async function POST(request: NextRequest) {
  const body = await request.json();

  try {
    const res = await fetch(`${getServerApiUrl()}/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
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
    console.error('[auth/forgot-password] fetch to API failed:', err);
    // Still return the generic ok response — never let a network error on our
    // side turn into an enumeration signal ("no account" vs "server error").
  }

  return NextResponse.json({ ok: true });
}
