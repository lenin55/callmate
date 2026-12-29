import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { LayerProvider } from '@/layer/LayerProvider';
import { NavContext } from '@/nav/NavContext';
import { ContactsSheet } from '@/features/you/YouScreen';

const mockImportContacts = jest.fn(async () => ({ imported: 2, removedDemo: 0, items: [] }));
const mockReadDeviceContacts = jest.fn();

jest.mock('@/lib/api/queries', () => {
  const actual = jest.requireActual('@/lib/api/queries');
  return { ...actual, importContacts: (...a: unknown[]) => mockImportContacts(...(a as [])) };
});
jest.mock('@/lib/deviceContacts', () => ({
  readDeviceContacts: () => mockReadDeviceContacts(),
  hasDeviceContactsPermission: () => Promise.resolve(true),
}));

const safeMetrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

function wrap(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const nav = { current: { key: 'k1', id: 'you' as const, params: {} }, size: { width: 390, height: 844 }, go: jest.fn(), back: jest.fn() };
  return (
    <SafeAreaProvider initialMetrics={safeMetrics}>
      <QueryClientProvider client={qc}>
        <NavContext.Provider value={nav}>
          <LayerProvider>{ui}</LayerProvider>
        </NavContext.Provider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

const sheet = () => (
  <ContactsSheet contacts={[]} onSelect={jest.fn()} onCreated={jest.fn()} onChanged={jest.fn()} close={jest.fn()} />
);

describe('Importing the device address book', () => {
  beforeEach(() => jest.clearAllMocks());

  it('lists phone contacts, keeps every one selected and imports the picked rows', async () => {
    mockReadDeviceContacts.mockResolvedValue({
      ok: true,
      contacts: [
        { name: 'Amma', phone: '+919800000001' },
        { name: 'Rohan Mehta', phone: '+919820144210' },
      ],
    });
    await render(wrap(sheet()));
    await fireEvent.press(screen.getByTestId('import-device-contacts-btn'));

    expect(await screen.findByText('Amma')).toBeTruthy();
    expect(screen.getByText('Rohan Mehta')).toBeTruthy();
    expect(screen.getByText('2 selected')).toBeTruthy();

    // Drop one, then import the rest.
    await fireEvent.press(screen.getByText('Amma'));
    expect(screen.getByText('1 selected')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('device-import-submit'));

    await waitFor(() => expect(mockImportContacts).toHaveBeenCalledTimes(1));
    expect(mockImportContacts).toHaveBeenCalledWith({
      contacts: [{ name: 'Rohan Mehta', phone: '+919820144210', category: 'CLIENT' }],
      replaceDemo: true,
    });
  });

  it('falls back to pasting a list when contacts access is refused', async () => {
    mockReadDeviceContacts.mockResolvedValue({ ok: false, reason: 'denied' });
    await render(wrap(sheet()));
    await fireEvent.press(screen.getByTestId('import-device-contacts-btn'));

    expect(await screen.findByText(/Paste one contact per line/)).toBeTruthy();
    expect(mockImportContacts).not.toHaveBeenCalled();
  });
});
