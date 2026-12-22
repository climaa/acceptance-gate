'use client';

import { useEffect } from 'react';

import { logger } from '@gate/logger';
import { Button, EmptyState, Text } from '@gate/ui';

import { ERROR_ACTION, ERROR_NOTE, SITE_TITLE } from '@/lib/site.ts';
import { applyStoredTheme } from './theme';
import './globals.css';

/**
 * A throw in the root layout, which `app/error.tsx` renders inside and so cannot
 * catch. This file replaces that layout, so the document and `globals.css` are
 * restated, and the theme is applied on mount because the layout's inline script
 * never runs here: apps/manual/app/global-error.tsx has the long form.
 *
 * The look a served checkout brings (`app/look.ts`) is not restated: it is read
 * off disk on the server, and this is a Client Component. A census serving
 * another repository shows this one screen in the design system's own look.
 */
export default function GlobalError({
  error,
  retry,
}: {
  error: Error;
  retry: () => void;
}) {
  useEffect(applyStoredTheme, []);
  useEffect(() => {
    logger.error(error);
  }, [error]);

  return (
    <html lang="en">
      <head>
        <title>{SITE_TITLE}</title>
      </head>
      <body>
        <main className="census-main">
          <Text variant="heading-1" className="census-title">
            {SITE_TITLE}
          </Text>
          <EmptyState
            message={ERROR_NOTE}
            action={<Button onClick={retry}>{ERROR_ACTION}</Button>}
          />
        </main>
      </body>
    </html>
  );
}
