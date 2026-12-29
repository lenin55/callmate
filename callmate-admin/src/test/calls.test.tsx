import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Calls } from '../pages/Calls';
import { call, transcript } from './fixtures';
import { mockFetch, renderWithProviders } from './utils';

const page = { items: [call, { ...call, id: 'call_2', kind: 'out', hasTranscript: false, feedback: null }], total: 2, nextCursor: null };

describe('Calls overview', () => {
  it('loads metadata only and never requests a transcript on load', async () => {
    const { calls } = mockFetch({
      'GET /admin/v1/calls': { body: page },
      'POST /admin/v1/calls/call_1/transcript-access': { body: transcript },
    });
    renderWithProviders(<Calls />);
    expect(await screen.findAllByText('Lenin')).toHaveLength(2);
    expect(calls.every(c => c.method === 'GET' && c.url.startsWith('/admin/v1/calls'))).toBe(true);
    expect(calls.some(c => c.url.includes('transcript'))).toBe(false);
    expect(screen.queryByText(/SwiftDrop/)).not.toBeInTheDocument();
    // Only calls that hold a transcript offer the action.
    expect(screen.getAllByRole('button', { name: /view transcript/i })).toHaveLength(1);
  });

  it('passes the kind filter to the API', async () => {
    const { calls } = mockFetch({ 'GET /admin/v1/calls': { body: page } });
    renderWithProviders(<Calls />);
    await screen.findAllByText('Lenin');
    await userEvent.click(screen.getByRole('tab', { name: 'Spam' }));
    await screen.findAllByText('Lenin');
    expect(calls.at(-1)?.url).toBe('/admin/v1/calls?kind=spam');
  });
});
