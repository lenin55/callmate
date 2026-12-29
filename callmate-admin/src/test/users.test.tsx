import { describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AdminUserZ, SettingsZ } from '@callmate/shared';
import { UserDrawer } from '../components/UserDrawer';
import { mockFetch, renderWithProviders, signedIn } from './utils';

const user = AdminUserZ.parse({
  id: 'usr_1', phone: '+919000000421', phoneMasked: '+91 ••••• ••421', email: 'lenin@example.com', authProvider: 'google',
  displayName: 'Lenin', region: 'IN', onboarded: true, suspended: false,
  planId: 'starter', billingCycle: 'monthly', topUpMinutes: 0, planUpdatedAt: '2026-11-01T10:00:00.000Z',
  screeningNumber: null, screeningAgentId: null,
  calls: 12, createdAt: '2026-11-01T10:00:00.000Z', lastActiveAt: '2026-11-24T10:00:00.000Z',
});
const settings = SettingsZ.parse({
  languages: ['ta', 'en'], defaultLanguage: 'ta', voice: 'diya', assistantName: 'Jessi', screeningEnabled: true,
  availabilityMode: 'AVAILABLE', availabilityUntil: null, availabilityNote: null,
  quietHours: { enabled: false, start: '22:00', end: '07:00' }, rules: { unknown: 'answer', contacts: 'ring', spam: 'block' },
  listenLive: true, handover: true, keepAudio: false, retentionDays: 30,
  permissions: { screen: true, contacts: true, mic: true, notif: false },
  disclosureLocked: true, recordingNoticeLocked: true, confirmBeforeCallLocked: true,
});

describe('User drawer', () => {
  it('shows the settings summary with the locked safeguards', async () => {
    mockFetch({ 'GET /admin/v1/users/usr_1': { body: { ...user, settings } } });
    renderWithProviders(<UserDrawer id="usr_1" onClose={vi.fn()} />);
    expect(await screen.findByText('Assistant answers')).toBeInTheDocument();
    expect(screen.getByText('Jessi (custom)')).toBeInTheDocument();
    expect(screen.getAllByText('Always on')).toHaveLength(3);
    expect(screen.getByText('தமிழ்')).toHaveAttribute('lang', 'ta');
  });

  it('suspends only with a reason and sends it to the API', async () => {
    const { calls } = mockFetch({
      ...signedIn(),
      'GET /admin/v1/users/usr_1': { body: { ...user, settings } },
      'POST /admin/v1/users/usr_1/suspend': { body: { ...user, suspended: true } },
    });
    renderWithProviders(<UserDrawer id="usr_1" onClose={vi.fn()} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Suspend user' })).toBeEnabled());
    await userEvent.click(screen.getByRole('button', { name: 'Suspend user' }));
    const confirm = screen.getByRole('button', { name: 'Suspend' });
    expect(confirm).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/Reason/), 'Abuse reports from recipients');
    await userEvent.click(confirm);
    await waitFor(() => expect(calls.some(c => c.method === 'POST')).toBe(true));
    expect(calls.find(c => c.method === 'POST')).toMatchObject({ url: '/admin/v1/users/usr_1/suspend', body: { reason: 'Abuse reports from recipients' } });
    expect(await screen.findByText('User suspended')).toBeInTheDocument();
  });

  it('keeps suspend disabled for the read-only SUPPORT role', async () => {
    mockFetch({ ...signedIn('SUPPORT'), 'GET /admin/v1/users/usr_1': { body: { ...user, settings } } });
    renderWithProviders(<UserDrawer id="usr_1" onClose={vi.fn()} />);
    expect(await screen.findByRole('button', { name: 'Suspend user' })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Simulate spam call/ })).toBeEnabled();
  });

  it('shows the real mobile number and Google email to an admin', async () => {
    mockFetch({ 'GET /admin/v1/users/usr_1': { body: { ...user, settings } } });
    renderWithProviders(<UserDrawer id="usr_1" onClose={vi.fn()} />);
    expect(await screen.findAllByText('+91 90000 00421')).not.toHaveLength(0);
    expect(screen.getByText('lenin@example.com')).toBeInTheDocument();
  });

  it('upgrades the plan manually with an audited reason', async () => {
    const { calls } = mockFetch({
      ...signedIn(),
      'GET /admin/v1/users/usr_1': { body: { ...user, settings } },
      'POST /admin/v1/users/usr_1/plan': { body: { ...user, planId: 'pro' } },
    });
    renderWithProviders(<UserDrawer id="usr_1" onClose={vi.fn()} />);
    const tier = await screen.findByLabelText(/^Tier/);
    await userEvent.selectOptions(tier, 'pro');
    await userEvent.click(screen.getByRole('button', { name: 'Apply plan change' }));
    await userEvent.type(screen.getByLabelText(/Reason/), 'Closed testing of Pro features');
    await userEvent.click(screen.getByRole('button', { name: 'Change plan' }));
    await waitFor(() => expect(calls.some(c => c.method === 'POST')).toBe(true));
    expect(calls.find(c => c.method === 'POST')).toMatchObject({
      url: '/admin/v1/users/usr_1/plan',
      body: { planId: 'pro', billingCycle: 'monthly', topUpMinutes: 0, reason: 'Closed testing of Pro features' },
    });
  });

  it('simulates an incoming spam call for the user', async () => {
    const { calls } = mockFetch({
      'GET /admin/v1/users/usr_1': { body: { ...user, settings } },
      'POST /admin/v1/users/usr_1/simulate-incoming': { body: {
        id: 'scr_1', kind: 'spam', status: 'RINGING', number: '+911404912345', numberDisplay: '+91 140 4912 345', location: 'Hyderabad',
        label: 'Telemarketing', tags: [], intent: null, replies: [], callId: null, startedAt: '2026-11-25T10:00:00.000Z',
      } },
    });
    renderWithProviders(<UserDrawer id="usr_1" onClose={vi.fn()} />);
    await userEvent.click(await screen.findByRole('button', { name: /Simulate spam call/ }));
    expect(await screen.findByText(/Spam call sent/)).toBeInTheDocument();
    expect(calls.find(c => c.method === 'POST')?.body).toEqual({ kind: 'spam' });
  });
});
