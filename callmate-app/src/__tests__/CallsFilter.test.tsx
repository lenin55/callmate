import { fireEvent, render, screen } from '@testing-library/react-native';
import type { CallSummary } from '@callmate/shared';
import { FilterBar, groupCalls } from '@/features/calls/CallsScreen';

const call = (id: string, kind: CallSummary['kind'], startedAt: string): CallSummary => ({
  id, kind, name: id, number: '+919840011223', numberDisplay: '+91 98400 11223', contactId: null, hue: 200, initials: 'X',
  startedAt, durationSec: 30, language: 'en', summary: '', points: [],
});

describe('Calls filters', () => {
  it('shows the count for each filter and reports the selection', async () => {
    const onChange = jest.fn();
    await render(
      <FilterBar value="all" onChange={onChange} counts={{ all: 7, in: 2, out: 2, spam: 3 }}
        options={[['all', 'All'], ['in', 'Screened'], ['out', 'By Arjun'], ['spam', 'Blocked']]} />,
    );
    expect(screen.getByTestId('count-all')).toHaveTextContent('7');
    expect(screen.getByTestId('count-in')).toHaveTextContent('2');
    expect(screen.getByTestId('count-spam')).toHaveTextContent('3');
    expect(screen.getByTestId('filter-all').props.accessibilityState.selected).toBe(true);
    await fireEvent.press(screen.getByText('Blocked'));
    expect(onChange).toHaveBeenCalledWith('spam');
  });

  it('groups calls by India-time day, newest first', () => {
    const now = new Date('2026-11-25T12:00:00+05:30');
    const groups = groupCalls([
      call('a', 'spam', '2026-11-25T15:05:00+05:30'),
      call('b', 'in', '2026-11-25T06:52:00+05:30'),
      call('c', 'out', '2026-11-24T16:30:00+05:30'),
    ], now);
    expect(groups.map(g => [g.group, g.calls.map(c => c.id)])).toEqual([['Today', ['a', 'b']], ['Yesterday', ['c']]]);
  });
});
