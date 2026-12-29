import { useRef } from 'react';
import { View } from 'react-native';
import { assistantNameOf, LANG } from '@callmate/shared';
import { ReadyRing } from '@/components/DrawPath';
import { Icon, type IconName } from '@/components/Icon';
import { Txt } from '@/components/Txt';
import { Btn, Card } from '@/components/ui';
import { FlowScreen, H1, Lead } from '@/components/layout';
import { Rise } from '@/components/Rise';
import { measureOrigin, useNav } from '@/nav/NavContext';
import { useTheme } from '@/theme';
import { useMe } from '@/lib/api/queries';
import type { ViewRef } from '@/lib/refs';

export function ReadyScreen() {
  const { c, shadow } = useTheme();
  const nav = useNav();
  const me = useMe();
  const btn = useRef<ViewRef>(null);
  const s = me.data?.settings;
  const asst = assistantNameOf(s);
  const items: [IconName, string][] = [
    ['globe', `Speaks ${(s?.languages ?? []).map(l => LANG[l].name).join(', ')}`],
    ['shield', 'Answers unknown callers first'],
    ['lock', 'Says it’s an AI at the start of every call'],
    ['phone', 'Asks you before every call it makes'],
  ];
  return (
    <FlowScreen
      footer={<View ref={btn} collapsable={false}>
        <Btn lg label="Go to Home" testID="ready-go" onPress={async () => nav.go('home', {}, { t: 'reveal', origin: await measureOrigin(btn) })} />
      </View>}
    >
      <View style={{ alignItems: 'center', paddingTop: 36, paddingHorizontal: 24 }}>
        <ReadyRing brand={c.brand} tick={c.ai} />
        <H1 align="center">{asst} is ready</H1>
        <Lead align="center">Here’s what changes from now on.</Lead>
        <Card style={{ marginTop: 22, alignSelf: 'stretch', overflow: 'hidden', boxShadow: shadow }}>
          {items.map(([icon, label], i) => (
            <Rise key={label} i={4 + i} style={{
              flexDirection: 'row', gap: 12, alignItems: 'center', paddingVertical: 14, paddingHorizontal: 16,
              borderBottomWidth: i < items.length - 1 ? 1 : 0, borderBottomColor: c.line,
            }}>
              <Icon name={icon} color={c.brandText} />
              <Txt s={15} style={{ flex: 1 }}>{label}</Txt>
            </Rise>
          ))}
        </Card>
      </View>
    </FlowScreen>
  );
}
