import { applyTheme, THEME_STORAGE_KEY, type Theme } from '@gate/ui';

/** The key as a JS literal: this script is text until the browser parses it. */
const KEY = JSON.stringify(THEME_STORAGE_KEY);

/**
 * The reader's stored theme, re-applied in `<head>` before the first paint, so a
 * reader who chose dark does not get a light page on every reload. apps/manual's
 * script, for apps/manual's reasons: `[data-theme]` is the only switch and
 * `prefers-color-scheme` is never read; `localStorage` throws in private mode,
 * and an uncaught throw in `<head>` stops the parser, hence the empty `catch`.
 */
export const THEME_SCRIPT =
  `try{if(localStorage.getItem(${KEY})==='dark')` +
  `document.documentElement.dataset.theme='dark'}catch(e){}`;

/**
 * `THEME_SCRIPT`'s rule as code, for `app/global-error.tsx` and a miss
 * (`components/StoredTheme.tsx`): React builds those documents instead of
 * parsing them, so the script's mark is not on them.
 * `__tests__/theme.test.ts` holds the two to the same answers.
 */
export function resolveTheme(): Theme {
  try {
    return localStorage.getItem(THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

/** The theme a document React built rather than parsed has to be given. */
export function applyStoredTheme(): void {
  applyTheme(resolveTheme());
}

/**
 * The inline script's one act, as code: mark the document dark, or leave it.
 * Never unmarks, as the script never does, so a document whose theme something
 * else chose (a story's, in Storybook) keeps it when nothing is stored.
 */
export function markStoredTheme(): void {
  if (resolveTheme() === 'dark') applyTheme('dark');
}
