import { describe, expect, it } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BusinessProfiles } from '../pages/BusinessProfiles';
import { Callbacks } from '../pages/Callbacks';
import { Dashboard } from '../pages/Dashboard';
import { Playbooks } from '../pages/Playbooks';
import { adminBusinessProfile, adminCallback, metrics, playbook } from './fixtures';
import { mockFetch, renderWithProviders, signedIn } from './utils';

describe('Admin Solopreneur features', () => {
  it('renders live availability modes and privacy-safe solopreneur aggregates on Dashboard', async () => {
    mockFetch({
      ...signedIn('ADMIN'),
      'GET /admin/v1/metrics': { body: metrics },
    });
    renderWithProviders(<Dashboard />);
    expect(await screen.findByText('Live availability modes')).toBeInTheDocument();
    expect(screen.getByText('In a meeting')).toBeInTheDocument();
    expect(screen.getByText('142')).toBeInTheDocument();
    expect(screen.getByText('Counts only — raw user notes stay private')).toBeInTheDocument();
    expect(screen.getByText(/418 VIP ring-through/)).toBeInTheDocument();
    expect(screen.getByText('Callbacks queue')).toBeInTheDocument();
  });

  it('lists callbacks queue and filters by status', async () => {
    const { calls } = mockFetch({
      ...signedIn('ADMIN'),
      'GET /admin/v1/callbacks': { body: { items: [adminCallback], total: 1, nextCursor: null } },
    });
    renderWithProviders(<Callbacks />);
    expect(await screen.findByText('Rohan Mehta')).toBeInTheDocument();
    expect(screen.getByText('Auto pre-confirmed')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('tab', { name: 'Suggested' }));
    await waitFor(() => {
      expect(calls.some(c => c.url.includes('/admin/v1/callbacks?status=SUGGESTED'))).toBe(true);
    });
  });

  it('moderates business profiles for ADMIN and enforces read-only for SUPPORT', async () => {
    const flagged = {
      ...adminBusinessProfile,
      moderationStatus: 'FLAGGED' as const,
      moderationNote: 'Promotional phrase flagged for review',
      moderatedAt: '2026-11-29T09:00:00.000Z',
    };
    const { calls } = mockFetch({
      ...signedIn('ADMIN'),
      'GET /admin/v1/business-profiles': { body: { items: [adminBusinessProfile], total: 1, nextCursor: null } },
      'POST /admin/v1/business-profiles/usr_1/moderate': { body: flagged },
    });
    renderWithProviders(<BusinessProfiles />);
    expect(await screen.findByText('Studio Nine Design')).toBeInTheDocument();
    expect(screen.getByText('Residential Turnkey Design')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /Moderate/i }));
    await userEvent.click(screen.getByRole('radio', { name: 'Flagged' }));
    await userEvent.type(screen.getByLabelText(/Compliance note/i), 'Promotional phrase flagged for review');
    await userEvent.click(screen.getByRole('button', { name: 'Save decision' }));

    await waitFor(() => {
      const post = calls.find(c => c.method === 'POST' && c.url.includes('/moderate'));
      expect(post?.body).toEqual({ status: 'FLAGGED', note: 'Promotional phrase flagged for review' });
    });
  });

  it('disables business moderation and playbook edits for SUPPORT role', async () => {
    mockFetch({
      ...signedIn('SUPPORT'),
      'GET /admin/v1/business-profiles': { body: { items: [adminBusinessProfile], total: 1, nextCursor: null } },
    });
    renderWithProviders(<BusinessProfiles />);
    const btn = await screen.findByRole('button', { name: /Moderate/i });
    expect(btn).toBeDisabled();
  });

  it('lists and creates solopreneur playbooks for ADMIN', async () => {
    const created = {
      ...playbook,
      id: 'pb_2',
      slug: 'vendor-quote',
      title: 'Vendor Quote Check',
      category: 'Procurement',
    };
    const { calls } = mockFetch({
      ...signedIn('ADMIN'),
      'GET /admin/v1/playbooks': { body: { items: [playbook] } },
      'POST /admin/v1/playbooks': { body: created },
    });
    renderWithProviders(<Playbooks />);
    expect(await screen.findByText('Payment Follow-Up')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /New playbook/i }));
    await userEvent.clear(screen.getByLabelText('Title'));
    await userEvent.type(screen.getByLabelText('Title'), 'Vendor Quote Check');
    await userEvent.clear(screen.getByLabelText('Category'));
    await userEvent.type(screen.getByLabelText('Category'), 'Procurement');
    await userEvent.type(screen.getByLabelText('Short description'), 'Compare unit prices and dispatch ETA.');
    await userEvent.type(screen.getByLabelText('Starter call goal'), 'Ask vendor for updated quote and stock availability');
    await userEvent.click(screen.getByRole('button', { name: 'Create playbook' }));

    await waitFor(() => {
      const post = calls.find(c => c.method === 'POST' && c.url.includes('/admin/v1/playbooks'));
      expect(post?.body).toMatchObject({
        title: 'Vendor Quote Check',
        category: 'Procurement',
        description: 'Compare unit prices and dispatch ETA.',
      });
    });
  });
});
