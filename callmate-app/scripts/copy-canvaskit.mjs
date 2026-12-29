// Skia on web needs CanvasKit's wasm next to the page (LoadSkiaWeb fetches /canvaskit.wasm).
import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const src = join(dirname(require.resolve('canvaskit-wasm/package.json')), 'bin', 'full', 'canvaskit.wasm');
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
mkdirSync(out, { recursive: true });
copyFileSync(src, join(out, 'canvaskit.wasm'));
