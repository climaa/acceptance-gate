import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { watchHost } from '../sandcastle-host-integrity.mts';
import { removeScratch } from './scratch-remote';

/** The guard over the developer's checkout, against a real repository. */
describe('watchHost', () => {
  let repo: string;

  const git = (...args: string[]): string =>
    execFileSync('git', ['-C', repo, ...args], {
      encoding: 'utf8',
      stdio: 'pipe',
    }).trim();
  const commit = (message: string): string => {
    git(
      '-c',
      'user.name=Somebody',
      '-c',
      'user.email=somebody@example.com',
      'commit',
      '--quiet',
      '--no-verify',
      '--allow-empty',
      '-m',
      message,
    );
    return git('rev-parse', 'HEAD');
  };
  const setting = (key: string): string =>
    git('config', '--local', '--default', '(unset)', '--get', key);

  beforeEach(() => {
    repo = mkdtempSync(join(tmpdir(), 'sandcastle-host-'));
    git('init', '--quiet', '--initial-branch=main');
    git('update-ref', 'refs/remotes/origin/main', commit('first'));
  });

  afterEach(() => removeScratch(repo));

  it('says nothing about a checkout nobody touched', () => {
    // Arrange
    const check = watchHost(repo, 'main');

    // Act
    const report = check();

    // Assert
    expect(report).toEqual([]);
  });

  it('unsets an identity that was not there before', () => {
    // Arrange
    const check = watchHost(repo, 'main');
    git('config', 'user.name', 'An Agent');

    // Act
    const report = check();

    // Assert
    expect(report).toEqual(['host user.name: (unset) → An Agent, put back']);
    expect(setting('user.name')).toBe('(unset)');
  });

  it('gives an identity its own value back', () => {
    // Arrange
    git('config', 'user.email', 'owner@example.com');
    const check = watchHost(repo, 'main');
    git('config', 'user.email', 'agent@example.com');

    // Act
    const report = check();

    // Assert
    expect(report).toHaveLength(1);
    expect(setting('user.email')).toBe('owner@example.com');
  });

  it('makes a repository left bare usable again', () => {
    // Arrange
    const check = watchHost(repo, 'main');
    git('config', 'core.bare', 'true');

    // Act
    const report = check();

    // Assert
    expect(report).toEqual(['host core.bare: false → true, put back']);
    expect(setting('core.bare')).toBe('false');
  });

  it('reports a commit on the base branch origin lacks, and leaves it there', () => {
    // Arrange
    const check = watchHost(repo, 'main');
    const stray = commit('not asked for');

    // Act
    const report = check();

    // Assert
    expect(report).toEqual([
      `host main is at ${stray.slice(0, 7)}, a commit origin/main does not hold; left for you to decide`,
    ]);
    expect(git('rev-parse', 'main')).toBe(stray);
  });

  it('says nothing when the base branch only followed origin forward', () => {
    // Arrange
    const check = watchHost(repo, 'main');
    git('update-ref', 'refs/remotes/origin/main', commit('merged on origin'));

    // Act
    const report = check();

    // Assert
    expect(report).toEqual([]);
  });

  it('does not blame the run for a commit that was there when it started', () => {
    // Arrange
    commit('the developer has not pushed this yet');
    const check = watchHost(repo, 'main');

    // Act
    const report = check();

    // Assert
    expect(report).toEqual([]);
  });

  it('says so when a setting could not be put back', () => {
    // Arrange
    let bare = 'false';
    const check = watchHost(repo, 'main', (args) => ({
      ok: args[2] === '--get' && args[3] === 'core.bare',
      out: bare,
    }));
    bare = 'true';

    // Act
    const report = check();

    // Assert
    expect(report).toEqual(['host core.bare: false → true, could NOT be put back']);
  });
});
