import { describe, expect, it } from 'vitest';

// @ts-expect-error — plain .mjs with JSDoc types, no declaration file.
import { withLocalTurboCache } from '../gate/turbo-env.mjs';

/**
 * A TURBO_TOKEN/TURBO_TEAM exported in a shell profile must not reach the gate's
 * checks: a remote hit is a green result for work that never ran here.
 */
const REMOTE = { PATH: '/bin', TURBO_TOKEN: 'x', TURBO_TEAM: 'other', TURBO_API: 'y' };

describe('withLocalTurboCache', () => {
  it('drops the remote credentials and keeps the local cache, leaving its input alone', () => {
    // Arrange
    const env = { ...REMOTE };

    // Act
    const local = withLocalTurboCache(env);

    // Assert
    expect(local).toEqual({ PATH: '/bin', TURBO_CACHE: 'local:rw' });
    expect(env).toEqual(REMOTE);
  });

  it.each([{ CI: 'true' }, { SANDCASTLE_SANDBOX: '1' }])(
    'changes nothing under %o, whose credentials are the repository’s own',
    (place) => {
      // Arrange
      const env = { ...REMOTE, ...place };

      // Act
      const same = withLocalTurboCache(env);

      // Assert
      expect(same).toEqual(env);
    },
  );
});
