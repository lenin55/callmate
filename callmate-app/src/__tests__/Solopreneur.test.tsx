import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { fireEvent, render, screen } from '@testing-library/react-native';
import {
  CallbackZ, ContactZ, formatWhatsAppDigest, PlaybookZ, SettingsZ,
} from '@callmate/shared';
import { LayerProvider } from '@/layer/LayerProvider';
import { NavContext } from '@/nav/NavContext';
import { CallbackCardRow } from '@/features/callbacks/CallbackSheets';
import { HomeScreen } from '@/features/home/HomeScreen';
import { NewCallScreen } from '@/features/newcall/NewCallScreen';
import { setDraft } from '@/features/onboarding/draft';
import { VoiceScreen } from '@/features/onboarding/VoiceScreen';

const mockGo = jest.fn();
const mockSettingsMutate = jest.fn();

const mockMeFixture = {
  user: { id: 'u1', displayName: 'Lenin', initials: 'L', phoneMasked: '+91 98*** 44210', onboarded: true },
  settings: SettingsZ.parse({
    languages: ['ta', 'en'],
    defaultLanguage: 'ta',
    voice: 'diya',
    assistantName: null,
    screeningEnabled: true,
    availabilityMode: 'AVAILABLE',
    availabilityUntil: null,
    availabilityNote: null,
    quietHours: { enabled: false, start: '22:00', end: '07:00' },
    rules: { unknown: 'answer', contacts: 'ring', spam: 'block' },
    listenLive: true,
    handover: true,
    keepAudio: false,
    retentionDays: 30,
    permissions: { screen: true, contacts: true, mic: true, notif: true },
    disclosureLocked: true,
    recordingNoticeLocked: true,
    confirmBeforeCallLocked: true,
  }),
  plan: {
    planId: 'individual' as const,
    planName: 'Individual',
    totalMinutes: 150,
    usedMinutes: 30,
    remainingMinutes: 120,
    topUpMinutes: 0,
    billingCycle: 'monthly' as const,
    status: 'active',
  },
};

const mockContactsFixture = [
  ContactZ.parse({
    id: 'ct-personal', name: 'Amma', phone: '+919800000001', phoneDisplay: '+91 98000 00001',
    tag: 'Family', category: 'PERSONAL', tone: 'WARM', vipBypass: true,
    language: 'ta', hue: 140, initials: 'A', callCount: 5,
  }),
  ContactZ.parse({
    id: 'ct-client', name: 'Rohan Mehta', phone: '+919820144210', phoneDisplay: '+91 98201 44210',
    tag: 'Studio Client', category: 'CLIENT', tone: 'PROFESSIONAL', vipBypass: false,
    language: 'en', hue: 210, initials: 'RM', callCount: 3,
  }),
];

const mockPlaybooksFixture = [
  PlaybookZ.parse({
    id: 'pb1',
    slug: 'payment-follow-up',
    title: 'Payment Follow-Up',
    category: 'Finance',
    description: 'Check pending invoice dates with clients politely.',
    goalTemplate: 'Politely check on pending invoice settlement timeline',
    defaultPlan: ['Ask politely for payment timeline', 'Confirm receipt details'],
    suggestedCategory: 'CLIENT',
    defaultLanguage: 'auto',
    badge: 'Popular',
    active: true,
    sortOrder: 1,
    usageCount: 12,
    createdAt: '2026-11-29T08:00:00.000Z',
    updatedAt: '2026-11-29T08:00:00.000Z',
  }),
];

