import { afterEach, describe, expect, it, vi } from 'vitest';

import { createLogger, logger, type Reporter } from './index';
import {
  createBugsinkReporter,
  installBugsink,
  scrubRequest,
  toReport,
  type EventFilter,
  type Tracker,
  type TrackerEvent,
  type TrackerOptions,
} from './bugsink';

/**
 * The half of the Bugsink wiring that runs everywhere. The SDK itself is an
 * injected `load()` thunk, so nothing here reaches a network, a DSN or
 * `@sentry/*` — the apps name those, this file pins what the adapter does with
 * them.
 */

const REPORTER_KEY = Symbol.for('@gate/logger.reporter');

/** The three calls the adapter makes, recorded rather than performed. */
const fakeTracker = (overrides: Partial<Tracker> = {}) => ({
  init: vi.fn(),
  captureException: vi.fn(),
  flush: vi.fn(() => Promise.resolve(true)),
  ...overrides,
});

const DSN = 'https://key@bugsink.example.com/1';

/** The options the SDK was started with, given what the app passed. */
const initOptions = async (
  filters: Pick<TrackerOptions, 'beforeBreadcrumb'> & { beforeSend?: EventFilter },
): Promise<TrackerOptions> => {
  const init = vi.fn<Tracker['init']>();
  await installBugsink({
    dsn: DSN,
    load: () => Promise.resolve(fakeTracker({ init })),
    install: vi.fn(),
    ...filters,
  });
  return init.mock.calls[0]![0];
};

afterEach(() => {
  vi.restoreAllMocks();
  delete (globalThis as { [key: symbol]: Reporter | undefined })[REPORTER_KEY];
});

describe('toReport', () => {
  // The whole reason logger.error takes positional args: the Error is in there
  // somewhere, and it is the only argument carrying a stack.
  it('passes a forwarded Error through, keeping the rest as context', () => {
    // Arrange
    const failure = new Error('boom');

    // Act
    const report = toReport(['capture set missing', failure, { setId: 'home' }]);

    // Assert
    expect(report.error).toBe(failure);
    expect(report.extra).toEqual(['capture set missing', { setId: 'home' }]);
  });

  // captureMessage would lose the stack, so a string is wrapped instead.
  it('wraps a plain-string report in an Error', () => {
    // Arrange & Act
    const report = toReport(['nothing to compare']);

    // Assert
    expect(report.error).toBeInstanceOf(Error);
    expect(report.error.message).toBe('nothing to compare');
    expect(report.extra).toEqual([]);
  });

  it('takes the first Error when several are forwarded', () => {
    // Arrange
    const first = new Error('first');
    const second = new Error('second');

    // Act
    const report = toReport([first, second]);

    // Assert
    expect(report.error).toBe(first);
    expect(report.extra).toEqual([second]);
  });

  it('reads a message off a non-string, non-Error first argument', () => {
    // Arrange & Act
    const report = toReport([{ code: 'ENOENT' }, 'trailing']);

    // Assert
    expect(report.error.message).toBe('{"code":"ENOENT"}');
    expect(report.extra).toEqual(['trailing']);
  });

  it('falls back to a plain string for a value JSON cannot write', () => {
    // Arrange
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;

    // Act
    const report = toReport([cyclic]);

    // Assert
    expect(report.error.message).toBe('[object Object]');
  });

  // JSON.stringify answers undefined here rather than a string.
  it('names an undefined first argument', () => {
    // Arrange & Act
    const report = toReport([undefined]);

    // Assert
    expect(report.error.message).toBe('undefined');
  });

  it('still produces an Error when nothing was forwarded at all', () => {
    // Arrange & Act
    const report = toReport([]);

    // Assert
    expect(report.error).toBeInstanceOf(Error);
    expect(report.error.message).toMatch(/no arguments/);
  });
});

