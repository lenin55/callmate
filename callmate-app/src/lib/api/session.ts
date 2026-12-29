/**
 * The auth token. Native: expo-secure-store (Keychain / Android Keystore). Web has no secure store,
 * so the dev web build falls back to localStorage; production ships native only.
 */
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const KEY = 'callmate.session';
let token: string | null = null;
const listeners = new Set<(t: string | null) => void>();

export async function loadToken(): Promise<string | null> {
  try {
    token = Platform.OS === 'web'
      ? globalThis.localStorage?.getItem(KEY) ?? null
      : await SecureStore.getItemAsync(KEY);
  } catch {
    token = null;
  }
  return token;
}

export const getToken = () => token;

export async function setToken(next: string | null): Promise<void> {
  token = next;
  try {
    if (Platform.OS === 'web') {
      if (next) globalThis.localStorage?.setItem(KEY, next); else globalThis.localStorage?.removeItem(KEY);
    } else if (next) {
      await SecureStore.setItemAsync(KEY, next, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK });
    } else {
      await SecureStore.deleteItemAsync(KEY);
    }
  } finally {
    listeners.forEach(l => l(next));
  }
}

export function onTokenChange(fn: (t: string | null) => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** Re-renders when the session token changes (sign in / sign out / 401). */
export function useToken(): string | null {
  return useSyncExternalStore(cb => onTokenChange(cb), getToken, getToken);
}
