import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { LayerProvider } from '@/layer/LayerProvider';
import { NavContext } from '@/nav/NavContext';
import { recentlyCalled, typedNumber } from '@/features/newcall/WhoPicker';
import { NewCallScreen } from '@/features/newcall/NewCallScreen';
import { PermissionsScreen } from '@/features/onboarding/PermissionsScreen';
import { setDraft } from '@/features/onboarding/draft';
import { ContactsSheet } from '@/features/you/YouScreen';
import { clearDeviceContactsCache, matchDeviceContacts } from '@/lib/useDeviceContacts';

const SAVED = { id: 'saved-1', name: 'Saved Sam', phone: '+919800000001', phoneDisplay: '+91 98000 00001', language: 'ta', hue: 10, initials: 'SS', tag: null, category: 'PERSONAL', vipBypass: false };
const mockCreateContact = jest.fn(async (b: { name: string; phone: string }) => ({ ...SAVED, ...b, id: 'new-1' }));
const mockCreateTask = jest.fn(async (_b: unknown) => { throw new Error('stop here'); });
let mockCalls: unknown[] = [];
const mockImportContacts = jest.fn();
const mockHasPermission = jest.fn();
const mockRead = jest.fn();

jest.mock('@/lib/api/queries', () => ({
  ...jest.requireActual('@/lib/api/queries'),
  useMe: () => ({ data: undefined }),
  useContacts: (q: string) => ({ data: { items: !q || 'saved sam'.includes(q.toLowerCase()) ? [SAVED] : [] } }),
  useCalls: () => ({ data: { items: mockCalls } }),
  createContact: (b: never) => mockCreateContact(b),
  createTask: (b: unknown) => mockCreateTask(b),
  importContacts: (b: unknown) => mockImportContacts(b),
  planPreview: async () => ({ plan: ['Ask the price'] }),
}));
jest.mock('@/lib/deviceContacts', () => ({
  hasDeviceContactsPermission: () => mockHasPermission(),
  readDeviceContacts: () => mockRead(),
}));

const safeMetrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
function wrap(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const nav = { current: { key: 'k1', id: 'newcall' as const, params: {} }, size: { width: 390, height: 844 }, go: jest.fn(), back: jest.fn() };
  return (
    <SafeAreaProvider initialMetrics={safeMetrics}>
      <QueryClientProvider client={qc}>
        <NavContext.Provider value={nav}><LayerProvider>{ui}</LayerProvider></NavContext.Provider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
const PHONE = [
  { name: 'Amma', phone: '+919840011223' },
  { name: 'Ravi Kumar', phone: '+919811122233' },
  { name: 'Sam on phone', phone: SAVED.phone },
];
const dial = () => render(wrap(<NewCallScreen params={{ goal: 'Ask the price' }} />));

beforeEach(() => {
  jest.clearAllMocks();
  clearDeviceContactsCache();
  mockCalls = [];
  mockHasPermission.mockResolvedValue(true);
  mockRead.mockResolvedValue({ ok: true, contacts: PHONE });
});

describe('Phone contacts while dialing', () => {
  it('lists them without asking again, leaves out saved people, and searches by name or number', async () => {
    await dial();
    expect(await screen.findByText('Ravi Kumar')).toBeTruthy();
    expect(screen.getByText('Amma')).toBeTruthy();
    expect(screen.queryByText('Sam on phone')).toBeNull();

    await fireEvent.changeText(screen.getByTestId('contact-search'), 'ravi');
    expect(screen.getByText('Ravi Kumar')).toBeTruthy();
    expect(screen.queryByText('Amma')).toBeNull();
    expect(screen.queryByText('No match')).toBeNull();
    await fireEvent.changeText(screen.getByTestId('contact-search'), '098400 11223');
    expect(screen.getByText('Amma')).toBeTruthy();
  });

  it('saves only the person being called, once, and only on review', async () => {
    await dial();
    await fireEvent.press(await screen.findByTestId('pick-device-+919840011223'));
    expect(screen.getByText(/From this phone/)).toBeTruthy();
    expect(mockCreateContact).not.toHaveBeenCalled();

    await act(async () => { await new Promise(r => setTimeout(r, 700)); });
    await fireEvent.press(screen.getByTestId('review'));
    await waitFor(() => expect(mockCreateTask).toHaveBeenCalledWith(expect.objectContaining({ contactId: 'new-1' })));
    await act(async () => { await new Promise(r => setTimeout(r, 700)); });
    await fireEvent.press(screen.getByTestId('review'));
    await waitFor(() => expect(mockCreateTask).toHaveBeenCalledTimes(2));
    expect(mockCreateContact).toHaveBeenCalledTimes(1);
    expect(mockCreateContact).toHaveBeenCalledWith({ name: 'Amma', phone: '+919840011223', category: 'PERSONAL' });
    expect(mockImportContacts).not.toHaveBeenCalled();
  });

  it('asks for access only when the user taps, then lists', async () => {
    mockHasPermission.mockResolvedValue(false);
    await dial();
    expect(mockRead).not.toHaveBeenCalled();
    await fireEvent.press(await screen.findByTestId('show-device-contacts'));
    expect(await screen.findByText('Amma')).toBeTruthy();
  });

  it('keeps a long address book to a short list that fills as it is scrolled', async () => {
    mockRead.mockResolvedValue({ ok: true, contacts: Array.from({ length: 50 }, (_, i) => ({ name: `P${String(i).padStart(2, '0')}`, phone: `+9198111${String(i).padStart(5, '0')}` })) });
    await dial();
    expect(await screen.findByText('P00')).toBeTruthy();
    expect(screen.queryByText('P49')).toBeNull();
    const list = screen.getByTestId('contact-list');
    expect(list.props.style.maxHeight).toBeLessThan(300);
    await fireEvent.scroll(list, { nativeEvent: { contentOffset: { x: 0, y: 1500 }, layoutMeasurement: { width: 350, height: 261 }, contentSize: { width: 350, height: 1740 } } });
    expect(screen.getByText('P49')).toBeTruthy();
  });

  it('puts people called lately in front, each once, and nobody who only rang in', async () => {
    const call = (contactId: string | null, startedAt: string, kind = 'out') => ({ kind, contactId, startedAt }) as never;
    const other = { ...SAVED, id: 'saved-2', name: 'Other' } as never;
    expect(recentlyCalled([call('saved-1', '2026-12-01'), call('saved-2', '2026-12-03'), call('saved-1', '2026-12-02'), call(null, '2026-12-04')], [SAVED as never, other]).map(ct => ct.id)).toEqual(['saved-2', 'saved-1']);
    expect(recentlyCalled([call('saved-1', '2026-12-01', 'in')], [SAVED as never])).toEqual([]);
    mockCalls = [call('saved-1', '2026-12-01')];
    await dial();
    await fireEvent.press(await screen.findByTestId('recent-saved-1'));
    expect(screen.getByText('Change')).toBeTruthy();
  });

  it('calls a number that is in no contact list', async () => {
    expect(typedNumber('98765 43210')).toBe('+919876543210');
    expect(typedNumber('+1 415 555 0100')).toBe('+14155550100');
    for (const no of ['98765', '112', 'shop 9876543210', '']) expect(typedNumber(no)).toBeNull();
    await dial();
    await screen.findByText('Amma');
    await fireEvent.changeText(screen.getByTestId('contact-search'), '98400 11223');
    expect(screen.queryByTestId('pick-number')).toBeNull();
    await fireEvent.changeText(screen.getByTestId('contact-search'), '98765 43210');
    expect(screen.queryByText('No match')).toBeNull();
    await fireEvent.press(screen.getByTestId('pick-number'));
    expect(screen.getByText('Number you typed')).toBeTruthy();
    expect(mockCreateContact).not.toHaveBeenCalled();
    await act(async () => { await new Promise(r => setTimeout(r, 700)); });
    await fireEvent.press(screen.getByTestId('review'));
    await waitFor(() => expect(mockCreateContact).toHaveBeenCalledWith({ name: '+91 98765 43210', phone: '+919876543210', category: 'PERSONAL' }));
  });

  it('matches numbers typed the local way, but not stray digits in a name search', () => {
    expect(matchDeviceContacts(PHONE, '044', new Set())).toEqual([]);
    expect(matchDeviceContacts(PHONE, '+91 98111', new Set()).map(c => c.name)).toEqual(['Ravi Kumar']);
    expect(matchDeviceContacts(PHONE, 'shop 9', new Set())).toEqual([]);
  });
});

describe('Contacts elsewhere', () => {
  it('onboarding asks for access and uploads nothing', async () => {
    setDraft(d => ({ permissions: { ...d.permissions, contacts: false } }));
    await render(wrap(<PermissionsScreen />));
    await fireEvent.press(screen.getByTestId('perm-contacts'));
    await waitFor(() => expect(mockRead).toHaveBeenCalledTimes(1));
    expect(mockImportContacts).not.toHaveBeenCalled();
    expect(mockCreateContact).not.toHaveBeenCalled();
  });
  it('says what went wrong when reading fails', async () => {
    mockRead.mockResolvedValue({ ok: false, reason: 'failed', detail: 'cursor was null' });
    await render(wrap(<ContactsSheet contacts={[]} onSelect={jest.fn()} onCreated={jest.fn()} onChanged={jest.fn()} close={jest.fn()} />));
    await fireEvent.press(screen.getByTestId('import-device-contacts-btn'));
    expect(await screen.findByText(/cursor was null/)).toBeTruthy();
  });
});
