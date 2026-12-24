import { PUBLIC_API_URL } from '../config/api-client';
import { ApiError } from './api-error';

/** Reads the API's error message; validation errors arrive as a list. */
async function errorMessage(res: Response): Promise<string> {
  const body = (await res.json().catch(() => null)) as { message?: string | string[] } | null;
  const message = Array.isArray(body?.message) ? body.message.join(', ') : body?.message;
  return message || res.statusText || `Request failed: ${res.status}`;
}

/**
 * The one way browser code calls the API: sends the session cookie, throws
 * ApiError on failure, and returns undefined for an empty response.
 *
 * The JSON content type is sent only with a body. The API rejects it on an empty
 * request, and on a GET it costs an extra CORS preflight.
 */
export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body != null && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${PUBLIC_API_URL}${path}`, { ...init, headers, credentials: 'include' });
  if (!res.ok) throw new ApiError(await errorMessage(res), res.status);

  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}
