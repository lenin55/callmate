import { SafeAreaProvider } from 'react-native-safe-area-context';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { NameStep } from '@/features/auth/NameScreen';

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

it('name step asks with the assistant name and only continues with a non-empty name', async () => {
  const onSubmit = jest.fn();
  await render(<SafeAreaProvider initialMetrics={metrics}><NameStep assistant="Kavya" onSubmit={onSubmit} /></SafeAreaProvider>);
  expect(screen.getByText('What should Kavya call you?')).toBeTruthy();
  const next = screen.getByTestId('name-next');
  expect(next.props.accessibilityState.disabled).toBe(true);
  await fireEvent.changeText(screen.getByTestId('name-input'), '   ');
  expect(screen.getByTestId('name-next').props.accessibilityState.disabled).toBe(true);
  await fireEvent.changeText(screen.getByTestId('name-input'), '  Anita ');
  expect(screen.getByTestId('name-next').props.accessibilityState.disabled).toBe(false);
  await fireEvent.press(screen.getByTestId('name-next'));
  expect(onSubmit).toHaveBeenCalledWith('Anita');
});
