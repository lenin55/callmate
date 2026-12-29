/**
 * Phone + OTP sign-in. Not in the prototype; built from its onboarding pieces (header, .h1/.lead,
 * the goal-field input style, sticky footer with a large primary button).
 */
import { useCallback, useRef, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { formatPhone, type AuthRes } from '@callmate/shared';
import type { ScreenParams } from '@/nav/types';
import { Txt } from '@/components/Txt';
import { Btn, IconBtn } from '@/components/ui';
import { FlowScreen, H1, Lead, Pad } from '@/components/layout';
import { Rise } from '@/components/Rise';
import { useNav, measureOrigin } from '@/nav/NavContext';
import { useTheme } from '@/theme';
import { webStack, familyFor, isWeb } from '@/theme/fonts';
import { errorText } from '@/lib/api/client';
import { setToken } from '@/lib/api/session';
import { qk, requestOtp, verifyOtp } from '@/lib/api/queries';
import { seedDraft } from '@/features/onboarding/draft';
import { GoogleSignInButton } from './GoogleSignInButton';
import { DEFAULT_DISPLAY_NAME } from './NameScreen';
import type { ViewRef, TextInputRef } from '@/lib/refs';

const DEMO_PHONE = '9000000421';

export function SignInScreen({ params }: { params: ScreenParams }) {
  const { c } = useTheme();
  const nav = useNav();
  const qc = useQueryClient();
  const returning = params.mode === 'returning';
  const [digits, setDigits] = useState(__DEV__ ? DEMO_PHONE : '');
  const [req, setReq] = useState<{ id: string; devCode?: string } | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [focus, setFocus] = useState(false);
  const [googlePendingPhone, setGooglePendingPhone] = useState<{ name: string; email: string } | null>(null);
  const btn = useRef<ViewRef>(null);
  const codeRef = useRef<TextInputRef>(null);

  const phone = `+91${digits}`;
  const phoneOk = /^[6-9]\d{9}$/.test(digits);

  const send = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await requestOtp(phone);
      setReq({ id: r.requestId, devCode: r.devCode });
      if (r.devCode) setCode(r.devCode);
      setTimeout(() => codeRef.current?.focus(), 350);
    } catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
  };

  const completeAuth = useCallback(async (r: AuthRes) => {
    await setToken(r.token);
    qc.setQueryData(qk.me, r.me);
    seedDraft(r.me.settings);
    if (!r.me.user.phone) {
      setGooglePendingPhone({
        name: r.me.user.displayName,
        email: r.me.user.email ?? r.me.user.phoneMasked,
      });
      setErr(null);
      return;
    }
    if (r.me.user.onboarded) nav.go('home', {}, { t: 'reveal', origin: await measureOrigin(btn), reset: true });
    // The API names new accounts "Callmate user"; ask for the real name before the assistant uses it on calls.
    else if (r.isNew || r.me.user.displayName === DEFAULT_DISPLAY_NAME) nav.go('name');
    else nav.go('lang');
  }, [qc, nav]);

  const verify = async () => {
    if (!req) return;
    setBusy(true); setErr(null);
    try {
      await completeAuth(await verifyOtp(req.id, code));
    } catch (e) { setErr(errorText(e)); setBusy(false); }
  };

  const header = (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingTop: 4, paddingHorizontal: 12, height: 46 }}>
      <IconBtn icon="back" label="Back" onPress={req ? () => { setReq(null); setCode(''); setErr(null); } : nav.back} />
    </View>
  );

  return (
    <FlowScreen
      header={header}
      footer={
        <View ref={btn} collapsable={false}>
          <Btn
            lg
            testID="signin-next"
            label={busy ? (req ? 'Checking…' : 'Sending…') : req ? 'Verify and continue' : 'Send code'}
            disabled={busy || (req ? code.length !== 6 : !phoneOk)}
            onPress={req ? verify : send}
          />
          <Txt s={13} align="center" color={c.muted} style={{ marginTop: 6 }}>We only use your number to sign you in.</Txt>
        </View>
      }
    >
      <Pad>
        {!req ? (
          <View key="phone">
            <H1>{googlePendingPhone ? 'Verify your number' : returning ? 'Welcome back' : 'What’s your number?'}</H1>
            <Lead>
              {googlePendingPhone
                ? `Signed in as ${googlePendingPhone.email}. Confirm the mobile number Callmate will screen calls on.`
                : returning
                  ? 'Sign in with the number you use Callmate on. We’ll text you a code.'
                  : 'Callmate screens calls to this number. We’ll text you a 6-digit code to confirm it’s yours.'}
            </Lead>
            <Rise i={1}>
              <View style={{
                marginTop: 20, height: 56, borderRadius: 18, borderWidth: 1.5, borderColor: focus ? c.brand : c.line,
                backgroundColor: c.surface, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 10,
              }}>
                <Txt s={17} w={500} tabular>+91</Txt>
                <View style={{ width: 1, height: 22, backgroundColor: c.line }} />
                <TextInput
                  testID="phone-input"
                  accessibilityLabel="Phone number"
                  value={digits.replace(/^(\d{5})(\d+)/, '$1 $2')}
                  onChangeText={t => setDigits(t.replace(/\D/g, '').slice(0, 10))}
                  keyboardType="phone-pad"
                  autoComplete="tel"
                  placeholder="98765 43210"
                  placeholderTextColor={c.muted}
                  underlineColorAndroid="transparent"
                  onFocus={() => setFocus(true)}
                  onBlur={() => setFocus(false)}
                  onSubmitEditing={() => phoneOk && send()}
                  style={{ flex: 1, height: '100%', fontSize: 17, color: c.ink, fontFamily: isWeb ? webStack('body', 500) : familyFor('body', 500), fontVariant: ['tabular-nums'], outlineStyle: 'none' } as object}
                />
              </View>
            </Rise>
            {!googlePendingPhone ? (
              <Rise i={2}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 20 }}>
                  <View style={{ flex: 1, height: 1, backgroundColor: c.line }} />
                  <Txt s={12} w={600} upper ls={0.06} color={c.muted}>or</Txt>
                  <View style={{ flex: 1, height: 1, backgroundColor: c.line }} />
                </View>
                <GoogleSignInButton
                  disabled={busy}
                  onSuccess={r => { void completeAuth(r); }}
                  onError={msg => setErr(msg)}
                />
              </Rise>
            ) : null}
          </View>
        ) : (
          <View key="otp">
            <H1>Enter the code</H1>
            <Lead>
              Sent to {formatPhone(phone)}.{' '}
              <Txt s={15} w={600} color={c.brandText} onPress={() => { setReq(null); setCode(''); }}>Change</Txt>
            </Lead>
            <Rise i={1}>
              <Pressable onPress={() => codeRef.current?.focus()} style={{ marginTop: 20, flexDirection: 'row', gap: 8 }} accessibilityLabel="One-time code">
                {Array.from({ length: 6 }, (_, i) => {
                  const ch = code[i];
                  const active = i === Math.min(code.length, 5) && focus;
                  return (
                    <View key={i} style={{
                      flex: 1, height: 58, borderRadius: 16, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center',
                      borderColor: active ? c.brand : ch ? c.ink : c.line, backgroundColor: c.surface,
                    }}>
                      <Txt f="mono" s={22} lh={1.2}>{ch ?? ''}</Txt>
                    </View>
                  );
                })}
              </Pressable>
              <TextInput
                ref={codeRef}
                testID="otp-input"
                value={code}
                onChangeText={t => setCode(t.replace(/\D/g, '').slice(0, 6))}
                keyboardType="number-pad"
                autoComplete="one-time-code"
                textContentType="oneTimeCode"
                maxLength={6}
                onFocus={() => setFocus(true)}
                onBlur={() => setFocus(false)}
                onSubmitEditing={() => code.length === 6 && verify()}
                style={{ position: 'absolute', opacity: 0, width: 1, height: 1 }}
              />
            </Rise>
            {req.devCode ? (
              <View style={{ marginTop: 12, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4, paddingHorizontal: 10, borderRadius: 8, backgroundColor: c.surface2 }}>
                <Txt s={12} w={600} color={c.muted}>Dev code:</Txt>
                <Txt f="mono" s={12} color={c.muted}>{req.devCode}</Txt>
              </View>
            ) : null}
          </View>
        )}
        {err ? <Txt s={13} w={500} color={c.danger} style={{ marginTop: 12 }} accessibilityRole="alert">{err}</Txt> : null}
      </Pad>
    </FlowScreen>
  );
}