describe('createBugsinkReporter', () => {
  it('captures the recovered Error with the remaining arguments as context', () => {
    // Arrange
    const tracker = fakeTracker();
    const failure = new Error('boom');

    // Act
    createBugsinkReporter(tracker)('while promoting', failure);

    // Assert
    expect(tracker.captureException).toHaveBeenCalledWith(failure, {
      extra: { arguments: ['while promoting'] },
    });
  });

  // Serverless freezes the moment the response is written, and the reporter is
  // synchronous, so the send is started rather than awaited.
  it('starts a flush after capturing', () => {
    // Arrange
    const tracker = fakeTracker();

    // Act
    createBugsinkReporter(tracker)(new Error('boom'));

    // Assert
    expect(tracker.flush).toHaveBeenCalledTimes(1);
  });

  // A reporter that throws turns a logged error into an unhandled one.
  it('does not throw when the tracker does', () => {
    // Arrange
    const tracker = fakeTracker({
      captureException: vi.fn(() => {
        throw new Error('transport down');
      }),
    });

    // Act & Assert
    expect(() => createBugsinkReporter(tracker)('boom')).not.toThrow();
  });

  // No prototype means no toString, so String() throws on it as JSON does.
  it('still captures a value that neither JSON nor String can write', () => {
    // Arrange
    const tracker = fakeTracker();
    const bare: Record<string, unknown> = Object.create(null);
    bare.self = bare;

    // Act
    createBugsinkReporter(tracker)(bare);

    // Assert
    expect(tracker.captureException).toHaveBeenCalledWith(
      expect.objectContaining({ message: '[object Object]' }),
      undefined,
    );
  });

  // A revoked proxy throws on any look at it, `instanceof` included.
  it('does not throw when an argument cannot even be inspected', () => {
    // Arrange
    const { proxy, revoke } = Proxy.revocable({}, {});
    revoke();

    // Act & Assert
    expect(() => createBugsinkReporter(fakeTracker())(proxy)).not.toThrow();
  });

  it('does not throw, or leave a rejection unhandled, when the flush fails', () => {
    // Arrange
    const tracker = fakeTracker({ flush: vi.fn(() => Promise.reject(new Error('no'))) });

    // Act & Assert
    expect(() => createBugsinkReporter(tracker)('boom')).not.toThrow();
  });
});

describe('scrubRequest', () => {
  // A server SDK attaches the incoming request to an event, and its body is where
  // what a visitor typed travels.
  it('keeps the address and method of the request, and nothing else', () => {
    // Arrange
    const event = {
      message: 'save failed',
      request: {
        url: 'https://app.example.com/cases',
        method: 'POST',
        data: '{"alias":"sentinel"}',
        cookies: { session: 'sentinel' },
        headers: { cookie: 'session=sentinel' },
        query_string: 'alias=sentinel',
      },
    };

    // Act
    const sent = scrubRequest(event);

    // Assert
    expect(sent).toEqual({
      message: 'save failed',
      request: { url: 'https://app.example.com/cases', method: 'POST' },
    });
  });

  // In the browser the address is the page's own, query and fragment included.
  it.each(['?alias=sentinel', '#sentinel', '?a=1#sentinel'])(
    'cuts %s off the address',
    (tail) => {
      // Arrange
      const event: TrackerEvent = {
        request: { url: `https://app.example.com/x${tail}` },
      };

      // Act
      const sent = scrubRequest(event);

      // Assert
      expect(sent).toEqual({ request: { url: 'https://app.example.com/x' } });
    },
  );

  it('passes an event with no request through unchanged', () => {
    // Arrange
    const event: TrackerEvent = { message: 'boom' };

    // Act
    const sent = scrubRequest(event);

    // Assert
    expect(sent).toBe(event);
  });
});