const mockSuggestedCallbackFixture = CallbackZ.parse({
  id: 'cb1',
  userId: 'u1',
  contactId: 'ct-client',
  sourceCallId: 'c1',
  targetName: 'Rohan Mehta',
  targetPhone: '+919820144210',
  targetPhoneDisplay: '+91 98201 44210',
  reason: 'Confirm kitchen tile samples delivery at 5 PM',
  scheduledFor: '2026-11-29T11:30:00.000Z',
  mode: 'REMIND',
  status: 'SUGGESTED',
  language: 'en',
  plan: ['Confirm kitchen tile samples delivery at 5 PM'],
  opening: { text: 'Hi, I am Arjun calling as Lenin’s AI assistant.' },
  planHash: 'hash1',
  confirmedAt: null,
  retryPolicy: { maxRetries: 2, intervalMinutes: 15 },
  resultCallId: null,
  createdAt: '2026-11-29T08:00:00.000Z',
  updatedAt: '2026-11-29T08:00:00.000Z',
});

const mockPreconfirmedCallbackFixture = CallbackZ.parse({
  ...mockSuggestedCallbackFixture,
  id: 'cb2',
  mode: 'AUTO_PRECONFIRMED',
  status: 'SCHEDULED',
  confirmedAt: '2026-11-29T08:15:00.000Z',
});

jest.mock('@/lib/api/queries', () => {
  const actual = jest.requireActual('@/lib/api/queries');
  return {
    ...actual,
    useMe: () => ({ data: mockMeFixture }),
    useHome: () => ({
      data: {
        greetingName: 'Lenin',
        stats: { screenedToday: 4, spamBlockedToday: 2, madeToday: 1 },
        today: [],
      },
    }),
    useContacts: () => ({ data: { items: mockContactsFixture } }),
    useCalls: () => ({ data: { items: [] } }),
    useCallbacks: () => ({ data: { items: [mockSuggestedCallbackFixture, mockPreconfirmedCallbackFixture] } }),
    usePlaybooks: () => ({ data: { items: mockPlaybooksFixture } }),
    useActionHub: () => ({
      data: {
        callbacks: [mockSuggestedCallbackFixture],
        followUps: [],
        pendingMemoriesCount: 1,
        counts: { callbacksDue: 1, callbacksSuggested: 1, openFollowUps: 2, pendingMemories: 1 },
      },
    }),
    useBusinessProfile: () => ({
      data: {
        profile: {
          userId: 'u1',
          businessName: 'Studio Nine Design',
          category: 'Interior Architecture',
          city: 'Bengaluru',
          locationNote: 'Indiranagar 12th Main',
          workingHours: '10 AM - 7 PM',
          vibe: 'Warm & concise',
          targetCustomers: 'Homeowners & cafes',
          greetingContext: null,
          enabled: true,
          moderationStatus: 'APPROVED',
          moderationNote: null,
          moderatedAt: null,
          createdAt: '2026-11-29T08:00:00.000Z',
          updatedAt: '2026-11-29T08:00:00.000Z',
        },
        items: [],
      },
    }),
    useSettingsPatch: () => ({ mutate: mockSettingsMutate, isPending: false }),
    planPreview: jest.fn(async (goal: string) => ({ plan: [goal] })),
  };
});

const safeMetrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

