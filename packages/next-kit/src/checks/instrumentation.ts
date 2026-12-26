import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { Reporter } from '@gate/logger';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const REPORTER_KEY = Symbol.for('@gate/logger.reporter');
type ReporterSlot = { [key: symbol]: Reporter | undefined };
const installedReporter = () => (globalThis as ReporterSlot)[REPORTER_KEY];

const DSN = 'https://key@bugsink.example.com/1';

const sdk = () => ({
  init: vi.fn(),
  captureException: vi.fn(),
  flush: vi.fn(() => Promise.resolve(true)),
});

/** What an app hands over: its two halves, and the two SDKs its suite mocks. */
export type InstrumentationUnderTest = {
  /** The app's folder, holding `next.config.mjs` and both instrumentation files. */
  root: string;
  /**
   * The objects the app's suite hands `vi.mock` for `@sentry/node` and
   * `@sentry/browser`: only the app can mock them, since it is the app that resolves
   * them. They start empty and are filled here before each case, in place, because they
   * ARE the mocked module namespaces.
   */
  sdks: { node: object; browser: object };
  server: () => Promise<{ register: (dsn?: string) => Promise<void> }>;
  browser: () => Promise<unknown>;
};

const checkServer = ({
  sdks,
  server,
}: Pick<InstrumentationUnderTest, 'sdks' | 'server'>) => {
  describe('the server realm', () => {
    // The configuration every check in the repository runs under.
    it('initialises nothing when no DSN is set', async () => {
      // Arrange
      const { register } = await server();

      // Act
      await register(undefined);

      // Assert
      expect(sdks.node).toHaveProperty('init.mock.calls', []);
      expect(installedReporter()).toBeUndefined();
    });

    it('points the Node SDK at the DSN, with tracing off', async () => {
      // Arrange
      vi.stubEnv('VERCEL_ENV', 'production');
      const { register } = await server();

      // Act
      await register(DSN);

      // Assert
      expect(sdks.node).toHaveProperty('init.mock.calls', [
        [
          expect.objectContaining({
            dsn: DSN,
            tracesSampleRate: 0,
            environment: 'production',
          }),
        ],
      ]);
      expect(installedReporter()).toBeInstanceOf(Function);
    });

    // `register()` runs once per runtime, and @sentry/node is a Node SDK.
    it('stays out of the edge runtime even with a DSN', async () => {
      // Arrange
      vi.stubEnv('NEXT_RUNTIME', 'edge');
      const { register } = await server();

      // Act
      await register(DSN);

      // Assert
      expect(sdks.node).toHaveProperty('init.mock.calls', []);
      expect(installedReporter()).toBeUndefined();
    });
  });
};

const checkBrowser = ({
  sdks,
  browser,
}: Pick<InstrumentationUnderTest, 'sdks' | 'browser'>) => {
  describe('the browser realm', () => {
    it('initialises nothing when no DSN is set', async () => {
      // Arrange
      vi.stubEnv('NEXT_PUBLIC_BUGSINK_DSN', undefined);

      // Act
      await browser();

      // Assert
      expect(sdks.browser).toHaveProperty('init.mock.calls', []);
      expect(installedReporter()).toBeUndefined();
    });

    // Imported rather than called: the module has no exports, on purpose.
    it('points the browser SDK at the public DSN', async () => {
      // Arrange
      vi.stubEnv('NEXT_PUBLIC_BUGSINK_DSN', DSN);

      // Act
      await browser();

      // Assert
      await vi.waitFor(() =>
        expect(sdks.browser).toHaveProperty('init.mock.calls', [
          [
            expect.objectContaining({
              dsn: DSN,
              tracesSampleRate: 0,
              environment: undefined,
            }),
          ],
        ]),
      );
      expect(installedReporter()).toBeInstanceOf(Function);
    });
  });
};

/**
 * The bundle-shaped half, guarded structurally because no mock can see it: each case
 * passes every other suite, every typecheck and the build, and fails only as an SDK in a
 * bundle that never runs it, 438 KB of it downloaded by every reader.
 */
const checkBundle = ({ root }: Pick<InstrumentationUnderTest, 'root'>) => {
  const appFile = (name: string) => readFileSync(join(root, name), 'utf8');

  describe('keeping an SDK out of a bundle that never runs it', () => {
    // Asked in the kit, or written with `&&`, the import stays reachable and the edge
    // bundle carries the Node SDK whole: 664 KB against 11.
    it('asks for the runtime where the Node SDK is imported', () => {
      // Arrange & Act
      const source = appFile('instrumentation.ts');

      // Assert
      expect(source).toMatch(
        /process\.env\.NEXT_RUNTIME === 'edge'\s*\?\s*false\s*:\s*\(\) => import\('@sentry\/node'\)/,
      );
    });

    // Next inlines a `NEXT_PUBLIC_*` read only when the variable EXISTS. An unset one
    // stays a live `process.env` lookup, so the DSN guard stays a runtime branch and
    // nothing can be eliminated, and Turbopack chunks @sentry/browser TOGETHER with the
    // module importing it: every page pays for the whole SDK.
    it('normalises the public DSN to a defined value at build time', () => {
      // Arrange & Act
      const config = appFile('next.config.mjs');

      // Assert
      expect(config).toMatch(
        /NEXT_PUBLIC_BUGSINK_DSN: process\.env\.NEXT_PUBLIC_BUGSINK_DSN \?\? '',/,
      );
    });

    // An export keeps the dynamic import reachable from outside, and the dead branch
    // stops being dead.
    it('exports nothing from instrumentation-client.ts', () => {
      // Arrange & Act
      const source = appFile('instrumentation-client.ts');

      // Assert
      expect(source).not.toMatch(/^export\b/m);
    });
  });
};

/**
 * Where an app's `logger.error` goes. Both realms wire the same adapter, and both are
 * gated on a DSN that no local run, no CI job and no sandbox sets, so the case that
 * matters most is the empty one: nothing loaded, nothing installed, nothing changed.
 */
export const checkInstrumentation = (app: InstrumentationUnderTest) => {
  beforeEach(() => {
    Object.assign(app.sdks.node, sdk());
    Object.assign(app.sdks.browser, sdk());
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    delete (globalThis as ReporterSlot)[REPORTER_KEY];
  });

  checkServer(app);
  checkBrowser(app);
  checkBundle(app);
};
