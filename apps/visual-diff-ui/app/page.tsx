import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Skeleton, Stack } from '@gate/ui';
import { ConsoleContents } from '@/components/ConsoleContents';
import { pageMetadata } from '@/lib/share';
import { APP_DESCRIPTION, SITE_TITLE } from '@/lib/site';

/**
 * The console: what this instance has captured, compared and run.
 *
 * Everything below the boundary is request-time work — the data directory is
 * resolved per request (see lib/data.ts), so this is a dynamic hole in an
 * otherwise static shell. The write half — the run panel, the live log and the
 * confirmations — is client-side inside that hole and polls its own endpoints;
 * nothing on this page is cached beyond the readers below.
 */

/** The console's own name and sentence — the words its header and the layout
 *  already say — under its own address, so a shared link to it previews as the
 *  console rather than as the bare host. */
export const metadata: Metadata = pageMetadata({
  path: '/',
  title: { absolute: SITE_TITLE },
  description: APP_DESCRIPTION,
});

export default function ConsolePage() {
  return (
    <Stack gap={6}>
      <Suspense fallback={<Skeleton lines={6} />}>
        <ConsoleContents />
      </Suspense>
    </Stack>
  );
}
