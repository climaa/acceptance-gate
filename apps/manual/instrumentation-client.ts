import { installBugsink } from '@gate/logger/bugsink';

/**
 * Browser realm: where the error boundaries' `logger.error` starts reaching
 * Bugsink, when the build had a public DSN.
 *
 * The bare `process.env` read and the missing export are both load-bearing: with
 * next.config's `env` line they let a build with no DSN drop the SDK.
 * apps/blog/instrumentation-client.ts has the measurement.
 */
if (process.env.NEXT_PUBLIC_BUGSINK_DSN) {
  void installBugsink({
    dsn: process.env.NEXT_PUBLIC_BUGSINK_DSN,
    load: () => import('@sentry/browser'),
  });
}
