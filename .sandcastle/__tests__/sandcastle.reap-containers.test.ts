import type { execFileSync } from 'node:child_process';

import { reapExitedContainers, sandcastleImageName } from '../sandcastle-lifecycle.mts';

// Docker is mocked, so no case lists or removes a real container.
const docker = vi.hoisted(() => ({ exec: vi.fn<typeof execFileSync>() }));

vi.mock('node:child_process', () => ({ execFileSync: docker.exec }));

const IMAGE = 'sandcastle:some-repo';

/** `docker ps` prints `listing`; `docker rm` fails for the ids in `stuck`. */
function stubDocker(listing: string, stuck: string[] = []): void {
  docker.exec.mockImplementation((_file, args = []) => {
    if (args[0] === 'ps') return listing;
    const id = String(args[1]);
    if (stuck.includes(id)) throw new Error(`removal of ${id} already in progress`);
    return '';
  });
}

/** Every docker command line after the listing. */
function commandsAfterListing(): string[] {
  return docker.exec.mock.calls
    .slice(1)
    .map(([file, args = []]) => [file, ...args].join(' '));
}

beforeEach(() => {
  docker.exec.mockReset();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('reapExitedContainers', () => {
  it('lists only the exited containers of the given image', () => {
    // Arrange
    stubDocker('');

    // Act
    reapExitedContainers(IMAGE);

    // Assert: a wider filter could take a container a concurrent run just started.
    expect(docker.exec).toHaveBeenCalledExactlyOnceWith(
      'docker',
      [
        'ps',
        '-a',
        '--filter',
        'status=exited',
        '--filter',
        `ancestor=${IMAGE}`,
        '--format',
        '{{.ID}}',
      ],
      { encoding: 'utf8' },
    );
  });

  it("defaults to this checkout's own image", () => {
    // Arrange
    stubDocker('');

    // Act
    reapExitedContainers();

    // Assert
    expect(docker.exec.mock.calls[0]?.[1]).toContain(`ancestor=${sandcastleImageName()}`);
  });

  it('removes each listed container, without forcing, and returns the count', () => {
    // Arrange: blank lines and padding are not ids.
    stubDocker('aaa111\n\n  bbb222  \n');

    // Act
    const removed = reapExitedContainers(IMAGE);

    // Assert: no `-f`, which would kill a live container.
    expect(commandsAfterListing()).toEqual(['docker rm aaa111', 'docker rm bbb222']);
    expect(removed).toBe(2);
    expect(console.log).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining(
        `reaped 2 exited sandcastle container(s) for image ${IMAGE}`,
      ),
    );
  });

  it('says nothing and returns 0 when there is nothing to reap', () => {
    // Arrange
    stubDocker('\n');

    // Act
    const removed = reapExitedContainers(IMAGE);

    // Assert
    expect(removed).toBe(0);
    expect(commandsAfterListing()).toEqual([]);
    expect(console.log).not.toHaveBeenCalled();
    expect(console.warn).not.toHaveBeenCalled();
  });

  it('goes on past a container it cannot remove, and leaves it out of the count', () => {
    // Arrange
    stubDocker('aaa111\nbbb222\nccc333\n', ['bbb222']);

    // Act
    const removed = reapExitedContainers(IMAGE);

    // Assert
    expect(removed).toBe(2);
    expect(commandsAfterListing()).toContain('docker rm ccc333');
    expect(console.warn).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(/could not remove.*bbb222: removal of bbb222 already/),
    );
    expect(console.log).toHaveBeenCalledWith(expect.stringContaining('reaped 2 '));
  });

  it('warns and returns 0 when docker cannot be reached, so the run still starts', () => {
    // Arrange
    docker.exec.mockImplementation(() => {
      throw new Error('spawnSync docker ENOENT');
    });

    // Act
    const removed = reapExitedContainers(IMAGE);

    // Assert
    expect(removed).toBe(0);
    expect(commandsAfterListing()).toEqual([]);
    expect(console.warn).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(/reap skipped.*spawnSync docker ENOENT/),
    );
  });
});
