import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { GoogleNotConnectedError } from './api-error';

export function routeError(error: unknown): Response {
  if (error instanceof Response) return error;
  if (error instanceof ZodError) {
    return NextResponse.json({ ok: false, error: 'invalid_request' }, { status: 400 });
  }
  if (error instanceof GoogleNotConnectedError) {
    return NextResponse.json({ ok: false, error: 'google_not_connected' }, { status: 409 });
  }
  console.error('[api-route] request failed', error);
  return NextResponse.json({ ok: false, error: 'internal_error' }, { status: 500 });
}
