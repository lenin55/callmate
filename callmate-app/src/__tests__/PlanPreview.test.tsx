import { act, render, screen } from '@testing-library/react-native';
import { PlanCard } from '@/features/newcall/PlanCard';
import { usePlanPreview } from '@/features/newcall/usePlanPreview';

jest.mock('@/lib/api/queries', () => ({
  planPreview: jest.fn(async () => ({ plan: ['Dolo 650 in stock?', 'Delivery before 7 PM?', 'Price and payment'] })),
}));
const { planPreview } = jest.requireMock('@/lib/api/queries') as { planPreview: jest.Mock };

function Harness({ goal }: { goal: string }) {
  const { plan, thinking } = usePlanPreview(goal, 'c1');
  return <PlanCard asst="Kavya" plan={plan} thinking={thinking} />;
}

describe('plan preview', () => {
  beforeEach(() => { jest.useFakeTimers(); planPreview.mockClear(); });
  afterEach(() => jest.useRealTimers());

  it('shows the hint for an empty goal', async () => {
    await render(<Harness goal="" />);
    expect(screen.getByText('Describe what you need and Kavya will turn it into questions.')).toBeTruthy();
    expect(planPreview).not.toHaveBeenCalled();
  });

  it('debounces typing, then renders the numbered plan from the API', async () => {
    const { rerender } = await render(<Harness goal="Ask if Dolo" />);
    await rerender(<Harness goal="Ask if Dolo 650 is in stock" />);
    await act(() => { jest.advanceTimersByTime(500); });
    expect(planPreview).not.toHaveBeenCalled();
    await act(async () => { jest.advanceTimersByTime(60); });
    expect(planPreview).toHaveBeenCalledTimes(1);
    expect(planPreview.mock.calls[0][0]).toBe('Ask if Dolo 650 is in stock');
    expect(await screen.findByText('Dolo 650 in stock?')).toBeTruthy();
    expect(screen.getByText('3')).toBeTruthy();
    expect(screen.getByText('Kavya will ask')).toBeTruthy();
  });
});
