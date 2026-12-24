import { apiFetch } from './http/api-fetch';

type RequestOptions = Omit<RequestInit, 'body' | 'method'>;

const send =
  (method: string) =>
  <T>(path: string, body: unknown, init?: RequestOptions) =>
    apiFetch<T>(path, {
      ...init,
      method,
      body: body === undefined ? undefined : JSON.stringify(body),
    });

export const api = {
  get: <T>(path: string, init?: RequestOptions) => apiFetch<T>(path, { ...init, method: 'GET' }),
  post: send('POST'),
  put: send('PUT'),
  patch: send('PATCH'),
  delete: <T>(path: string, init?: RequestOptions) =>
    apiFetch<T>(path, { ...init, method: 'DELETE' }),
};
