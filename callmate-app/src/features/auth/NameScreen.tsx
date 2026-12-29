/**
 * New users only: the name the assistant uses when it introduces itself ("Hi, I'm Kavya, <name>'s AI
 * assistant…"). Not in the prototype; same visual language as sign-in.
 */
import { useState } from 'react';
import { TextInput, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { assistantNameOf } from '@callmate/shared';
import { Rise } from '@/components/Rise';
import { Txt } from '@/components/Txt';
import { Btn } from '@/components/ui';
import { FlowScreen, H1, Lead, Pad } from '@/components/layout';
import { useNav } from '@/nav/NavContext';
import { useTheme } from '@/theme';
import { familyFor, isWeb, webStack } from '@/theme/fonts';
import { errorText } from '@/lib/api/client';
import { qk, updateProfile, useMe } from '@/lib/api/queries';

/** What the API calls an account until the user names it. */
export const DEFAULT_DISPLAY_NAME = 'Callmate user';

export function NameStep({ assistant, onSubmit, busy, error }: {
  assistant: string; onSubmit: (name: string) => void; busy?: boolean; error?: string | null;
}) {
  const { c } = useTheme();
  const [name, setName] = useState('');
  const [focus, setFocus] = useState(false);
  const ok = name.trim().length > 0;
  return (
    <FlowScreen
      // Signed in already, so there's nowhere to go back to; keep the header's height for alignment.
      header={<View style={{ height: 46, marginTop: 4 }} />}
      footer={<Btn lg testID="name-next" label={busy ? 'Saving…' : 'Continue'} disabled={!ok || busy} onPress={() => onSubmit(name.trim())} />}
    >
      <Pad>
        <H1>{`What should ${assistant} call you?`}</H1>
        <Lead>{`${assistant} says your name when it introduces itself on calls it makes for you.`}</Lead>
        <Rise i={1}>
          <TextInput
            testID="name-input"
            value={name}
            onChangeText={t => setName(t.slice(0, 60))}
            autoFocus
            autoComplete="name"
            textContentType="givenName"
            autoCapitalize="words"
            placeholder="Your name"
            placeholderTextColor={c.muted}
            underlineColorAndroid="transparent"
            accessibilityLabel="Your name"
            returnKeyType="next"
            onFocus={() => setFocus(true)}
            onBlur={() => setFocus(false)}
            onSubmitEditing={() => { if (ok && !busy) onSubmit(name.trim()); }}
            style={{
              marginTop: 20, height: 56, borderRadius: 18, borderWidth: 1.5, borderColor: focus ? c.brand : c.line,
              backgroundColor: c.surface, paddingHorizontal: 16, fontSize: 17, color: c.ink,
              fontFamily: isWeb ? webStack('body', 500) : familyFor('body', 500), outlineStyle: 'none',
            } as object}
          />
        </Rise>
        {error ? <Txt s={13} w={500} color={c.danger} style={{ marginTop: 12 }} accessibilityRole="alert">{error}</Txt> : null}
      </Pad>
    </FlowScreen>
  );
}

export function NameScreen() {
  const nav = useNav();
  const qc = useQueryClient();
  const me = useMe();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <NameStep
      assistant={assistantNameOf(me.data?.settings)}
      busy={busy}
      error={err}
      onSubmit={async displayName => {
        setBusy(true); setErr(null);
        try {
          qc.setQueryData(qk.me, await updateProfile({ displayName }));
          qc.invalidateQueries({ queryKey: ['opening'] });
          nav.go('lang', {}, { replace: true });
        } catch (e) { setErr(errorText(e)); setBusy(false); }
      }}
    />
  );
}
