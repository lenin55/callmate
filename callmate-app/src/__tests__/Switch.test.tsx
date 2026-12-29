import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Switch } from '@/components/Switch';

function Harness({ onChange }: { onChange: (v: boolean) => void }) {
  const [v, setV] = useState(false);
  return <Switch label="Quiet hours" value={v} onChange={n => { setV(n); onChange(n); }} />;
}

it('switch toggles and exposes its checked state', async () => {
  const onChange = jest.fn();
  await render(<Harness onChange={onChange} />);
  const sw = screen.getByRole('switch', { name: 'Quiet hours' });
  expect(sw.props.accessibilityState.checked).toBe(false);
  await fireEvent.press(sw);
  expect(onChange).toHaveBeenLastCalledWith(true);
  expect(screen.getByRole('switch', { name: 'Quiet hours' }).props.accessibilityState.checked).toBe(true);
  await fireEvent.press(screen.getByRole('switch', { name: 'Quiet hours' }));
  expect(onChange).toHaveBeenLastCalledWith(false);
});
