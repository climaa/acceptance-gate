import { checkPageViews } from '@gate/next-kit/checks';
import { createElement, type ReactElement } from 'react';
import { renderToReadableStream } from 'react-dom/server';
import { vi } from 'vitest';

import RootLayout from '@/app/layout';

vi.mock('@gate/next-kit/analytics', async () => {
  const { BEACON_MARK } = await import('@gate/next-kit/checks');
  return { SiteAnalytics: () => BEACON_MARK };
});

// A streaming renderer rather than `renderToStaticMarkup`, for the reason
// app-shell.test.ts gives: the sample badge is an async component behind <Suspense>,
// which the static renderer cannot resolve.
checkPageViews(async () => {
  const stream = await renderToReadableStream(
    createElement(RootLayout, null, null) as ReactElement,
  );
  await stream.allReady;

  return new Response(stream).text();
});
