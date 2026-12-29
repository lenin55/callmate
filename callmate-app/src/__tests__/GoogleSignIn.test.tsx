import { TurboModuleRegistry } from 'react-native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { GoogleSignInButton } from '@/features/auth/GoogleSignInButton';
import * as queries from '@/lib/api/queries';

const mockGoogleSignin = {
  configure: jest.fn(),
  hasPlayServices: jest.fn(() => Promise.resolve(true)),
  signIn: jest.fn(),
  getTokens: jest.fn(),
};

jest.mock('@react-native-google-signin/google-signin', () => ({
  GoogleSignin: mockGoogleSignin,
  statusCodes: {
    SIGN_IN_CANCELLED: 'SIGN_IN_CANCELLED',
    IN_PROGRESS: 'IN_PROGRESS',
    PLAY_SERVICES_NOT_AVAILABLE: 'PLAY_SERVICES_NOT_AVAILABLE',
  },
  isErrorWithCode: (err: unknown): err is { code: string } =>
    typeof err === 'object' && err !== null && 'code' in err,
}));

describe('GoogleSignInButton', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('opens the dev Google Account Chooser when native module is absent in dev mode and signs in', async () => {
    const turboSpy = jest.spyOn(TurboModuleRegistry, 'get').mockReturnValue(null);
    const mockAuthRes = {
      token: 'jwt-google-dev-123',
      isNew: false,
      me: { user: { id: 'u1', displayName: 'Lenin' } },
    } as unknown as Awaited<ReturnType<typeof queries.signInWithGoogle>>;
    const spy = jest.spyOn(queries, 'signInWithGoogle').mockResolvedValueOnce(mockAuthRes);

    const onSuccess = jest.fn();
    const onError = jest.fn();
    await render(<GoogleSignInButton onSuccess={onSuccess} onError={onError} />);

    const btn = screen.getByTestId('google-signin-btn');
    expect(screen.getByText('Continue with Google')).toBeTruthy();

    await fireEvent.press(btn);
    expect(screen.getByTestId('google-account-chooser')).toBeTruthy();
    expect(screen.getByText('Choose an account')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('google-account-demo-lenin'));
    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith(mockAuthRes));
    expect(spy).toHaveBeenCalledWith({
      idToken: expect.stringContaining('dev-google:'),
    });
    expect(onError).not.toHaveBeenCalled();
    spy.mockRestore();
    turboSpy.mockRestore();
  });

  it('uses native GoogleSignin when RNGoogleSignin TurboModule is present', async () => {
    const turboSpy = jest.spyOn(TurboModuleRegistry, 'get').mockReturnValue({} as never);
    mockGoogleSignin.signIn.mockResolvedValueOnce({
      type: 'success',
      data: { idToken: 'real-google-id-token', user: { email: 'lenin@example.com' } },
    });
    const mockAuthRes = {
      token: 'jwt-native-123',
      isNew: false,
      me: { user: { id: 'u2', displayName: 'Lenin' } },
    } as unknown as Awaited<ReturnType<typeof queries.signInWithGoogle>>;
    const spy = jest.spyOn(queries, 'signInWithGoogle').mockResolvedValueOnce(mockAuthRes);

    const onSuccess = jest.fn();
    const onError = jest.fn();
    await render(<GoogleSignInButton onSuccess={onSuccess} onError={onError} />);

    expect(mockGoogleSignin.configure).toHaveBeenCalledWith(
      expect.objectContaining({
        webClientId: expect.stringContaining('.apps.googleusercontent.com'),
        scopes: ['profile', 'email'],
      }),
    );

    await fireEvent.press(screen.getByTestId('google-signin-btn'));
    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith(mockAuthRes));
    expect(mockGoogleSignin.hasPlayServices).toHaveBeenCalledWith({ showPlayServicesUpdateDialog: true });
    expect(spy).toHaveBeenCalledWith({ idToken: 'real-google-id-token', accessToken: undefined });
    expect(onError).not.toHaveBeenCalled();

    spy.mockRestore();
    turboSpy.mockRestore();
  });
});
