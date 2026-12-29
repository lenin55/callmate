/**
 * Callmate-styled microphone permission rationale & permanently-denied settings dialogs.
 * Shown before triggering the raw OS / Expo Go audio-recording permission alert.
 */
import { useCallback } from 'react';
import { Linking, View } from 'react-native';
import { Icon, Logo } from '@/components/Icon';
import { Txt } from '@/components/Txt';
import { Btn } from '@/components/ui';
import { useLayer } from '@/layer/LayerContext';
import { useTheme } from '@/theme';

export function useMicPermission() {
  const layer = useLayer();
  const { c } = useTheme();

  const confirmPermission = useCallback(() => new Promise<boolean>(resolve => {
    let settled = false;
    const finish = (ok: boolean, close?: () => void) => {
      if (settled) return;
      settled = true;
      close?.();
      resolve(ok);
    };
    layer.openSheet(close => (
      <View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Logo size={34} />
          <View style={{ width: 34, height: 34, borderRadius: 12, backgroundColor: c.brandSoft, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="mic" size={18} color={c.brandText} />
          </View>
        </View>
        <View style={{ marginTop: 14 }}>
          <Txt f="display" w={600} s={19} lh={1.3}>Allow Callmate to use your microphone?</Txt>
        </View>
        <Txt s={14} lh={1.45} color={c.muted} style={{ marginTop: 8 }}>
          Used only when you tap Speak to dictate call instructions or talk during a live test call.
        </Txt>
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 4, marginTop: 16 }}>
          <Btn kind="link" label="Not now" testID="mic-perm-cancel" onPress={() => finish(false, close)} />
          <Btn kind="link" label="Allow mic" testID="mic-perm-allow" onPress={() => finish(true, close)} />
        </View>
      </View>
    ), { dialog: true, onClose: () => finish(false) });
  }), [layer, c]);

  const onPermissionDenied = useCallback(() => {
    layer.openSheet(close => (
      <View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Logo size={34} />
          <View style={{ width: 34, height: 34, borderRadius: 12, backgroundColor: c.dangerSoft, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="mic" size={18} color={c.danger} />
          </View>
        </View>
        <View style={{ marginTop: 14 }}>
          <Txt f="display" w={600} s={19} lh={1.3}>Microphone access is off</Txt>
        </View>
        <Txt s={14} lh={1.45} color={c.muted} style={{ marginTop: 8 }}>
          Enable Microphone in your device settings so Callmate can hear your voice instructions.
        </Txt>
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 4, marginTop: 16 }}>
          <Btn kind="link" label="Not now" onPress={close} />
          <Btn kind="link" label="Open settings" testID="mic-perm-settings" onPress={() => { close(); void Linking.openSettings(); }} />
        </View>
      </View>
    ), { dialog: true });
  }, [layer, c]);

  return { confirmPermission, onPermissionDenied };
}
