import { LoadSkiaWeb } from '@shopify/react-native-skia/lib/module/web';

/** CanvasKit (Skia for web) is a wasm module served from /canvaskit.wasm (copied into public/ by `pnpm web`). */
export const loadSkia = (): Promise<void> => LoadSkiaWeb({ locateFile: (file: string) => `/${file}` });
