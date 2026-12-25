'use client';

import { useLayoutEffect } from 'react';

import { applyStoredTheme } from '@/lib/theme';

/**
 * The reader's theme, put back on a document React built in the browser.
 *
 * A miss is answered with Next's error document (`<html id="__next_error__">`),
 * which is not hydrated but rendered again from the root. The `<html>` the
 * layout renders replaces the one its inline script had marked, so a reader in
 * dark got the 404 dark, then light. `suppressHydrationWarning` does not help:
 * nothing is hydrated. A layout effect, so the mark is back before the paint.
 */
export function StoredTheme() {
  useLayoutEffect(applyStoredTheme, []);
  return null;
}
