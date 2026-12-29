import { useContext, useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, TextInput, TurboModuleRegistry, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import * as WebBrowser from 'expo-web-browser';
import * as Google from 'expo-auth-session/providers/google';
import { SvgXml } from 'react-native-svg';
import type { AuthRes } from '@callmate/shared';
import { Press } from '@/components/Press';
import { Txt } from '@/components/Txt';
import { Dots } from '@/components/ui';
import { useTheme } from '@/theme';
import { familyFor, isWeb, webStack } from '@/theme/fonts';
import { errorText } from '@/lib/api/client';
import { signInWithGoogle } from '@/lib/api/queries';

WebBrowser.maybeCompleteAuthSession();

type NativeGoogleModule = typeof import('@react-native-google-signin/google-signin');
let nativeConfigured = false;

function getNativeGoogleSignin(): NativeGoogleModule | null {
  if (Platform.OS === 'web') return null;
  // TurboModuleRegistry.get returns null in Expo Go (where native module isn't compiled in)
  // without throwing like getEnforcing does inside @react-native-google-signin/google-signin.
  if (!TurboModuleRegistry.get('RNGoogleSignin')) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@react-native-google-signin/google-signin') as NativeGoogleModule;
  } catch {
    return null;
  }
}

const GOOGLE_G_SVG = `<svg viewBox="0 0 24 24">
  <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/>
  <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/>
  <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/>
  <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/>
</svg>`;

const WEB_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? '';
const ANDROID_ID = (__DEV__ && process.env.EXPO_PUBLIC_GOOGLE_ANDROID_DEBUG_CLIENT_ID) || process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID || '';
const IOS_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ?? '';

interface DevGoogleAccount {
  id: string;
  name: string;
  email: string;
  initials: string;
  badge: string;
}

const DEV_GOOGLE_ACCOUNTS: DevGoogleAccount[] = [
  {
    id: 'demo-lenin',
    name: 'Lenin',
    email: 'demo@example.com',
    initials: 'L',
    badge: 'Demo account',
  },
  {
    id: 'new-anita',
    name: 'Anita Rao',
    email: 'anita.rao@example.com',
    initials: 'AR',
    badge: 'New account',
  },
];

