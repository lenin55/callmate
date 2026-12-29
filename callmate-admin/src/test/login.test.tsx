import { describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AppRoutes } from '../App';
import { admin, metrics } from './fixtures';
import { mockFetch, renderWithProviders } from './utils';

describe('Sign-in', () => {
  it('validates fields before calling the API', async () => {
    const { calls } = mockFetch({});
    renderWithProviders(<AppRoutes />, { route: '/login' });
    await userEvent.type(screen.getByLabelText('Password'), 'short');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByText('Enter a username')).toBeInTheDocument();
    expect(screen.getByText('Password must be at least 8 characters')).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it('explains wrong credentials and stores nothing', async () => {
    mockFetch({ 'POST /admin/v1/auth/login': { status: 401, body: { error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' } } } });
    renderWithProviders(<AppRoutes />, { route: '/login' });
    await userEvent.type(screen.getByLabelText('Username'), 'admin');
    await userEvent.type(screen.getByLabelText('Password'), 'wrong-password');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('don’t match an admin account');
    expect(sessionStorage.getItem('callmate.admin.token')).toBeNull();
  });

  it('stores the token in sessionStorage (not localStorage) and opens the dashboard', async () => {
    // Node 25 has its own half-configured localStorage global, so swap in a recording fake.
    const local = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => local.get(k) ?? null, setItem: (k: string, v: string) => local.set(k, v), removeItem: (k: string) => local.delete(k), clear: () => local.clear() });
    const { calls } = mockFetch({
      'POST /admin/v1/auth/login': { body: { token: 'jwt-admin', admin } },
      'GET /admin/v1/metrics': { body: metrics },
    });
    renderWithProviders(<AppRoutes />, { route: '/login' });
    await userEvent.type(screen.getByLabelText('Username'), 'admin');
    await userEvent.type(screen.getByLabelText('Password'), 'callmate-admin-dev');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
    expect(sessionStorage.getItem('callmate.admin.token')).toBe('jwt-admin');
    expect(local.size).toBe(0);
    expect(calls[0].body).toEqual({ email: 'admin', password: 'callmate-admin-dev' });
    await waitFor(() => expect(calls.some(c => c.url === '/admin/v1/metrics' && c.headers.authorization === 'Bearer jwt-admin')).toBe(true));
    expect(screen.getByText('Ops Admin')).toBeInTheDocument();
  });

  it('drops the session and returns to sign-in when the API answers 401', async () => {
    sessionStorage.setItem('callmate.admin.token', 'stale');
    const { session } = await import('../lib/session');
    session.reload();
    mockFetch({
      'GET /admin/v1/me': { status: 401, body: { error: { code: 'UNAUTHORIZED', message: 'Token expired' } } },
      'GET /admin/v1/metrics': { status: 401, body: { error: { code: 'UNAUTHORIZED', message: 'Token expired' } } },
    });
    renderWithProviders(<AppRoutes />, { route: '/' });
    expect(await screen.findByText('Your session ended. Sign in again to continue.')).toBeInTheDocument();
    expect(sessionStorage.getItem('callmate.admin.token')).toBeNull();
  });
});
