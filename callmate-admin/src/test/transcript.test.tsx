import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TranscriptAccessModal } from '../components/TranscriptAccessModal';
import { call, transcript } from './fixtures';
import { mockFetch, renderWithProviders } from './utils';

describe('Transcript access', () => {
  it('needs a reason of at least 10 characters before it will ask the API', async () => {
    const { calls } = mockFetch({});
    renderWithProviders(<TranscriptAccessModal call={call} onClose={() => {}} />);
    expect(screen.getByText('Access is logged')).toBeInTheDocument();
    const submit = screen.getByRole('button', { name: /view transcript/i });
    expect(submit).toBeDisabled();
    await userEvent.type(screen.getByRole('textbox'), 'too short');
    expect(submit).toBeDisabled();
    await userEvent.keyboard('{Enter}');
    expect(calls).toHaveLength(0);
  });

  it('posts the reason to transcript-access and renders the lines with translations', async () => {
    const { calls } = mockFetch({ 'POST /admin/v1/calls/call_1/transcript-access': { body: transcript } });
    renderWithProviders(<TranscriptAccessModal call={call} onClose={() => {}} />);
    await userEvent.type(screen.getByRole('textbox'), 'User ticket #4411: wrong summary');
    await userEvent.click(screen.getByRole('button', { name: /view transcript/i }));

    expect(await screen.findByText('வணக்கம், நான் லெனின் அவர்களின் AI உதவியாளர்.')).toBeInTheDocument();
    expect(screen.getByText("I'm calling from SwiftDrop Courier.")).toBeInTheDocument();
    expect(screen.getByText(/recorded in the audit log/)).toBeInTheDocument();
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ method: 'POST', url: '/admin/v1/calls/call_1/transcript-access', body: { reason: 'User ticket #4411: wrong summary' } });
    const items = screen.getAllByRole('listitem');
    expect(items[0]).toHaveClass('cm');
    expect(items[1]).toHaveClass('them');
  });

  it('shows the API error and stays on the form', async () => {
    mockFetch({ 'POST /admin/v1/calls/call_1/transcript-access': { status: 404, body: { error: { code: 'TRANSCRIPT_PURGED', message: 'Transcript was purged by retention' } } } });
    renderWithProviders(<TranscriptAccessModal call={call} onClose={() => {}} />);
    await userEvent.type(screen.getByRole('textbox'), 'Quality review of screening');
    await userEvent.click(screen.getByRole('button', { name: /view transcript/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Transcript was purged by retention');
  });
});
