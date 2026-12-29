import { describe, expect, it } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AppRoutes } from '../App';
import { admin, metrics } from './fixtures';
import { mockFetch, renderWithProviders, signedIn } from './utils';

const open = async () => {
  await userEvent.click(await screen.findByRole('button', { name: 'Change password' }));
  return screen.findByRole('dialog', { name: 'Change password' });
};
const fill = async (current: string, next: string, repeat = next) => {
  await userEvent.type(screen.getByLabelText('Current password'), current);
  await userEvent.type(screen.getByLabelText('New password'), next);
  await userEvent.type(screen.getByLabelText('Repeat new password'), repeat);
};
const submit = () => screen.getAllByRole('button', { name: 'Change password' }).find(b => b.getAttribute('type') === 'submit')!;

describe('Change password', () => {
  it('validates before calling the API', async () => {
    const { calls } = mockFetch({ ...signedIn(), 'GET /admin/v1/metrics': { body: metrics } });
    renderWithProviders(<AppRoutes />);
    await open();
    await fill('callmate-admin-dev', 'too-short');
    expect(screen.getByText(/Use at least 12 characters/)).toBeInTheDocument();
    expect(submit()).toBeDisabled();
    await userEvent.clear(screen.getByLabelText('New password'));
    await userEvent.type(screen.getByLabelText('New password'), 'a-much-longer-password');
    expect(screen.getByText('Passwords don’t match')).toBeInTheDocument();
    expect(submit()).toBeDisabled();
    expect(calls.some(c => c.url.includes('/me/password'))).toBe(false);
  });

  it('shows a wrong current password without signing out', async () => {
    mockFetch({
      ...signedIn(), 'GET /admin/v1/metrics': { body: metrics },
      'POST /admin/v1/me/password': { status: 400, body: { error: { code: 'INVALID_PASSWORD', message: 'Your current password is wrong' } } },
    });
    renderWithProviders(<AppRoutes />);
    await open();
    await fill('wrong-password', 'a-brand-new-password');
    await userEvent.click(submit());
    expect(await screen.findByRole('alert')).toHaveTextContent('Your current password is wrong');
    expect(sessionStorage.getItem('callmate.admin.token')).toBe('test-token');
  });

  it('sends both passwords and keeps the session on the fresh token', async () => {
    const { calls } = mockFetch({
      ...signedIn(), 'GET /admin/v1/metrics': { body: metrics },
      'POST /admin/v1/me/password': { body: { token: 'jwt-after-change', admin } },
    });
    renderWithProviders(<AppRoutes />);
    await open();
    await fill('callmate-admin-dev', 'a-brand-new-password');
    await userEvent.click(submit());
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Change password' })).not.toBeInTheDocument());
    expect(calls.find(c => c.url.includes('/me/password'))?.body).toEqual({ currentPassword: 'callmate-admin-dev', newPassword: 'a-brand-new-password' });
    expect(sessionStorage.getItem('callmate.admin.token')).toBe('jwt-after-change');
    expect(await screen.findByText('Password changed. Other sessions are signed out.')).toBeInTheDocument();
  });
});
