import type { Tracker } from '@gate/logger/bugsink';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { reportsToBugsink } from './instrumentation';

const DSN = 'https://key@bugsink.example.com/1';

const REPORTER_KEY = Symbol.for('@gate/logger.reporter');

const tracker = () => ({ init: vi.fn(), captureException: vi.fn() }) satisfies Tracker;

afterEach(() => {
  vi.unstubAllEnvs();
  delete (globalThis as { [key: symbol]: unknown })[REPORTER_KEY];
});

describe('reportsToBugsink', () => {
  it("reads the DSN off the server's environment, as Next calls it", async () => {
    // Arrange
    vi.stubEnv('BUGSINK_DSN', DSN);
    vi.stubEnv('VERCEL_ENV', 'preview');
    const sdk = tracker();

    // Act
    await reportsToBugsink(async () => sdk)();

    // Assert
    expect(sdk.init).toHaveBeenCalledWith(
      expect.objectContaining({ dsn: DSN, environment: 'preview' }),
    );
  });

  it('installs nothing where the app has no SDK to load', async () => {
    // Arrange
    vi.stubEnv('BUGSINK_DSN', DSN);

    // Act
    await reportsToBugsink(false)();

    // Assert
    expect(REPORTER_KEY in globalThis).toBe(false);
  });

  it('never loads the SDK with no DSN', async () => {
    // Arrange
    vi.stubEnv('BUGSINK_DSN', undefined);
    const load = vi.fn(async () => tracker());

    // Act
    await reportsToBugsink(load)();

    // Assert
    expect(load).not.toHaveBeenCalled();
  });
});
