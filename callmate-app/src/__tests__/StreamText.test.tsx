import { act, render, screen } from '@testing-library/react-native';
import { StreamText, useWordStream } from '@/components/StreamText';

function Player({ text, playing, onDone }: { text: string; playing: boolean; onDone?: () => void }) {
  const s = useWordStream(text, playing, onDone);
  return <StreamText parts={s.parts} typing={s.typing} />;
}

describe('word-by-word transcript streaming', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('reveals words progressively at the prototype pace, then calls onDone', async () => {
    const onDone = jest.fn();
    await render(<Player text="Hi there friend" playing onDone={onDone} />);
    expect(screen.getAllByTestId('stream-word')).toHaveLength(1); // "Hi" appears immediately
    await act(() => { jest.advanceTimersByTime(55 + 2 * 11); });       // after "Hi": 77 ms
    expect(screen.getAllByTestId('stream-word')).toHaveLength(2);
    await act(() => { jest.advanceTimersByTime(55 + 5 * 11); });       // after "there"
    expect(screen.getAllByTestId('stream-word')).toHaveLength(3);
    expect(onDone).not.toHaveBeenCalled();
    await act(() => { jest.advanceTimersByTime(55 + 6 * 11); });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('renders server-streamed parts as they arrive', async () => {
    const { rerender } = await render(<StreamText parts={['Dolo']} typing />);
    expect(screen.getAllByTestId('stream-word')).toHaveLength(1);
    await rerender(<StreamText parts={['Dolo', ' ', '650']} typing />);
    expect(screen.getAllByTestId('stream-word')).toHaveLength(2);
    expect(screen.getByText('Dolo ')).toBeTruthy();
    expect(screen.getByText('650')).toBeTruthy();
  });
});
