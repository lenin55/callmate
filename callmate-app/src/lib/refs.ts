import type { ComponentRef } from 'react';
import type { ScrollView, TextInput, View } from 'react-native';

/** Host instance types for refs (RN 0.88 components are functions, so `useRef<View>` no longer types). */
export type ViewRef = ComponentRef<typeof View>;
export type TextInputRef = ComponentRef<typeof TextInput>;
export type ScrollViewRef = ComponentRef<typeof ScrollView>;
