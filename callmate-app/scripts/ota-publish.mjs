#!/usr/bin/env node
/**
 * Callmate OTA publish helper (EAS Update).
 *
 * Usage:
 *   node scripts/ota-publish.mjs --channel preview --message "Fix upgrade shimmer"
 *   pnpm ota:preview --message "Fix upgrade shimmer"
 *   pnpm ota:prod --message "v1.0.1 release"
 */
import { execSync, spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);

function flag(name, fallback) {
  const idx = args.indexOf(`--${name}`);
  if (idx !== -1 && args[idx + 1] && !args[idx + 1].startsWith('--')) return args[idx + 1];
  const eq = args.find(a => a.startsWith(`--${name}=`));
  return eq ? eq.split('=').slice(1).join('=') : fallback;
}

const has = name => args.includes(`--${name}`);
const channel = flag('channel', 'preview');
const platform = flag('platform', 'all');
const dryRun = has('dry-run');
const skipChecks = has('skip-checks');

const ALLOWED_CHANNELS = ['development', 'preview', 'production'];
if (!ALLOWED_CHANNELS.includes(channel)) {
  console.error(`Invalid --channel "${channel}". Use one of: ${ALLOWED_CHANNELS.join(', ')}`);
  process.exit(1);
}

let message = flag('message', '');
if (!message) {
  try {
    message = execSync('git log -1 --pretty=%s', { cwd: appDir, encoding: 'utf8' }).trim();
  } catch {
    message = `OTA update (${channel})`;
  }
}

console.log(`\n[Callmate OTA] Channel: ${channel} | Platform: ${platform}`);
console.log(`[Callmate OTA] Message: ${message}\n`);

if (!skipChecks) {
  console.log('[Callmate OTA] Running TypeScript check...');
  const check = spawnSync('pnpm', ['typecheck'], { cwd: appDir, stdio: 'inherit', shell: process.platform === 'win32' });
  if (check.status !== 0) {
    console.error('[Callmate OTA] Typecheck failed. Fix errors or pass --skip-checks.');
    process.exit(check.status ?? 1);
  }
}

const easArgs = [
  'update',
  '--channel', channel,
  '--environment', channel,
  '--platform', platform,
  '--non-interactive',
  '--message', message,
];
if (dryRun) {
  console.log(`[Callmate OTA] Dry run — would run:\n  eas ${easArgs.map(a => JSON.stringify(a)).join(' ')}`);
  process.exit(0);
}

if (channel !== 'development' && !process.env.EXPO_PUBLIC_API_URL) {
  console.error('[Callmate OTA] Set EXPO_PUBLIC_API_URL to your API, or the update would point phones at localhost.');
  process.exit(1);
}

const res = spawnSync('eas', easArgs, {
  cwd: appDir,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});
if (res.status !== 0) {
  console.error('\n[Callmate OTA] Publish failed. Ensure `eas login` and `eas update:configure` have been run.');
  process.exit(res.status ?? 1);
}
