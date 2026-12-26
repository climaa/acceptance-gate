import { installBugsink, type Tracker } from '@gate/logger/bugsink';

/**
 * An app's `register`, the server half of its error reporting. Next calls it once per
 * runtime before anything else runs, which is the only place a reporter can be
 * installed early enough to catch the first request.
 *
 * The app hands in the SDK's import, so the SDK stays a dependency of the app that
 * ships it, or `false` in the edge runtime: `@sentry/node` opens sockets and starts
 * OpenTelemetry, and that runtime has neither. The app decides it, in its own file,
 * because only there does the build drop the import: decided in here, the edge bundle
 * carried 650 KB of an SDK it never ran. Nothing takes its place, since the browser SDK
 * would report from a server as if from a reader.
 * `instrumentation-client.ts` is the browser's half and stays whole in each
 * app: `setReporter` writes to a `globalThis` slot, which unifies Next's server-side
 * module graphs but cannot cross into the browser, and that file must read the public
 * DSN itself for a build without one to drop the SDK.
 *
 * `dsn` is a defaulted parameter rather than an inline read so a suite can name it.
 * Next calls `register()` with no arguments.
 */
export const reportsToBugsink =
  (load: false | (() => Promise<Tracker>)) =>
  async (dsn = process.env.BUGSINK_DSN): Promise<void> => {
    if (!load) return;

    await installBugsink({
      dsn,
      load,
      // Which deployment produced the event. Server-side only: the browser half has no
      // unprefixed env to read, and its own gate is the public DSN, which is set on the
      // production environment and nowhere else.
      environment: process.env.VERCEL_ENV,
    });
  };
