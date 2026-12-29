import type { ReactElement } from 'react';
import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { ToastProvider } from '../components/Toast';
import { AuthProvider } from '../lib/auth';
import { session } from '../lib/session';
import { admin } from './fixtures';

export interface Call { method: string; url: string; body: unknown; headers: Record<string, string> }
type Handler = (call: Call) => { status?: number; body?: unknown } | undefined;

/** Stubs global fetch with `METHOD /path` handlers and records every request. Unmatched requests fail loudly. */
export function mockFetch(routes: Record<string, Handler | { status?: number; body?: unknown }>) {
  const calls: Call[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    const call: Call = { method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined, headers: (init?.headers ?? {}) as Record<string, string> };
    calls.push(call);
    const path = url.split('?')[0];
    const route = routes[`${method} ${path}`];
    const res = typeof route === 'function' ? route(call) : route;
    if (!res) return new Response(JSON.stringify({ error: { code: 'NOT_MOCKED', message: `${method} ${url} not mocked` } }), { status: 404 });
    return new Response(res.body === undefined ? null : JSON.stringify(res.body), { status: res.status ?? 200, headers: { 'content-type': 'application/json' } });
  });
  vi.stubGlobal('fetch', fn);
  return { calls, fn };
}

/** Signs in as the fixture admin: sets a token and returns the `GET /me` route to add to `mockFetch`. */
export function signedIn(role: 'ADMIN' | 'SUPPORT' = 'ADMIN') {
  session.set('test-token');
  return { 'GET /admin/v1/me': { body: { ...admin, role } } };
}

export function renderWithProviders(ui: ReactElement, { route = '/' }: { route?: string } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <AuthProvider>
          <MemoryRouter initialEntries={[route]}>{ui}</MemoryRouter>
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>,
  );
}
