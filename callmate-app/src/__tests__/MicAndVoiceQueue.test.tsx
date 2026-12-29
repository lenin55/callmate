import { Pressable, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as ExpoAudio from 'expo-audio';
import { LayerProvider } from '@/layer/LayerProvider';
import { useMicPermission } from '@/lib/micPermission';
import {
  enqueueVoiceLine, ensureNativeMicPermission, isVoiceActive, stopVoiceQueue,
  useIsVoiceActive, useLiveVoicePlayback,
} from '@/lib/voice';
import type { LiveItem } from '@/lib/live';

function MicDialogHarness({ onResult }: { onResult: (ok: boolean) => void }) {
  const micPerm = useMicPermission();
  return (
    <Pressable onPress={() => { void micPerm.confirmPermission().then(onResult); }}>
      <Text>ask-mic</Text>
    </Pressable>
  );
}

function VoiceQueueHarness({ items, ended }: { items: LiveItem[]; ended: boolean }) {
  useLiveVoicePlayback(items, 'en', 'arjun', true, ended);
  const active = useIsVoiceActive();
  return <Text testID="voice-active">{active ? 'yes' : 'no'}</Text>;
}

const wrap = (ui: React.ReactNode) => (
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <LayerProvider>{ui}</LayerProvider>
  </SafeAreaProvider>
);

describe('mic permission flow & live voice queue', () => {
  beforeEach(() => {
    stopVoiceQueue();
    jest.clearAllMocks();
  });

  it('skips rationale and OS prompt when mic permission is already granted', async () => {
    (ExpoAudio.getRecordingPermissionsAsync as jest.Mock).mockResolvedValueOnce({ granted: true, status: 'granted', canAskAgain: true });
    const confirmPermission = jest.fn(async () => true);
    const ok = await ensureNativeMicPermission({ confirmPermission });
    expect(ok).toBe(true);
    expect(confirmPermission).not.toHaveBeenCalled();
    expect(ExpoAudio.requestRecordingPermissionsAsync).not.toHaveBeenCalled();
  });

  it('shows rationale before OS prompt and aborts if user cancels', async () => {
    (ExpoAudio.getRecordingPermissionsAsync as jest.Mock).mockResolvedValueOnce({ granted: false, status: 'undetermined', canAskAgain: true });
    const confirmPermission = jest.fn(async () => false);
    const ok = await ensureNativeMicPermission({ confirmPermission });
    expect(ok).toBe(false);
    expect(confirmPermission).toHaveBeenCalledTimes(1);
    expect(ExpoAudio.requestRecordingPermissionsAsync).not.toHaveBeenCalled();
  });

  it('calls onPermissionDenied when permanently denied (canAskAgain=false)', async () => {
    (ExpoAudio.getRecordingPermissionsAsync as jest.Mock).mockResolvedValueOnce({ granted: false, status: 'denied', canAskAgain: false });
    const confirmPermission = jest.fn(async () => true);
    const onPermissionDenied = jest.fn();
    const ok = await ensureNativeMicPermission({ confirmPermission, onPermissionDenied });
    expect(ok).toBe(false);
    expect(confirmPermission).not.toHaveBeenCalled();
    expect(onPermissionDenied).toHaveBeenCalledTimes(1);
  });

  it('renders Callmate-styled mic permission dialog and resolves choice', async () => {
    const onResult = jest.fn();
    await render(wrap(<MicDialogHarness onResult={onResult} />));
    await fireEvent.press(screen.getByText('ask-mic'));
    expect(screen.getByText('Allow Callmate to use your microphone?')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('mic-perm-allow'));
    expect(onResult).toHaveBeenCalledWith(true);
  });

  it('does not cut off queued voice playback when call ended arrives', async () => {
    const prevWorker = process.env.JEST_WORKER_ID;
    delete process.env.JEST_WORKER_ID;
    try {
      const line: LiveItem = { kind: 'line', id: 'l1', who: 'cm', name: 'Arjun', parts: ['Hello there'], done: true };
      const { rerender } = await render(<VoiceQueueHarness items={[line]} ended={false} />);
      await act(async () => {
        enqueueVoiceLine({ text: 'Second line still playing', language: 'en', voice: 'arjun' });
      });
      expect(isVoiceActive()).toBe(true);
      expect(screen.getByTestId('voice-active')).toHaveTextContent('yes');

      await rerender(<VoiceQueueHarness items={[line]} ended />);
      expect(isVoiceActive()).toBe(true);
      expect(screen.getByTestId('voice-active')).toHaveTextContent('yes');

      await act(async () => { stopVoiceQueue(); });
      expect(isVoiceActive()).toBe(false);
      expect(screen.getByTestId('voice-active')).toHaveTextContent('no');
    } finally {
      process.env.JEST_WORKER_ID = prevWorker;
    }
  });
});
