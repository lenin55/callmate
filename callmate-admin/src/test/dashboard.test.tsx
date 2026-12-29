import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { StackedBarChart, LanguageBars } from '../components/Charts';
import { MetricTile } from '../components/MetricTile';
import { Dashboard } from '../pages/Dashboard';
import { metrics } from './fixtures';
import { mockFetch, renderWithProviders } from './utils';

describe('Dashboard pieces', () => {
  it('renders a metric tile', () => {
    render(<MetricTile label="Active today" value="318" accent="ai" sub="of 1,240" />);
    expect(screen.getByText('318')).toBeInTheDocument();
    expect(screen.getByText('Active today')).toBeInTheDocument();
    expect(screen.getByText('of 1,240')).toBeInTheDocument();
  });

  it('draws one stacked segment per non-zero kind per day, coloured by kind', () => {
    const { container } = render(<StackedBarChart data={metrics.daily} />);
    const total = metrics.daily.reduce((s, d) => s + d.out + d.in + d.spam, 0);
    expect(screen.getByRole('img')).toHaveAttribute('aria-label', `Calls per day for the last 14 days, ${total.toLocaleString('en-IN')} in total`);
    const segments = metrics.daily.reduce((s, d) => s + [d.out, d.in, d.spam].filter(Boolean).length, 0);
    const rects = container.querySelectorAll('svg rect');
    expect(rects).toHaveLength(segments);
    const fills = new Set([...rects].map(r => r.getAttribute('fill')));
    expect(fills).toEqual(new Set(['var(--ai)', 'var(--brand)', 'var(--danger)']));
  });

  it('labels languages in their own script', () => {
    render(<LanguageBars data={metrics.languages} />);
    expect(screen.getByText('தமிழ்')).toHaveAttribute('lang', 'ta');
  });

  it('shows metrics from the API', async () => {
    mockFetch({ 'GET /admin/v1/metrics': { body: metrics } });
    renderWithProviders(<Dashboard />);
    expect(await screen.findByText('1,240')).toBeInTheDocument();
    expect(screen.getByText('90%')).toBeInTheDocument();
    expect(screen.getByText('Pending reports')).toBeInTheDocument();
  });
});
