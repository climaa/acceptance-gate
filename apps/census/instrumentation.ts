import { reportsToBugsink } from '@gate/next-kit/instrumentation';

/** Server realm: where `logger.error` starts reaching Bugsink, when `BUGSINK_DSN` is
 *  set. `instrumentation-client.ts` is the browser's half. The runtime is asked here and
 *  not in the kit, and as a ternary, so that the edge build drops the SDK. */
export const register = reportsToBugsink(
  process.env.NEXT_RUNTIME === 'edge' ? false : () => import('@sentry/node'),
);
