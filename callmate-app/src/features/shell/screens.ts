import type { ScreenDef, ScreenId } from '@/nav/types';
import { WelcomeScreen } from '@/features/welcome/WelcomeScreen';
import { SignInScreen } from '@/features/auth/SignInScreen';
import { NameScreen } from '@/features/auth/NameScreen';
import { LanguagesScreen } from '@/features/onboarding/LanguagesScreen';
import { VoiceScreen } from '@/features/onboarding/VoiceScreen';
import { PermissionsScreen } from '@/features/onboarding/PermissionsScreen';
import { ReadyScreen } from '@/features/onboarding/ReadyScreen';
import { HomeScreen } from '@/features/home/HomeScreen';
import { CallsScreen } from '@/features/calls/CallsScreen';
import { CallDetailScreen } from '@/features/detail/CallDetailScreen';
import { SpamScreen } from '@/features/spam/SpamScreen';
import { YouScreen } from '@/features/you/YouScreen';
import { UpgradeScreen } from '@/features/upgrade/UpgradeScreen';
import { NewCallScreen } from '@/features/newcall/NewCallScreen';
import { LiveScreen } from '@/features/live/LiveScreen';
import { IncomingScreen } from '@/features/screening/IncomingScreen';
import { SpamCallScreen } from '@/features/screening/SpamCallScreen';
import { ActionHubScreen } from '@/features/actionhub/ActionHubScreen';
import { ContactDetailScreen } from '@/features/contacts/ContactDetailScreen';
import { BusinessFeedScreen } from '@/features/business/BusinessFeedScreen';

/** The prototype's SCREENS table: which are tabs, which are dark, where Back goes. */
export const SCREENS: Record<ScreenId, ScreenDef> = {
  welcome: { component: WelcomeScreen, dark: true, title: 'Welcome' },
  signin: { component: SignInScreen, parent: 'welcome', title: 'Sign in' },
  name: { component: NameScreen, parent: 'welcome', title: 'Your name' },
  lang: { component: LanguagesScreen, parent: 'welcome', title: 'Languages' },
  voice: { component: VoiceScreen, parent: 'lang', title: 'Assistant voice' },
  perm: { component: PermissionsScreen, parent: 'voice', title: 'Permissions & consent' },
  ready: { component: ReadyScreen, parent: 'perm', title: 'All set' },
  home: { component: HomeScreen, tab: true, title: 'Home' },
  calls: { component: CallsScreen, tab: true, title: 'Calls' },
  detail: { component: CallDetailScreen, parent: 'calls', title: 'Call summary' },
  blocked: { component: SpamScreen, tab: true, title: 'Spam shield' },
  you: { component: YouScreen, tab: true, title: 'You & privacy' },
  upgrade: { component: UpgradeScreen, dark: true, parent: 'you', backT: 'down', title: 'Callmate Gold & Plans' },
  newcall: { component: NewCallScreen, parent: 'home', backT: 'down', title: 'New call' },
  live: { component: LiveScreen, dark: true, parent: 'home', title: 'Live AI call' },
  incoming: { component: IncomingScreen, dark: true, parent: 'home', title: 'Call screening' },
  spam: { component: SpamCallScreen, dark: true, parent: 'blocked', title: 'Spam call' },
  actionhub: { component: ActionHubScreen, parent: 'home', title: 'Action Hub' },
  contact: { component: ContactDetailScreen, parent: 'calls', title: 'Contact' },
  business: { component: BusinessFeedScreen, parent: 'home', title: 'My Business Feed' },
};
