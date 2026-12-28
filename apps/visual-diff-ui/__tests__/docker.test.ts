// Imported explicitly rather than relying on `globals: true` — tsconfig's
// `**/*.ts` include means tsc typechecks this file.
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { HOST } from '@gate/visual-diff/policy';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CONSOLE_MOUNT,
  DATA_MOUNT,
  REPO_MOUNT,
  containerArgv,
  dockerAvailable,
} from '../lib/docker';

/**
 * The container this console starts on a reviewer's behalf.
 *
 * The argv is the whole contract: it is a transcription of the recipe
 * `packages/visual-diff/README.md` documents, and the three flags that make it
 * work are the ones nobody would guess. A case per flag, because a capture that
 * silently loses one of them fails minutes later inside Chromium.
 */

const argv = containerArgv('/repo path', '/data path', '/console path/scripts', [
  'node',
  'thing.mjs',
]);

describe('containerArgv', () => {
  it('runs the image policy pins', () => {
    // Act & Assert
    expect(argv).toContain(HOST.image);
  });

  // The browser baked into the image, not the host's Playwright cache — which
  // inside the container is either absent or the wrong OS's build.
  it('points playwright at the image browsers', () => {
    // Act & Assert
    expect(argv).toContain('PLAYWRIGHT_BROWSERS_PATH=/ms-playwright');
  });

  // Chromium against Docker's default 64MB /dev/shm crashes partway through a
  // corpus, which reads as a flaky capture rather than as a missing flag.
  it('gives chromium the host ipc namespace', () => {
    // Act & Assert
    expect(argv).toContain('--ipc=host');
  });

  it('removes the container when it is done', () => {
    // Act & Assert
    expect(argv).toContain('--rm');
  });

  // Two mounts. The data directory is addressed on its own because
  // `VISUAL_DIFF_DATA_DIR` may point anywhere, and a path that only works when
  // it happens to sit inside the checkout is a trap that springs the first time
  // it does not.
  it('mounts the checkout and the data directory separately', () => {
    // Act & Assert
    expect(argv).toContain(`/repo path:${REPO_MOUNT}`);
    expect(argv).toContain(`/data path:${DATA_MOUNT}`);
  });

  // An array, never a string. A repo path with a space in it is an argument
  // here; through a shell it would be two.
  it('keeps a path with a space in it as one argument', () => {
    // Act & Assert
    expect(argv).toContain('/repo path:/repo');
  });

  // The capture script is the console's own (D14), never the served repository's
  // copy, so it arrives on a mount of its own — read-only, because nothing a
  // capture does has any business writing into the console.
  it('mounts the console scripts read-only', () => {
    // Act & Assert
    expect(argv).toContain(`/console path/scripts:${CONSOLE_MOUNT}:ro`);
  });

  it('ends with the command it was asked to run', () => {
    // Act & Assert
    expect(argv.slice(-2)).toEqual(['node', 'thing.mjs']);
  });

  it('works from the repo mount', () => {
    // Act & Assert
    expect(argv[argv.indexOf('-w') + 1]).toBe(REPO_MOUNT);
  });
});

describe('dockerAvailable', () => {
  // Whatever this machine answers, it answers definitely: the panel disables a
  // button on it, and `undefined` there would be a control in a third state
  // nothing renders. The value itself is the machine's, not this suite's.
  it('answers with a boolean, on any machine', () => {
    // Act & Assert
    expect(typeof dockerAvailable()).toBe('boolean');
  });

  // The probe asks whatever `docker` is on PATH. A PATH holding only a stand-in
  // decides the answer here, so no case starts the real daemon or depends on
  // this machine having one.
  const temporaryDirs: string[] = [];

  afterEach(() => {
    vi.unstubAllEnvs();
    for (const dir of temporaryDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  /** A PATH of one directory, holding a `docker` that exits with `code`, or none. */
  function pathWithDocker(code: number | null): string {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'vd-docker-')));
    temporaryDirs.push(dir);
    if (code !== null) {
      fs.writeFileSync(path.join(dir, 'docker'), `#!/bin/sh\nexit ${code}\n`, {
        mode: 0o755,
      });
    }

    return dir;
  }

  it('answers true when the daemon answers', () => {
    // Arrange
    vi.stubEnv('PATH', pathWithDocker(0));

    // Act
    const available = dockerAvailable({});

    // Assert
    expect(available).toBe(true);
  });

  // Docker installed with the daemon quit: the CLI is there and fails.
  it('answers false when the daemon does not answer', () => {
    // Arrange
    vi.stubEnv('PATH', pathWithDocker(1));

    // Act
    const available = dockerAvailable({});

    // Assert
    expect(available).toBe(false);
  });

  it('answers false when there is no docker to ask', () => {
    // Arrange
    vi.stubEnv('PATH', pathWithDocker(null));

    // Act
    const available = dockerAvailable({});

    // Assert
    expect(available).toBe(false);
  });
});
