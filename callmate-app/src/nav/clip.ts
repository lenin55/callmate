import { Platform } from 'react-native';

/**
 * `overflow: clip` on web: an `overflow: hidden` box can still be scrolled by focus or scrollIntoView,
 * which shifted the whole stage up. Native has no such scrolling, so `hidden` is fine there.
 */
export const CLIP = (Platform.OS === 'web' ? 'clip' : 'hidden') as 'hidden';
