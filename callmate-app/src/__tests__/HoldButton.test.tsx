import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { HoldButton } from '@/features/newcall/HoldButton';

const grant = () => fireEvent(screen.getByTestId('hold'), 'responderGrant', { nativeEvent: {} });
const release = () => fireEvent(screen.getByTestId('hold'), 'responderRelease', { nativeEvent: {} });

describe('HoldButton (hold to confirm)', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('fires only after the full 1.1 s hold and reports how long it was held', async () => {
    const onConfirm = jest.fn();
    await render(<HoldButton label="Hold to call Ganesh" onConfirm={onConfirm} />);
    await grant();
    expect(screen.getByText('Keep holding…')).toBeTruthy();
    await act(() => { jest.advanceTimersByTime(1099); });
    expect(onConfirm).not.toHaveBeenCalled();
    await act(() => { jest.advanceTimersByTime(1); });
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm.mock.calls[0][0]).toBeGreaterThanOrEqual(1100);
    expect(screen.getByText('Calling…')).toBeTruthy();
    await release();
    await act(() => { jest.advanceTimersByTime(2000); });
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('nudges and does not fire when released early', async () => {
    const onConfirm = jest.fn();
    await render(<HoldButton label="Hold to call Ganesh" onConfirm={onConfirm} />);
    expect(screen.getByText('Press and hold for a second')).toBeTruthy();
    await grant();
    await act(() => { jest.advanceTimersByTime(600); });
    await release();
    expect(screen.getByText('Hold a little longer to place the call')).toBeTruthy();
    await act(() => { jest.advanceTimersByTime(3000); });
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
