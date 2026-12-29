import { Platform } from 'react-native';
import type { z } from 'zod';
import { ApiErrorZ } from '@callmate/shared';
import { getToken, setToken } from './session';

/** `EXPO_PUBLIC_API_URL`, else the local dev server. `app.config.js` refuses release builds without the variable. */
function resolveApiUrl(): string {
  if (process.env.EXPO_PUBLIC_API_URL) return process.env.EXPO_PUBLIC_API_URL;
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.hostname) {
    return `${window.location.protocol}//${window.location.hostname}:4000`;
  }
  return Platform.OS === 'android' ? 'http://10.0.2.2:4000' : 'http://localhost:4000';
}

export const API_URL = resolveApiUrl().replace(/\/$/, '');

export const wsUrl = (path: string) => {
  const t = getToken();
  return `${API_URL.replace(/^http/, 'ws')}${path}${t ? `${path.includes('?') ? '&' : '?'}token=${encodeURIComponent(t)}` : ''}`;
};

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

export async function api<S extends z.ZodTypeAny | undefined = undefined>(
  method: Method, path: string, opts: { body?: unknown; schema?: S; signal?: AbortSignal } = {},
): Promise<S extends z.ZodTypeAny ? z.infer<S> : void> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  const t = getToken();
  if (t) headers.Authorization = `Bearer ${t}`;
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method, headers, signal: opts.signal,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'NETWORK', 'Can’t reach Callmate. Check your connection.');
  }
  if (res.status === 401 && t) await setToken(null);
  if (!res.ok) {
    const json = await res.json().catch(() => null);
    const parsed = ApiErrorZ.safeParse(json);
    throw parsed.success
      ? new ApiError(res.status, parsed.data.error.code, parsed.data.error.message)
      : new ApiError(res.status, 'HTTP_' + res.status, res.statusText || 'Request failed');
  }
  if (!opts.schema || res.status === 204) return undefined as never;
  const json = await res.json();
  const out = opts.schema.safeParse(json);
  if (!out.success) {
    // Shape drift between API and contract: surface it in dev, never log the payload (it can hold transcripts).
    if (__DEV__) console.warn(`[api] ${method} ${path} did not match the contract`, out.error.issues.slice(0, 3));
    throw new ApiError(500, 'CONTRACT', 'Unexpected response from Callmate');
  }
  return out.data as never;
}

export const errorText = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong');
