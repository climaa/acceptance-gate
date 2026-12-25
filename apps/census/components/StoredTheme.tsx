'use client';

import { useLayoutEffect } from 'react';

import { applyStoredTheme } from '@/app/theme';

/**
 * The reader's stored theme, put back on a document React built in the browser.
 * A miss is answered with Next's error document (`<html id="__next_error__">`),
 * which is not hydrated but rendered again from the root: the layout's `<html>`
 * replaces the one its inline script had marked, and a reader in dark got the
 * page dark, then light. A layout effect, so the mark is back before the paint.
 */
export function StoredTheme() {
  useLayoutEffect(applyStoredTheme, []);
  return null;
}
