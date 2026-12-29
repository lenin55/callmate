import type { ComponentType } from 'react';
import type { ContactCategory, Screening } from '@callmate/shared';

export type TransitionType = 'push' | 'pop' | 'up' | 'down' | 'reveal' | 'collapse' | 'expand' | 'fade';

/** A point/rect in stage coordinates (the prototype's `local(el)`). */
export interface Origin { x: number; y: number; left: number; top: number; right: number; bottom: number }

export interface ScreenParams {
  /** Onboarding screens reused from You → shows sub-head + Save. */
  fromPrefs?: boolean;
  /** Sign-in: 'new' after Get started, 'returning' for "I already use Callmate". */
  mode?: 'new' | 'returning';
  id?: string;
  fresh?: boolean | string;
  toast?: string;
  toastIcon?: string;
  contactId?: string | null;
  goal?: string;
  dictated?: boolean;
  dictate?: boolean;
  taskId?: string;
  screening?: Screening;
  filter?: 'all' | 'in' | 'out' | 'spam';
  /** Optional initial plan focus when opening the upgrade screen ('individual' | 'pro' | 'business'). */
  focusPlan?: 'starter' | 'individual' | 'pro' | 'business';
  /** Optional playbook title & suggested contact category when launching from a playbook. */
  playbookId?: string;
  playbookTitle?: string;
  suggestedCategory?: ContactCategory | null;
}

export type ScreenId =
  | 'welcome' | 'signin' | 'name' | 'lang' | 'voice' | 'perm' | 'ready'
  | 'home' | 'calls' | 'detail' | 'blocked' | 'you' | 'upgrade'
  | 'newcall' | 'live' | 'incoming' | 'spam'
  | 'actionhub' | 'contact' | 'business';

export interface ScreenDef {
  component: ComponentType<{ params: ScreenParams }>;
  /** Tab screens: floating tab bar visible, reached with `fade`, reset the stack. */
  tab?: boolean;
  /** Always-dark call surfaces (night palette + light status bar). */
  dark?: boolean;
  /** Where Back goes when the stack is empty. */
  parent?: ScreenId;
  /** Back transition (New call slides down). */
  backT?: TransitionType;
  /** Accessibility label (the prototype's NOTES title). */
  title: string;
}

export interface Entry { key: string; id: ScreenId; params: ScreenParams }

export interface GoOpts { t?: TransitionType; origin?: Origin | null; reset?: boolean; replace?: boolean }

export interface Nav {
  go: (id: ScreenId, params?: ScreenParams, o?: GoOpts) => void;
  back: () => void;
  current: Entry;
  /** Size of the stage (the phone screen). */
  size: { width: number; height: number };
}
