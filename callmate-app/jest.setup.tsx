process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = 'test.apps.googleusercontent.com';

jest.mock('react-native-reanimated', () => require('./jest/reanimated'));

// The Skia orb needs a GPU canvas; tests only care that it's there.
jest.mock('@/components/orb/Orb', () => {
  const { View } = require('react-native');
  return { Orb: ({ size }: { size: number }) => <View testID="orb" style={{ width: size, height: size }} /> };
});
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light' },
  NotificationFeedbackType: { Success: 'success', Warning: 'warning' },
}));
jest.mock('expo-audio', () => ({
  createAudioPlayer: jest.fn(() => ({ play: jest.fn(), pause: jest.fn(), remove: jest.fn(), addListener: jest.fn(() => ({ remove: jest.fn() })), muted: false })),
  setAudioModeAsync: jest.fn(() => Promise.resolve()),
  getRecordingPermissionsAsync: jest.fn(() => Promise.resolve({ granted: false, status: 'undetermined', canAskAgain: true })),
  requestRecordingPermissionsAsync: jest.fn(() => Promise.resolve({ granted: false, status: 'denied', canAskAgain: true })),
  RecordingPresets: { HIGH_QUALITY: {} },
  AudioModule: { AudioRecorder: jest.fn() },
}));
jest.mock('expo-file-system', () => ({
  Paths: { cache: 'file:///cache' },
  File: jest.fn(() => ({
    uri: 'file:///cache/mock.wav',
    arrayBuffer: jest.fn(() => Promise.resolve(new ArrayBuffer(0))),
    base64: jest.fn(() => Promise.resolve('')),
    write: jest.fn(),
  })),
}));
jest.mock('expo-web-browser', () => ({
  maybeCompleteAuthSession: jest.fn(),
}));
jest.mock('expo-auth-session/providers/google', () => ({
  useAuthRequest: jest.fn(() => [null, null, jest.fn()]),
}));
