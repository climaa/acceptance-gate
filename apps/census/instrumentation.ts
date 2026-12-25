import { installBugsink } from '@gate/logger/bugsink';

/**
 * Server realm: where `logger.error` starts reaching Bugsink, when `BUGSINK_DSN`
 * is set. Next calls this once per runtime, before the first request.
 *
 * The blog's wiring, for the blog's reasons: apps/blog/instrumentation.ts says
 * why the browser needs a file of its own, why `dsn` is a parameter and why the
 * edge runtime is declined.
 */
export const register = async (dsn = process.env.BUGSINK_DSN): Promise<void> => {
  if (process.env.NEXT_RUNTIME === 'edge') return;

  await installBugsink({
    dsn,
    load: () => import('@sentry/node'),
    environment: process.env.VERCEL_ENV,
  });
};