describe('installBugsink', () => {
  // The case every local run, every CI job and every sandbox takes.
  it('loads no SDK and installs no reporter when the DSN is unset', async () => {
    // Arrange
    const load = vi.fn();
    const install = vi.fn();

    // Act
    const installed = await installBugsink({ dsn: undefined, load, install });

    // Assert
    expect(installed).toBe(false);
    expect(load).not.toHaveBeenCalled();
    expect(install).not.toHaveBeenCalled();
  });

  it('treats a blank DSN as no DSN', async () => {
    // Arrange
    const load = vi.fn();

    // Act
    const installed = await installBugsink({ dsn: '   ', load, install: vi.fn() });

    // Assert
    expect(installed).toBe(false);
    expect(load).not.toHaveBeenCalled();
  });

  // Bugsink does not support traces, and this adds no replay or profiling.
  it('initialises the SDK with the DSN, no tracing and nothing personal', async () => {
    // Arrange
    const tracker = fakeTracker();

    // Act
    const installed = await installBugsink({
      dsn: DSN,
      load: () => Promise.resolve(tracker),
      environment: 'production',
      install: vi.fn(),
    });

    // Assert
    expect(installed).toBe(true);
    expect(tracker.init).toHaveBeenCalledWith({
      dsn: DSN,
      tracesSampleRate: 0,
      environment: 'production',
      dataCollection: {
        userInfo: false,
        cookies: false,
        httpHeaders: false,
        httpBodies: [],
        urlQueryParams: false,
      },
      beforeSend: expect.any(Function),
      beforeBreadcrumb: undefined,
    });
  });

  it('scrubs the request of an app that brings no filter', async () => {
    // Arrange
    const { beforeSend } = await initOptions({});

    // Act
    const sent = beforeSend({ request: { url: 'https://app.example.com/x?a=1' } });

    // Assert
    expect(sent).toEqual({ request: { url: 'https://app.example.com/x' } });
  });

  it('scrubs the request before an app’s filter sees the event', async () => {
    // Arrange
    const seen: TrackerEvent[] = [];
    const { beforeSend } = await initOptions({
      beforeSend: (event) => {
        seen.push(event);
        return { ...event, message: 'filtered' };
      },
    });

    // Act
    const sent = beforeSend({ request: { url: 'https://app.example.com/x?a=1' } });

    // Assert
    expect(seen).toEqual([{ request: { url: 'https://app.example.com/x' } }]);
    expect(sent).toMatchObject({ message: 'filtered' });
  });

  it('lets an app’s filter drop the event', async () => {
    // Arrange
    const { beforeSend } = await initOptions({ beforeSend: () => null });

    // Act
    const sent = beforeSend({ message: 'boom' });

    // Assert
    expect(sent).toBeNull();
  });

  it('hands an app’s breadcrumb filter to the SDK unchanged', async () => {
    // Arrange
    const beforeBreadcrumb = () => null;

    // Act
    const options = await initOptions({ beforeBreadcrumb });

    // Assert
    expect(options.beforeBreadcrumb).toBe(beforeBreadcrumb);
  });

  it('installs into the real reporter slot, so logger.error reaches the tracker', async () => {
    // Arrange
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const tracker = fakeTracker();
    await installBugsink({ dsn: DSN, load: () => Promise.resolve(tracker) });

    // Act
    logger.error('boom');

    // Assert
    expect(tracker.captureException).toHaveBeenCalledTimes(1);
  });

  // The browser's load is still in flight while React hydrates, which is when a
  // boundary reports a page that failed on arrival.
  it('delivers what was logged while the SDK was loading, once and in order', async () => {
    // Arrange
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const tracker = fakeTracker();
    const first = new Error('first');
    const second = new Error('second');
    let arrive: (sdk: Tracker) => void = () => {};
    const installing = installBugsink({
      dsn: DSN,
      load: () => new Promise<Tracker>((resolve) => (arrive = resolve)),
    });
    logger.error(first);
    logger.error(second);

    // Act
    arrive(tracker);
    await installing;

    // Assert
    expect(
      vi.mocked(tracker.captureException).mock.calls.map(([error]) => error),
    ).toEqual([first, second]);
  });

  it('reports rather than throws when the SDK cannot be loaded', async () => {
    // Arrange
    const printed = vi.spyOn(console, 'error').mockImplementation(() => {});

    // Act
    const installed = await installBugsink({
      dsn: DSN,
      load: () => Promise.reject(new Error('module not found')),
    });

    // Assert
    expect(installed).toBe(false);
    expect(printed).toHaveBeenCalledWith(
      'bugsink reporter not installed',
      expect.any(Error),
    );
  });

  // Otherwise every later error would be held for the life of the page.
  it('stops holding reports', async () => {
    // Arrange
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const install = vi.fn();

    // Act
    await installBugsink({
      dsn: DSN,
      load: () => Promise.reject(new Error('module not found')),
      install,
    });

    // Assert
    const [holding, dropping] = install.mock.calls.map(([reporter]) => reporter);
    expect(install).toHaveBeenCalledTimes(2);
    expect(dropping).not.toBe(holding);
  });
});

describe('the adapter under a development logger', () => {
  // The reporter runs before the console does; neither may stand in for the other.
  it('prints exactly once and captures exactly once', () => {
    // Arrange
    const printed = vi.spyOn(console, 'error').mockImplementation(() => {});
    const tracker = fakeTracker();
    const log = createLogger(createBugsinkReporter(tracker), 'development');

    // Act
    log.error('boom');

    // Assert
    expect(printed).toHaveBeenCalledTimes(1);
    expect(tracker.captureException).toHaveBeenCalledTimes(1);
  });
});
