import { Pressable, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { CancelBtn, Grab, LayerProvider, SheetTitle } from '@/layer/LayerProvider';
import { useLayer } from '@/layer/LayerContext';

function Opener() {
  const layer = useLayer();
  return (
    <Pressable onPress={() => layer.openSheet(close => (
      <>
        <Grab />
        <SheetTitle>Unknown numbers</SheetTitle>
        <CancelBtn onPress={close} />
      </>
    ))}><Text>open</Text></Pressable>
  );
}

const ui = () => (
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <LayerProvider><Opener /></LayerProvider>
  </SafeAreaProvider>
);

describe('bottom sheet', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('opens, then closes from Cancel after the 260 ms exit', async () => {
    await render(ui());
    await fireEvent.press(screen.getByText('open'));
    expect(screen.getByText('Unknown numbers')).toBeTruthy();
    await fireEvent.press(screen.getByText('Cancel'));
    expect(screen.getByText('Unknown numbers')).toBeTruthy(); // still animating out
    await act(() => { jest.advanceTimersByTime(300); });
    expect(screen.queryByText('Unknown numbers')).toBeNull();
  });

  it('closes when the scrim is tapped', async () => {
    await render(ui());
    await fireEvent.press(screen.getByText('open'));
    await fireEvent.press(screen.getByLabelText('Close', { includeHiddenElements: true }));
    await act(() => { jest.advanceTimersByTime(300); });
    expect(screen.queryByText('Unknown numbers')).toBeNull();
  });
});
