import { describe, expect, it, vi } from 'vitest';
import { api, ApiError } from '../lib/api';
import { session } from '../lib/session';
import { metrics } from './fixtures';
import { mockFetch } from './utils';

describe('API client', () => {
  it('parses responses with the shared schema', async () => {
    mockFetch({ 'GET /admin/v1/metrics': { body: metrics } });
    await expect(api.metrics()).resolves.toEqual(metrics);
  });

  it('reports contract drift instead of returning bad data', async () => {
    mockFetch({ 'GET /admin/v1/metrics': { body: { users: {} } } });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(api.metrics()).rejects.toMatchObject({ code: 'CONTRACT' });
  });

  it('surfaces API error codes', async () => {
    mockFetch({ 'POST /admin/v1/spam/numbers': { status: 400, body: { error: { code: 'VALIDATION', message: 'number is invalid' } } } });
    const err = await api.createSpamNumber({ number: '+91', category: 'other', label: 'x', status: 'ACTIVE' }).catch(e => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 400, code: 'VALIDATION', message: 'number is invalid' });
  });

  it('clears the session on a 401 for an authenticated request', async () => {
    session.set('tok');
    mockFetch({ 'GET /admin/v1/me': { status: 401, body: { error: { code: 'UNAUTHORIZED', message: 'expired' } } } });
    await expect(api.me()).rejects.toBeInstanceOf(ApiError);
    expect(session.get()).toBeNull();
    expect(sessionStorage.getItem('callmate.admin.token')).toBeNull();
  });

  it('omits empty query params', async () => {
    const { calls } = mockFetch({ 'GET /admin/v1/users': { body: { items: [], total: 0, nextCursor: null } } });
    await api.users({ q: '', cursor: null });
    expect(calls[0].url).toBe('/admin/v1/users');
  });
});
