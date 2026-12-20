import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { createCleanUp, stopOn } from '../scripts/layout-shift/clean-up.mjs';
import {
  build,
  childEnv,
  freePort,
  groupAlive,
  start,
  stopGroup,
  untrackedEnv,
} from '../scripts/layout-shift/server.mjs';
import { alive, type FakeApp, fakeApp } from './fake-app.ts';

const made: FakeApp[] = [];
const groups: number[] = [];
afterEach(() => {
  for (const pgid of groups.splice(0))
    if (groupAlive(pgid)) process.kill(-pgid, 'SIGKILL');
  for (const { root } of made.splice(0)) rmSync(root, { recursive: true, force: true });
});

function app() {
  const made1 = fakeApp();
  made.push(made1);
  return made1;
}

const log = () => undefined;
const track = (pgid: number) => void groups.push(pgid);

/** Starts the fake app's server in mode `mode`; the port and its group. */
async function served(web: FakeApp, mode: string, limit = 5000) {
  const port = await freePort();
  const started = await start({
    cwd: path.join(web.root, web.app),
    env: childEnv(web.env({ FAKE_NEXT: mode })),
    port,
    limit,
    onGroup: track,
    log,
  });
  return { port, ...started };
}

describe('childEnv', () => {
  it('gives the child PATH, HOME and the stated env, and nothing else of the shell', () => {
    // Arrange
    const shell = { PATH: '/bin', HOME: '/home/a', GITHUB_TOKEN: 'secret', CI: '1' };

    // Act
    const env = childEnv({ BLOG_RELEASES_FIXTURE: '1' }, shell);

    // Assert
    expect(env).toEqual({ PATH: '/bin', HOME: '/home/a', BLOG_RELEASES_FIXTURE: '1' });
  });
});

describe('untrackedEnv', () => {
  it('names the .env files git does not track, and only those', () => {
    // Arrange
    const web = app();
    const dir = path.join(web.root, web.app);
    writeFileSync(path.join(dir, '.env'), 'A=1');
    writeFileSync(path.join(dir, '.env.local'), 'B=2');
    execFileSync('git', ['-C', web.root, 'add', path.join(web.app, '.env')]);

    // Act
    const untracked = untrackedEnv(web.root, web.app);

    // Assert
    expect(untracked).toEqual(['.env.local']);
  });

  it('asks git nothing when there is no .env file', () => {
    // Arrange
    const web = app();
    rmSync(path.join(web.root, '.git'), { recursive: true });

    // Act
    const untracked = untrackedEnv(web.root, web.app);

    // Assert
    expect(untracked).toEqual([]);
  });
});

describe('build', () => {
  const run = (web: FakeApp, mode: string, limit = 20_000, lines: string[] = []) =>
    build({
      cwd: path.join(web.root, web.app),
      env: childEnv(web.env({ FAKE_BUILD: mode })),
      limit,
      budget: 200,
      onGroup: track,
      log: (line: string) => lines.push(line),
    });

  it('builds with the app’s own build script', async () => {
    // Arrange
    const web = app();

    // Act
    const problem = await run(web, 'ok');

    // Assert
    expect(problem).toBeUndefined();
  });

  it('says a build failed, and logs what it printed', async () => {
    // Arrange
    const web = app();
    const lines: string[] = [];

    // Act
    const problem = await run(web, 'fail', 20_000, lines);

    // Assert
    expect(problem).toBe('the build failed: exit code 1');
    expect(lines).toContain('  Type error: nothing here');
  });

  it('stops a build past its limit, and leaves nothing of it', async () => {
    // Arrange
    const web = app();

    // Act
    const problem = await run(web, 'hang', 1500);

    // Assert
    expect(problem).toBe('the build timed out');
    expect(groups.filter(groupAlive)).toEqual([]);
  });
});

describe('start', () => {
  it('starts the server on the loopback, in a group of its own', async () => {
    // Arrange
    const web = app();

    // Act
    const { port, pgid, problem } = await served(web, 'serve');

    // Assert
    expect(problem).toBeUndefined();
    expect(await (await fetch(`http://127.0.0.1:${port}/`)).text()).toBe('<p>page</p>');
    expect(pgid).toBe(web.pids()[0]);
    expect(pgid).not.toBe(process.pid);
  });

  it('says a server that never takes connections timed out', async () => {
    // Arrange
    const web = app();
    const started = Date.now();

    // Act
    const { problem, pgid } = await served(web, 'deaf', 300);

    // Assert
    expect(problem).toBe('the server did not start: timed out');
    expect(Date.now() - started).toBeLessThan(3000);
    expect(groupAlive(pgid!)).toBe(true);
  });

  it('says a server stopped before it took connections', async () => {
    // Arrange
    const web = app();

    // Act
    const { problem } = await served(web, 'exit');

    // Assert
    expect(problem).toBe('the server stopped: exit code 3');
  });

  it('names a server that cannot be started at all', async () => {
    // Arrange
    const web = app();
    rmSync(path.join(web.root, web.app, 'node_modules'), { recursive: true });

    // Act
    const { problem } = await served(web, 'serve');

    // Assert
    expect(problem).toMatch(/^the server stopped: spawn .*next ENOENT$/);
  });
});