function wrap(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const nav = {
    current: { key: 'k1', id: 'home' as const, params: {} },
    size: { width: 390, height: 844 },
    go: mockGo,
    back: jest.fn(),
  };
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

describe('Solopreneur Phase 1 UI components', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders CallbackCardRow actions enforcing Non-Negotiable #2 choices', async () => {
    const onTrigger = jest.fn();
    const onConfirmRemind = jest.fn();
    const onPreconfirm = jest.fn();
    const onReschedule = jest.fn();
    const onCancel = jest.fn();

    await render(wrap(
      <>
        <CallbackCardRow
          cb={mockSuggestedCallbackFixture}
          onTrigger={onTrigger}
          onConfirmRemind={onConfirmRemind}
          onPreconfirm={onPreconfirm}
          onReschedule={onReschedule}
          onCancel={onCancel}
        />
        <CallbackCardRow
          cb={mockPreconfirmedCallbackFixture}
          onTrigger={onTrigger}
          onConfirmRemind={onConfirmRemind}
          onPreconfirm={onPreconfirm}
          onReschedule={onReschedule}
          onCancel={onCancel}
          last
        />
      </>,
    ));

    expect(screen.getByText('Suggested from call')).toBeTruthy();
    expect(screen.getByText('Pre-confirmed')).toBeTruthy();

    await fireEvent.press(screen.getByText('Remind me'));
    expect(onConfirmRemind).toHaveBeenCalledWith(mockSuggestedCallbackFixture);

    await fireEvent.press(screen.getByText('Pre-confirm'));
    expect(onPreconfirm).toHaveBeenCalledWith(mockSuggestedCallbackFixture);

    await fireEvent.press(screen.getByText('Call now'));
    expect(onTrigger).toHaveBeenCalledWith(mockPreconfirmedCallbackFixture);
  });

  it('shows availability status pills and quick playbooks on HomeScreen', async () => {
    await render(wrap(<HomeScreen params={{}} />));

    expect(screen.getByTestId('avail-AVAILABLE')).toBeTruthy();
    expect(screen.getByTestId('avail-IN_MEETING')).toBeTruthy();
    expect(screen.getByTestId('home-action-hub')).toBeTruthy();
    expect(screen.getByTestId('home-business-feed')).toBeTruthy();
    expect(screen.getByText('Payment Follow-Up')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('avail-IN_MEETING'));
    expect(mockSettingsMutate).toHaveBeenCalledWith(
      { availabilityMode: 'IN_MEETING', availabilityUntil: expect.any(String) },
      expect.any(Object),
    );

    await fireEvent.press(screen.getByTestId('playbook-payment-follow-up'));
    expect(mockGo).toHaveBeenCalledWith(
      'newcall',
      expect.objectContaining({
        playbookId: 'pb1',
        playbookTitle: 'Payment Follow-Up',
        suggestedCategory: 'CLIENT',
        goal: 'Politely check on pending invoice settlement timeline',
      }),
      { t: 'up' },
    );
  });

  it('shows playbook banner and prioritises suggested-category contacts in NewCallScreen', async () => {
    await render(wrap(
      <NewCallScreen
        params={{
          playbookId: 'pb1',
          playbookTitle: 'Payment Follow-Up',
          suggestedCategory: 'CLIENT',
          goal: 'Check pending invoice date',
        }}
      />,
    ));

    expect(screen.getByText('Playbook: Payment Follow-Up · Best for Client')).toBeTruthy();
    expect(screen.getByText('Rohan')).toBeTruthy();
    expect(screen.getByText('Best for this · Client')).toBeTruthy();
  });

  it('formats WhatsApp call digest cleanly', () => {
    const digest = formatWhatsAppDigest({
      name: 'Rohan Mehta',
      numberDisplay: '+91 98201 44210',
      kind: 'in',
      startedAt: '2026-11-29T09:00:00.000Z',
      durationSec: 65,
      languageName: 'English',
      summary: 'Asked to call back at 5 PM with tile quote.',
      points: [{ label: 'Callback', value: '5:00 PM' }],
      followUps: [{ text: 'Send PDF quote', done: false }],
      assistantName: 'Arjun',
    });
    expect(digest).toContain('*Callmate Summary · Rohan Mehta*');
    expect(digest).toContain('• Callback: *5:00 PM*');
    expect(digest).toContain('☐ Send PDF quote');
  });

  it('lets users enter a custom assistant name on VoiceScreen and updates live opening preview', async () => {
    setDraft({ defaultLanguage: 'en', voice: 'diya', assistantName: null });
    await render(wrap(<VoiceScreen params={{}} />));
    const input = screen.getByTestId('assistant-name-input');
    await fireEvent.changeText(input, 'Jessi');
    expect(screen.getByText('Introducing as “Jessi” · voice timbre: Diya. Always says it’s an AI.')).toBeTruthy();
    expect(screen.getByText(/Hi, I'm Jessi, Lenin's AI assistant/)).toBeTruthy();
    expect(screen.getByText('Diya')).toBeTruthy();
    expect(screen.getByText('Arjun')).toBeTruthy();
    expect(screen.getByText('Kabir')).toBeTruthy();
  });
});