export function GoogleSignInButton({
  disabled,
  onSuccess,
  onError,
}: {
  disabled?: boolean;
  onSuccess: (res: AuthRes) => void;
  onError: (message: string) => void;
}) {
  const { c, shadowLg } = useTheme();
  const insets = useContext(SafeAreaInsetsContext);
  const bottomInset = insets?.bottom ?? 0;
  const [exchanging, setExchanging] = useState(false);
  const [chooserOpen, setChooserOpen] = useState(false);
  const [customMode, setCustomMode] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customEmail, setCustomEmail] = useState('');
  const [focusedField, setFocusedField] = useState<'name' | 'email' | null>(null);
  const [modalErr, setModalErr] = useState<string | null>(null);

  const nativeGoogle = getNativeGoogleSignin();
  const configured = Boolean(WEB_ID || ANDROID_ID || IOS_ID);

  useEffect(() => {
    if (!nativeGoogle || !WEB_ID) return;
    try {
      nativeGoogle.GoogleSignin.configure({
        webClientId: WEB_ID,
        ...(IOS_ID ? { iosClientId: IOS_ID } : {}),
        scopes: ['profile', 'email'],
      });
      nativeConfigured = true;
    } catch {
      // Ignore pre-configuration failure; signInNative configures again right before sign-in.
    }
  }, [nativeGoogle]);

  const [request, response, promptAsync] = Google.useAuthRequest({
    webClientId: WEB_ID || 'unconfigured',
    androidClientId: ANDROID_ID || 'unconfigured',
    iosClientId: IOS_ID || 'unconfigured',
    scopes: ['profile', 'email'],
  });

  useEffect(() => {
    if (!response) return;
    if (response.type === 'error') {
      onError(response.error?.message ?? 'Google sign-in failed. Please try again.');
      return;
    }
    if (response.type !== 'success') return;

    const idToken = response.authentication?.idToken ?? response.params?.id_token;
    const accessToken = response.authentication?.accessToken ?? response.params?.access_token;
    if (!idToken && !accessToken) {
      onError('Google did not return a valid token.');
      return;
    }

    let cancelled = false;
    setExchanging(true);
    signInWithGoogle({ idToken, accessToken })
      .then(res => { if (!cancelled) onSuccess(res); })
      .catch(err => { if (!cancelled) onError(errorText(err)); })
      .finally(() => { if (!cancelled) setExchanging(false); });
    return () => { cancelled = true; };
  }, [response, onSuccess, onError]);

  const signInNative = async () => {
    if (!nativeGoogle) return;
    const { GoogleSignin, statusCodes, isErrorWithCode } = nativeGoogle;
    if (WEB_ID) {
      GoogleSignin.configure({
        webClientId: WEB_ID,
        ...(IOS_ID ? { iosClientId: IOS_ID } : {}),
        scopes: ['profile', 'email'],
      });
      nativeConfigured = true;
    }
    setExchanging(true);
    try {
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
      await Promise.resolve(GoogleSignin.signOut?.()).catch(() => {});
      const res = await GoogleSignin.signIn();
      if (res.type !== 'success') return;
      let idToken = res.data.idToken ?? undefined;
      let accessToken: string | undefined;
      if (!idToken) {
        const tokens = await GoogleSignin.getTokens().catch(() => ({ idToken: '', accessToken: '' }));
        idToken = tokens.idToken || undefined;
        accessToken = tokens.accessToken || undefined;
      }
      if (!idToken && !accessToken) {
        // Dev builds only: Play Services can return a profile without a token until the SHA-1 is registered.
        const email = res.data.user?.email?.trim().toLowerCase();
        const name = res.data.user?.name?.trim() || undefined;
        const sub = res.data.user?.id?.trim() || undefined;
        if (__DEV__ && email) {
          const fallbackToken = `dev-google:${JSON.stringify({ email, name, sub })}`;
          const authRes = await signInWithGoogle({ idToken: fallbackToken });
          onSuccess(authRes);
          return;
        }
        onError('Google did not return a valid sign-in token.');
        return;
      }
      const authRes = await signInWithGoogle({ idToken, accessToken });
      onSuccess(authRes);
    } catch (err) {
      if (isErrorWithCode(err)) {
        if (err.code === statusCodes.SIGN_IN_CANCELLED) return;
        if (err.code === statusCodes.IN_PROGRESS) return;
        if (err.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
          onError('Google Play Services is unavailable or needs an update on this device.');
          return;
        }
        if (__DEV__ && (String(err.code) === '10' || err.code === 'DEVELOPER_ERROR')) {
          // The signing key's SHA-1 isn't registered in Google Cloud: use the local account chooser instead.
          setCustomMode(false);
          setModalErr(null);
          setChooserOpen(true);
          return;
        }
      }
      onError(errorText(err));
    } finally {
      setExchanging(false);
    }
  };

  const signInDevAccount = async (account: { email: string; name: string }) => {
    const email = account.email.trim().toLowerCase();
    const name = account.name.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setModalErr('Enter a valid Google email address.');
      return;
    }
    setModalErr(null);
    setChooserOpen(false);
    setExchanging(true);
    try {
      const idToken = `dev-google:${JSON.stringify({ email, name: name || undefined })}`;
      const res = await signInWithGoogle({ idToken });
      onSuccess(res);
    } catch (err) {
      onError(errorText(err));
    } finally {
      setExchanging(false);
    }
  };

  const handlePress = () => {
    if (nativeGoogle) {
      void signInNative();
      return;
    }
    if (!__DEV__) {
      if (configured) void promptAsync();
      else onError('Google sign-in is not set up in this build.');
      return;
    }
    setCustomMode(false);
    setModalErr(null);
    setChooserOpen(true);
  };

  const busy = disabled || exchanging;
  const inputFont = isWeb ? webStack('body', 500) : familyFor('body', 500);

  return (
    <>
      <Press
        testID="google-signin-btn"
        scaleTo={busy ? 1 : 0.98}
        disabled={busy || (!nativeGoogle && !__DEV__ && configured && !request)}
        onPress={handlePress}
        style={{
          height: 54,
          borderRadius: 18,
          backgroundColor: c.surface,
          borderWidth: 1.5,
          borderColor: c.line,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 10,
          opacity: busy ? 0.6 : 1,
        }}
      >
        {exchanging ? (
          <Dots color={c.ink} />
        ) : (
          <View style={{ width: 20, height: 20 }}>
            <SvgXml xml={GOOGLE_G_SVG} width={20} height={20} />
          </View>
        )}
        <Txt f="display" w={600} s={15} color={c.ink}>
          {exchanging ? 'Signing in with Google…' : 'Continue with Google'}
        </Txt>
      </Press>

      <Modal
        visible={chooserOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setChooserOpen(false)}
      >
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
          <Pressable
            style={{
              flex: 1,
              backgroundColor: c.scrim,
              justifyContent: 'flex-end',
            }}
            onPress={() => setChooserOpen(false)}
          >
            <Pressable
              testID="google-account-chooser"
              onPress={e => e.stopPropagation()}
              style={{
                backgroundColor: c.surface,
                borderTopLeftRadius: 32,
                borderTopRightRadius: 32,
                paddingHorizontal: 20,
                paddingTop: 10,
                paddingBottom: 20 + bottomInset,
                boxShadow: shadowLg,
              }}
            >
              <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: c.line, alignSelf: 'center', marginBottom: 16 }} />
              <View style={{ alignItems: 'center', marginBottom: 18 }}>
              <View
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 20,
                  backgroundColor: c.surface2,
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: 10,
                }}
              >
                <SvgXml xml={GOOGLE_G_SVG} width={22} height={22} />
              </View>
              <Txt f="display" w={700} s={19} color={c.ink}>
                Choose an account
              </Txt>
              <Txt s={13} color={c.muted} style={{ marginTop: 2 }}>
                to continue to Callmate
              </Txt>
            </View>

            {!customMode ? (
              <View style={{ gap: 10 }}>
                {DEV_GOOGLE_ACCOUNTS.map(acc => (
                  <Press
                    key={acc.id}
                    testID={`google-account-${acc.id}`}
                    scaleTo={0.98}
                    onPress={() => { void signInDevAccount(acc); }}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 12,
                      paddingHorizontal: 14,
                      borderRadius: 16,
                      borderWidth: 1.5,
                      borderColor: c.line,
                      backgroundColor: c.bg,
                    }}
                  >
                    <View
                      style={{
                        width: 38,
                        height: 38,
                        borderRadius: 19,
                        backgroundColor: c.brandSoft,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Txt f="display" w={700} s={14} color={c.brandText}>
                        {acc.initials}
                      </Txt>
                    </View>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <Txt f="display" w={600} s={15} color={c.ink}>
                          {acc.name}
                        </Txt>
                        <View
                          style={{
                            paddingHorizontal: 7,
                            paddingVertical: 2,
                            borderRadius: 6,
                            backgroundColor: c.surface2,
                          }}
                        >
                          <Txt s={11} w={600} color={c.muted}>
                            {acc.badge}
                          </Txt>
                        </View>
                      </View>
                      <Txt s={13} color={c.muted} style={{ marginTop: 1 }}>
                        {acc.email}
                      </Txt>
                    </View>
                  </Press>
                ))}

                <Press
                  testID="google-account-custom-btn"
                  scaleTo={0.98}
                  onPress={() => {
                    setModalErr(null);
                    setCustomMode(true);
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    paddingVertical: 13,
                    paddingHorizontal: 14,
                    borderRadius: 16,
                    borderWidth: 1.5,
                    borderColor: c.line,
                    backgroundColor: c.surface,
                  }}
                >
                  <Txt f="display" w={600} s={14} color={c.ink}>
                    Use another Google account
                  </Txt>
                </Press>
              </View>
            ) : (
              <View style={{ gap: 10 }}>
                <TextInput
                  testID="google-custom-name"
                  accessibilityLabel="Your name"
                  value={customName}
                  onChangeText={setCustomName}
                  onFocus={() => setFocusedField('name')}
                  onBlur={() => setFocusedField(f => (f === 'name' ? null : f))}
                  underlineColorAndroid="transparent"
                  placeholder="Your name (e.g. Priya Raman)"
                  placeholderTextColor={c.muted}
                  style={{
                    height: 48,
                    borderRadius: 14,
                    borderWidth: 1.5,
                    borderColor: focusedField === 'name' ? c.brand : c.line,
                    backgroundColor: c.bg,
                    paddingHorizontal: 14,
                    fontSize: 15,
                    color: c.ink,
                    fontFamily: inputFont,
                    outlineStyle: 'none',
                  } as object}
                />
                <TextInput
                  testID="google-custom-email"
                  accessibilityLabel="Google email"
                  value={customEmail}
                  onChangeText={setCustomEmail}
                  onFocus={() => setFocusedField('email')}
                  onBlur={() => setFocusedField(f => (f === 'email' ? null : f))}
                  underlineColorAndroid="transparent"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoComplete="email"
                  placeholder="name@gmail.com"
                  placeholderTextColor={c.muted}
                  onSubmitEditing={() => {
                    void signInDevAccount({ email: customEmail, name: customName });
                  }}
                  style={{
                    height: 48,
                    borderRadius: 14,
                    borderWidth: 1.5,
                    borderColor: focusedField === 'email' ? c.brand : c.line,
                    backgroundColor: c.bg,
                    paddingHorizontal: 14,
                    fontSize: 15,
                    color: c.ink,
                    fontFamily: inputFont,
                    outlineStyle: 'none',
                  } as object}
                />
                {modalErr ? (
                  <Txt s={12} w={500} color={c.danger}>
                    {modalErr}
                  </Txt>
                ) : null}
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
                  <Press
                    scaleTo={0.98}
                    onPress={() => {
                      setModalErr(null);
                      setCustomMode(false);
                    }}
                    style={{
                      flex: 1,
                      height: 46,
                      borderRadius: 14,
                      borderWidth: 1.5,
                      borderColor: c.line,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Txt f="display" w={600} s={14} color={c.muted}>
                      Back
                    </Txt>
                  </Press>
                  <Press
                    testID="google-custom-submit"
                    scaleTo={0.98}
                    onPress={() => {
                      void signInDevAccount({ email: customEmail, name: customName });
                    }}
                    style={{
                      flex: 1,
                      height: 46,
                      borderRadius: 14,
                      backgroundColor: c.brand,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Txt f="display" w={600} s={14} color={c.brandInk}>
                      Continue
                    </Txt>
                  </Press>
                </View>
              </View>
            )}
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}