describe('stopGroup', () => {
  it('stops the whole group, the server’s own child included, with SIGTERM', async () => {
    // Arrange
    const web = app();
    const { pgid } = await served(web, 'serve');
    const [, child] = web.pids();

    // Act
    const how = await stopGroup(pgid!, 2000);

    // Assert
    expect(how).toBe('stopped');
    expect([alive(pgid!), alive(child!)]).toEqual([false, false]);
  });

  it('kills a group that ignores SIGTERM once its time is spent', async () => {
    // Arrange
    const web = app();
    const { pgid } = await served(web, 'stubborn');
    const started = Date.now();

    // Act
    const how = await stopGroup(pgid!, 300);

    // Assert
    expect(how).toBe('killed');
    expect(Date.now() - started).toBeLessThan(2000);
    expect(web.pids().filter(alive)).toEqual([]);
  });
});

describe('createCleanUp', () => {
  const browser = (close: () => Promise<void>) => ({ close: vi.fn(close) });

  it('writes the group beside the output the moment it exists, and removes it once stopped', async () => {
    // Arrange
    const web = app();
    const groupFile = path.join(web.root, 'out.json.pgid');
    const cleanUp = createCleanUp({ budget: 300, groupFile, log });
    const port = await freePort();
    const env = childEnv(web.env({ FAKE_NEXT: 'serve' }));
    const cwd = path.join(web.root, web.app);
    const { pgid } = await start({
      cwd,
      env,
      port,
      limit: 5000,
      onGroup: cleanUp.group,
      log,
    });
    const written = readFileSync(groupFile, 'utf8');

    // Act
    await cleanUp.run();

    // Assert
    expect(written).toBe(`${pgid}\n`);
    expect(existsSync(groupFile)).toBe(false);
    expect(groupAlive(pgid!)).toBe(false);
  });

  it('closes once, however many times it is called', async () => {
    // Arrange
    const cleanUp = createCleanUp({ budget: 300, log });
    const opened = browser(async () => undefined);
    cleanUp.browser(opened);

    // Act
    await Promise.all([cleanUp.run(), cleanUp.run()]);
    await cleanUp.run();

    // Assert
    expect(opened.close).toHaveBeenCalledOnce();
  });

  it('ends, and leaves no server, when the browser never closes and the server ignores SIGTERM', async () => {
    // Arrange
    const web = app();
    const cleanUp = createCleanUp({ budget: 300, log });
    cleanUp.browser(browser(() => new Promise(() => undefined)));
    const { pgid } = await served(web, 'stubborn');
    cleanUp.group(pgid!);
    const started = Date.now();

    // Act
    await cleanUp.run();

    // Assert
    expect(Date.now() - started).toBeLessThan(2000);
    expect(web.pids().filter(alive)).toEqual([]);
  });

  it('leaves no timer behind once it has closed, so the process can end', async () => {
    // Arrange
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const cleanUp = createCleanUp({ budget: 10_000, log });
    cleanUp.browser(browser(async () => undefined));

    // Act
    await cleanUp.run();
    const timers = vi.getTimerCount();
    vi.useRealTimers();

    // Assert
    expect(timers).toBe(0);
  });

  it('forgets a group that ended by itself', async () => {
    // Arrange
    const web = app();
    const groupFile = path.join(web.root, 'out.json.pgid');
    const cleanUp = createCleanUp({ budget: 300, groupFile, log });
    cleanUp.group(999_999);

    // Act
    cleanUp.ended(999_999);
    await cleanUp.run();

    // Assert
    expect(existsSync(groupFile)).toBe(false);
  });

  it('logs a clean-up that failed instead of throwing', async () => {
    // Arrange
    const lines: string[] = [];
    const cleanUp = createCleanUp({ budget: 300, log: (line) => lines.push(line) });
    cleanUp.browser({
      get close(): () => Promise<void> {
        throw new Error('gone');
      },
    });

    // Act
    await cleanUp.run();

    // Assert
    expect(lines).toEqual(['The clean-up failed: gone']);
  });
});

describe('stopOn', () => {
  it.each([
    ['SIGINT', 130],
    ['SIGTERM', 143],
    ['SIGHUP', 129],
  ] as const)('cleans up on %s, then exits %i', async (signal, code) => {
    // Arrange
    const cleanUp = { run: vi.fn(async () => undefined) };
    const exit = vi.fn();
    const undo = stopOn(cleanUp, { exit, log });

    // Act
    process.emit(signal);
    await vi.waitFor(() => expect(exit).toHaveBeenCalled());
    undo();

    // Assert
    expect(cleanUp.run).toHaveBeenCalledOnce();
    expect(exit).toHaveBeenCalledWith(code);
  });

  it('cleans up when the parent process is gone', async () => {
    // Arrange
    const cleanUp = { run: vi.fn(async () => undefined) };
    const exit = vi.fn();
    let parent = 4242;
    const undo = stopOn(cleanUp, { exit, parent: () => parent, every: 10, log });

    // Act
    parent = 1;
    await vi.waitFor(() => expect(exit).toHaveBeenCalled());
    undo();

    // Assert
    expect(exit).toHaveBeenCalledWith(1);
  });

  it('hears nothing once undone', () => {
    // Arrange
    const before = process.listenerCount('SIGTERM');
    const undo = stopOn({ run: async () => undefined }, { exit: vi.fn(), log });

    // Act
    undo();

    // Assert
    expect(process.listenerCount('SIGTERM')).toBe(before);
  });
});
