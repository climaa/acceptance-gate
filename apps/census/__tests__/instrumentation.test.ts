// Imported explicitly rather than relying on `globals: true` — tsconfig's
// `**/*.ts` include means tsc typechecks this file.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Reporter } from '@gate/logger';

/**
 * Where `logger.error` goes: the same wiring as the blog's, held by the same
 * cases. apps/blog/__tests__/instrumentation.test.ts has the long form of why
 * the SDKs are mocked and why the last block reads files instead of importing
 * them.
 */

const { sdk, nodeSdk, browserSdk } = vi.hoisted(() => {
  const sdk = () => ({
    init: vi.fn(),
    captureException: vi.fn(),
    flush: vi.fn(() => Promise.resolve(true)),
  });
  return { sdk, nodeSdk: sdk(), browserSdk: sdk() };
});

vi.mock('@sentry/node', () => nodeSdk);
vi.mock('@sentry/browser', () => browserSdk);

const REPORTER_KEY = Symbol.for('@gate/logger.reporter');
type ReporterSlot = { [key: symbol]: Reporter | undefined };
const installedReporter = () => (globalThis as ReporterSlot)[REPORTER_KEY];

const DSN = 'https://key@bugsink.example.com/1';

beforeEach(() => {
  Object.assign(nodeSdk, sdk());
  Object.assign(browserSdk, sdk());
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
  delete (globalThis as ReporterSlot)[REPORTER_KEY];
});

describe('the server realm', () => {
  // The configuration every check in this repo runs under.
  it('initialises nothing when no DSN is set', async () => {
    // Arrange
    const { register } = await import('../instrumentation');

    // Act
    await register(undefined);

    // Assert
    expect(nodeSdk.init).not.toHaveBeenCalled();
    expect(installedReporter()).toBeUndefined();
  });

  it('points the Node SDK at the DSN, with tracing off', async () => {
    // Arrange
    vi.stubEnv('VERCEL_ENV', 'production');
    const { register } = await import('../instrumentation');

    // Act
    await register(DSN);

    // Assert
    expect(nodeSdk.init).toHaveBeenCalledWith(
      expect.objectContaining({
        dsn: DSN,
        tracesSampleRate: 0,
        environment: 'production',
      }),
    );
    expect(installedReporter()).toBeInstanceOf(Function);
  });

  // `register()` runs once per runtime, and @sentry/node is a Node SDK.
  it('stays out of the edge runtime even with a DSN', async () => {
    // Arrange
    vi.stubEnv('NEXT_RUNTIME', 'edge');
    const { register } = await import('../instrumentation');

    // Act
    await register(DSN);

    // Assert
    expect(nodeSdk.init).not.toHaveBeenCalled();
    expect(installedReporter()).toBeUndefined();
  });
});

describe('the browser realm', () => {
  // Separate file because the globalThis slot cannot cross the realm boundary.
  it('initialises nothing when no DSN is set', async () => {
    // Arrange
    vi.stubEnv('NEXT_PUBLIC_BUGSINK_DSN', undefined);

    // Act
    await import('../instrumentation-client');

    // Assert
    expect(browserSdk.init).not.toHaveBeenCalled();
    expect(installedReporter()).toBeUndefined();
  });

  // Imported rather than called: the module has no exports, on purpose.
  it('points the browser SDK at the public DSN', async () => {
    // Arrange
    vi.stubEnv('NEXT_PUBLIC_BUGSINK_DSN', DSN);

    // Act
    await import('../instrumentation-client');

    // Assert
    await vi.waitFor(() =>
      expect(browserSdk.init).toHaveBeenCalledWith(
        expect.objectContaining({
          dsn: DSN,
          tracesSampleRate: 0,
          environment: undefined,
        }),
      ),
    );
    expect(installedReporter()).toBeInstanceOf(Function);
  });
});

// No mock can see this half: both cases pass every typecheck and the build, and
// fail only as an SDK downloaded by a reader whose app reports nothing.
describe('keeping the browser SDK out of a build with no DSN', () => {
  const appFile = (name: string) =>
    readFileSync(join(import.meta.dirname, '..', name), 'utf8');

  it('normalises the public DSN to a defined value at build time', () => {
    // Arrange & Act
    const config = appFile('next.config.mjs');

    // Assert
    expect(config).toMatch(
      /NEXT_PUBLIC_BUGSINK_DSN: process\.env\.NEXT_PUBLIC_BUGSINK_DSN \?\? '',/,
    );
  });

  it('exports nothing from instrumentation-client.ts', () => {
    // Arrange & Act
    const source = appFile('instrumentation-client.ts');

    // Assert
    expect(source).not.toMatch(/^export\b/m);
  });
});
