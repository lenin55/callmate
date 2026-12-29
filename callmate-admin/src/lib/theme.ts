import { cssVars, dark, light, shadow, type ColorScheme } from '@callmate/shared';

/** Tokens the shared `cssVars` doesn't carry but the prototype's :root does. */
function extraVars(c: ColorScheme, mode: 'light' | 'dark'): Record<string, string> {
  return {
    '--av-l': `${c.avL}%`, '--av-tl': `${c.avTl}%`, '--av-s': `${c.avS}%`,
    '--shadow': shadow[mode],
    '--shadow-lg': mode === 'light'
      ? '0 40px 90px rgba(14,32,30,.25),0 10px 24px rgba(14,32,30,.12)'
      : '0 40px 90px rgba(0,0,0,.6),0 10px 24px rgba(0,0,0,.4)',
    '--ease': 'cubic-bezier(.22,.8,.24,1)', '--spring': 'cubic-bezier(.34,1.45,.5,1)',
  };
}

const block = (vars: Record<string, string>) => Object.entries(vars).map(([k, v]) => `${k}:${v};`).join('');

/**
 * :root custom properties built from the shared tokens, with the same light/dark switching rules as the
 * prototype (prefers-color-scheme, overridable with data-theme on <html>).
 */
function themeCss(): string {
  const l = block({ ...cssVars(light), ...extraVars(light, 'light') });
  const d = block({ ...cssVars(dark), ...extraVars(dark, 'dark') });
  return `:root{${l}color-scheme:light}`
    + `@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){${d}color-scheme:dark}}`
    + `:root[data-theme="dark"]{${d}color-scheme:dark}`;
}

export function installTheme(doc: Document = document): void {
  const el = doc.createElement('style');
  el.id = 'callmate-tokens';
  el.textContent = themeCss();
  doc.head.prepend(el);
}
