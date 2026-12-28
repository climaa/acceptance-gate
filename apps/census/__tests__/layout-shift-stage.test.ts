import { execFileSync, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { measurementDiff } from '@/lib/assemble.ts';
import { CONDITIONS } from '@/lib/collect/layout-shift.ts';
import { deriveGaps } from '@/lib/gaps.ts';
import type { LayoutShift, Measurement, ShiftSide } from '@/lib/measurement.ts';
import { validateMeasurement } from '@/lib/validate.ts';

import { layoutShiftStage } from '../scripts/layout-shift-stage.mjs';
import { sample } from './sample';
import { failed, side, SLUG } from './shift-samples.ts';

/**
 * The stage that has every app read and makes a record of it. Git is real, on a
 * repository of its own; the measurer, pnpm and `git fetch` are stand-ins, so no
 * browser opens and nothing reaches the network.
 */
const APP = 'apps/blog';
const URL = 'https://blog.example.com';
const GAP = `layout-shift:${APP}:${SLUG}`;

type Ran = {
  status: number | null;
  stdout?: string;
  signal?: string;
  error?: Error & { code?: string };
};
/** What the measurer does for one side: the side it writes, or how its process ends. */
type Answer = ShiftSide | { ran: Ran; wrote?: string; pgid?: number };
interface World {
  tags: Ran;
  control: Ran;
  production: Answer;
  local: Answer;
}

let root: string;
let deployed: string;
let lines: string[];
let calls: string[][];
let killed: [number, string][];
let fetch: () => void;
/** The commands that fail, by their first words; and the time each command was given. */
let broken: string[];
let limits: Map<string, number | undefined>;
/** When the next run starts: over a week after the last, unless a test says otherwise. */
let clock: number;
const DAY = 24 * 60 * 60_000;

const git = (...args: string[]) =>
  execFileSync('git', ['-C', root, ...args], { encoding: 'utf8' }).trim();
const write = (file: string, text: string) => {
  mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  writeFileSync(path.join(root, file), text);
};
function commit(files: Record<string, string>): string {
  for (const [file, text] of Object.entries(files)) write(file, text);
  git('add', '-A');
  git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', 'x');
  return git('rev-parse', 'HEAD');
}
const states = (published: object): Ran => ({
  status: 0,
  stdout: JSON.stringify(published),
});

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'layout-shift-stage-'));
  lines = [];
  calls = [];
  killed = [];
  fetch = () => undefined;
  broken = [];
  limits = new Map();
  clock = Date.parse('2026-12-01T00:00:00.000Z');
  execFileSync('git', ['init', '-q', root]);
  deployed = commit({
    '.gitignore': 'storybook-static/\n.census/\n',
    [`${APP}/package.json`]: '{"name":"@x/blog"}',
    [`${APP}/app/page.tsx`]: 'one',
    [`${APP}/app/blog/[slug]/page.tsx`]: 'one',
    [`${APP}/app/[...missing]/page.tsx`]:
      'export default function Missing() {\n  notFound();\n}\n',
  });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

/** Code in this checkout that is not published. */
const changeTheApp = () => commit({ [`${APP}/app/new/page.tsx`]: 'two' });

const good = side({ '/': { '/': 0 }, [SLUG]: { '/blog/a': 0.02, '/blog/b': 0 } });
const over = side({ '/': { '/': 0 }, [SLUG]: { '/blog/a': 0.173, '/blog/b': 0 } });

function answer(said: Answer, out: string): Ran {
  if ('state' in said) {
    writeFileSync(out, JSON.stringify(said));
    return { status: said.state === 'measured' ? 0 : 1, stdout: '/blog/a mobile: 0\n' };
  }
  if (said.wrote !== undefined) writeFileSync(out, said.wrote);
  if (said.pgid !== undefined) writeFileSync(`${out}.pgid`, `${said.pgid}\n`);
  return said.ran;
}

/** Git for real but for its fetch, and pnpm listing the blog alone. */
function otherTool(command: string, args: string[], options: object) {
  if (command === 'pnpm')
    return { status: 0, stdout: JSON.stringify([{ path: path.join(root, APP) }]) };
  if (args[0] !== 'fetch') return spawnSync(command, args, options);
  calls.push(args);
  fetch();
  return { status: 0 };
}

function stage(
  world: Partial<World> = {},
  {
    entry = {},
    config = {},
    before,
    after = 8 * DAY,
  }: { entry?: object; config?: object; before?: Measurement; after?: number } = {},
) {
  const { tags, control, production, local }: World = {
    tags: states({ version: '1.0.0', commit: deployed }),
    control: { status: 0, stdout: '' },
    production: good,
    local: good,
    ...world,
  };
  clock += after;
  const measurer = (asked: string[]) => {
    calls.push(asked);
    if (asked[0] === '--tags') return tags;
    if (asked[0] === '--self-check') return control;
    const out = asked[asked.indexOf('--out') + 1]!;
    return answer(asked.includes('local') ? local : production, out);
  };
  const run = (command: string, args: string[], options: { timeout?: number }) => {
    const isMeasurer = command === process.execPath;
    const asked = isMeasurer ? args.slice(1) : args;
    const name = `${isMeasurer ? 'measurer' : command} ${asked[0]}`;
    limits.set(name, options.timeout);
    if (broken.includes(name)) return { status: 128, stdout: '', stderr: 'it broke' };
    return isMeasurer ? measurer(asked) : otherTool(command, args, options);
  };
  return layoutShiftStage({
    root,
    out: path.join(root, '.census'),
    config: {
      storybook: 'apps/storybook',
      serve: { [APP]: { url: URL, ...entry } },
      ...config,
    },
    before,
    log: (line: string) => void lines.push(line),
    run: run as unknown as typeof spawnSync,
    kill: (pid: number, signal: string) => void killed.push([pid, signal]),
    now: () => clock,
  });
}

/** A whole measurement holding what the stage read of the blog, as the run would write it. */
function measurementOf(shift: LayoutShift | undefined): Measurement {
  const { measurement } = structuredClone(sample());
  const blog = measurement.workspaces.find((ws) => ws.path === APP)!;
  if (shift) Object.assign(blog.dimensions.visual, { layoutShift: shift });
  const gaps = deriveGaps([blog], {}).filter((gap) => gap.kind === 'layout-shift');
  return { ...measurement, gaps: [...measurement.gaps, ...gaps] };
}

/** A run after `before`: its measurement, refused by no rule, and what became of the gaps. */
function rerun(world: Partial<World>, before?: Measurement) {
  const shift = stage(world, { before }).shifts.get(APP)!;
  const measurement = measurementOf(shift);
  expect(validateMeasurement(measurement)).toEqual([]);
  return { shift, measurement, diff: measurementDiff(before, measurement) };
}

const sidesRead = () => calls.filter(([flag]) => flag === '--app').map((args) => args[3]);
const inputOf = (source: string) =>
  JSON.parse(
    readFileSync(
      path.join(root, `.census/layout-shift/apps_blog.${source}.in.json`),
      'utf8',
    ),
  );

describe('layoutShiftStage, which sides it reads', () => {
  it('reads production alone when nothing is unreleased', () => {
    // Act
    const { shifts } = stage();

    // Assert
    expect(calls.map(([flag]) => flag)).toEqual(['--tags', '--self-check', '--app']);
    expect(shifts.get(APP)).toEqual({
      production: {
        url: URL,
        version: '1.0.0',
        commit: deployed,
        unreleased: { state: 'none' },
        read: {
          at: '2026-12-09T00:00:00.000Z',
          key: expect.stringMatching(/^[a-p]{16}$/),
        },
        result: good,
      },
      unconfirmed: [],
    });
  });

  it('reads both with unreleased code, each with the routes of its own commit', () => {
    // Arrange
    changeTheApp();

    // Act
    const { shifts } = stage();

    // Assert
    expect(sidesRead()).toEqual(['production', 'local']);
    expect(inputOf('local')).toMatchObject({
      routes: { local: ['/', SLUG, '/new'], production: ['/', SLUG] },
      asked: ['/', '/blog/a', '/blog/b'],
      rewrites: {},
    });
    expect(shifts.get(APP)).toMatchObject({
      production: { unreleased: { state: 'some' } },
      local: good,
    });
  });

  it('tells the local side which route production said answers an address', () => {
    // Arrange
    changeTheApp();

    // Act
    stage({ production: side({ '/': { '/': 0 }, [SLUG]: { '/a': 0, '/blog/b': 0 } }) });

    // Assert
    expect(inputOf('local').rewrites).toEqual({ '/a': SLUG });
  });

  it('reads both when the version could not be read, and claims no published route', () => {
    // Arrange
    const tags = { status: 1, stdout: '{"reason":"production answered 503"}' };

    // Act
    const { shifts } = stage({ tags });

    // Assert
    expect(inputOf('production').routes.production).toBeUndefined();
    expect(shifts.get(APP)!.production!.unreleased).toEqual({
      state: 'unknown',
      reason: 'production answered 503',
    });
    expect(shifts.get(APP)!.local).toEqual(good);
  });

  it('reads local alone for an app with no address', () => {
    // Act
    const { shifts } = stage({}, { config: { serve: { [APP]: {} } } });

    // Assert
    expect(calls.map(([flag]) => flag)).toEqual(['--self-check', '--app']);
    expect(shifts.get(APP)).toEqual({ local: good, unconfirmed: [] });
  });

  it('leaves local unmeasured, not absent, for an app that is not built here', () => {
    // Arrange
    changeTheApp();

    // Act
    const { shifts } = stage({}, { entry: { local: false } });

    // Assert
    expect(sidesRead()).toEqual(['production']);
    expect(shifts.get(APP)!.local).toEqual(
      failed('its serve entry says it is not built here'),
    );
  });

  it('gives production its entry for an address only local lists', () => {
    // Arrange
    changeTheApp();
    const local = side({ [SLUG]: { '/blog/a': 0, '/blog/b': 0, '/blog/new': 0 } });

    // Act
    const { shift } = rerun({ local });

    // Assert
    expect(shift.production!.result).toMatchObject({
      routes: [
        { route: '/' },
        { route: SLUG, urls: [{}, {}, { state: 'absent', url: '/blog/new' }] },
      ],
    });
  });

  it('leaves out, and names, an address no side has any more', () => {
    // Arrange
    const production = side({ '/': { '/': 0 }, [SLUG]: { '/blog/old': 'absent' } });

    // Act
    const { shift } = rerun({ production });

    // Assert
    expect(JSON.stringify(shift)).not.toContain('/blog/old');
    expect(lines.join('\n')).toContain('/blog/old is on no side any more');
  });
});

describe('layoutShiftStage, a reading of production that still stands', () => {
  /** A first run, then one `after` it; which sides the second read, and its record. */
  function twice({
    first = {},
    second = {},
    between = () => undefined,
    ...options
  }: {
    first?: Partial<World>;
    second?: Partial<World>;
    between?: () => unknown;
    entry?: object;
    after?: number;
  } = {}) {
    const read = stage(first).shifts.get(APP)!;
    const before = measurementOf(read);
    between();
    calls = [];
    const shift = stage(second, { after: DAY, ...options, before }).shifts.get(APP)!;
    expect(validateMeasurement(measurementOf(shift))).toEqual([]);
    return { read, shift };
  }

  it('is not asked for again the day after, and keeps the day it was read', () => {
    // Act
    const { read, shift } = twice({ second: { production: over } });

    // Assert
    expect(calls.map(([flag]) => flag)).toEqual(['--tags', '--self-check']);
    expect(shift).toEqual(read);
    expect(lines.join('\n')).toContain(
      'apps/blog, production: not asked again, read 2026-12-09T00:00:00.000Z',
    );
  });

  it('is asked for again a week later', () => {
    // Act
    const { shift } = twice({ second: { production: over }, after: 7 * DAY });

    // Assert
    expect(sidesRead()).toEqual(['production']);
    expect(shift.production!.result).toEqual(over);
  });

  it('is asked for again when another commit is published', () => {
    // Arrange
    let next = '';
    const second: Partial<World> = {
      get tags() {
        return states({ version: '1.1.0', commit: next });
      },
    };

    // Act
    twice({ second, between: () => (next = changeTheApp()) });

    // Assert
    expect(sidesRead()).toEqual(['production']);
  });

  it('is asked for again when production states no commit', () => {
    // Arrange
    const tags = states({ version: '1.0.0' });

    // Act
    twice({ first: { tags }, second: { tags } });

    // Assert
    expect(sidesRead()).toContain('production');
  });

  it('is asked for again when its serve entry lists another address', () => {
    // Act
    twice({ entry: { paths: ['/blog/c'] } });

    // Assert
    expect(sidesRead()).toEqual(['production']);
  });

  it('is asked for again when the last run could not measure it', () => {
    // Act
    twice({ first: { production: failed('production answered 503') } });

    // Assert
    expect(sidesRead()).toEqual(['production']);
  });

  it('leaves the local side read each time, of the addresses production has', () => {
    // Arrange
    const local = side({ [SLUG]: { '/blog/a': 0, '/blog/b': 0, '/blog/new': 0 } });
    changeTheApp();

    // Act
    const { shift } = twice({ first: { local } });

    // Assert
    expect(sidesRead()).toEqual(['local']);
    expect(inputOf('local').asked).toEqual(['/', '/blog/a', '/blog/b']);
    expect(JSON.stringify(shift)).not.toContain('/blog/new');
  });
});

describe('layoutShiftStage, the tag of a version', () => {
  const tags = states({ version: '1.0.0' });
  const TAG = 'refs/tags/v1.0.0';

  it('fetches the one it needs when it is missing, and no other', () => {
    // Arrange
    fetch = () => void git('tag', 'v1.0.0', deployed);

    // Act
    const { shifts } = stage({ tags });

    // Assert
    expect(calls[1]).toEqual(['fetch', '--no-tags', 'origin', `${TAG}:${TAG}`]);
    expect(shifts.get(APP)!.production!.unreleased).toEqual({ state: 'none' });
  });

  it('fetches none when git has it, or when a commit is stated', () => {
    // Arrange
    git('tag', 'v1.0.0', deployed);

    // Act
    stage({ tags });
    stage();

    // Assert
    expect(calls.some(([first]) => first === 'fetch')).toBe(false);
  });

  it('is asked for once, however many apps are published at that version', () => {
    // Arrange
    const serve = { 'apps/manual': { url: URL }, [APP]: { url: URL } };

    // Act
    stage({ tags }, { config: { serve } });

    // Assert
    expect(calls.filter(([first]) => first === 'fetch')).toHaveLength(1);
  });

  it('does not know what is unreleased when it cannot be fetched', () => {
    // Act
    const { shifts } = stage({ tags });

    // Assert
    expect(shifts.get(APP)!.production!.unreleased).toEqual({
      state: 'unknown',
      reason: 'production states no commit, and git has no tag v1.0.0',
    });
  });
});

describe('layoutShiftStage, the Storybook build on disk', () => {
  const BUILD = 'apps/storybook/storybook-static/index.json';

  it('is removed, and nothing beside it', () => {
    // Arrange
    write(BUILD, '{}');
    write('apps/storybook/main.ts', '');

    // Act
    stage();

    // Assert
    expect(existsSync(path.join(root, path.dirname(BUILD)))).toBe(false);
    expect(existsSync(path.join(root, 'apps/storybook/main.ts'))).toBe(true);
  });

  it('stays, and the log says so, when git does not ignore it', () => {
    // Arrange
    write('.gitignore', '.census/\n');
    write(BUILD, '{}');

    // Act
    stage();

    // Assert
    expect(existsSync(path.join(root, BUILD))).toBe(true);
    expect(lines.join('\n')).toContain('git does not ignore it');
  });
});

describe('layoutShiftStage, skipped', () => {
  it('builds and starts nothing in a repository with no Storybook, and says why', () => {
    // Act
    const { shifts } = stage({}, { config: { storybook: null } });

    // Assert
    expect(calls).toEqual([]);
    expect(shifts.size).toBe(0);
    expect(lines).toEqual([
      expect.stringContaining('skipped, the repository has no Storybook'),
    ]);
  });

  it('does nothing in a repository with no serve entry', () => {
    // Act
    const { shifts } = stage({}, { config: { serve: undefined } });

    // Assert
    expect(calls).toEqual([]);
    expect(shifts.size).toBe(0);
  });
});

describe('layoutShiftStage, when something fails', () => {
  const timedOut = Object.assign(new Error('spawnSync ETIMEDOUT'), { code: 'ETIMEDOUT' });

  it.each<[string, Answer, string]>([
    [
      'a timeout that returns status 0, whatever was written',
      { ran: { status: 0, error: timedOut }, wrote: JSON.stringify(good) },
      'timed out',
    ],
    ['a signal', { ran: { status: null, signal: 'SIGKILL' } }, 'stopped by SIGKILL'],
    [
      'output that is not JSON',
      { ran: { status: 0 }, wrote: 'Segmentation fault' },
      'the measurer wrote no JSON',
    ],
    [
      'JSON that is no side',
      { ran: { status: 0 }, wrote: '{"state":"measured"}' },
      'the measurer wrote no side',
    ],
    ['nothing written', { ran: { status: 2 } }, 'the measurer exited 2, with no side'],
    ['a side it could not measure', failed('the build failed'), 'the build failed'],
  ])('leaves the side unmeasured after %s', (_what, production, reason) => {
    // Act
    const { shift } = rerun({ production });

    // Assert
    expect(shift.production!.result).toEqual(failed(reason));
  });

  it('stops the server a killed measurer left running', () => {
    // Arrange
    changeTheApp();
    const local = { ran: { status: null, error: timedOut }, pgid: 4242 };

    // Act
    stage({ local });

    // Assert
    expect(killed).toEqual([[-4242, 'SIGKILL']]);
  });

  it.each([0, 1])('never signals group %i, which is not a server’s', (pgid) => {
    // Act
    stage({ production: { ran: { status: 1 }, pgid } });

    // Assert
    expect(killed).toEqual([]);
  });

  it('reads no app when the control fails, and gives every side that reason', () => {
    // Arrange
    changeTheApp();
    const said = 'The control failed: control.html (mobile) read 0, not 0.168';

    // Act
    const { shift } = rerun({
      control: { status: 1, stdout: `✗ control.html\n${said}\n` },
    });

    // Assert
    const reason = 'the control failed: control.html (mobile) read 0, not 0.168';
    expect(sidesRead()).toEqual([]);
    expect(shift.production!.result).toEqual(failed(reason));
    expect(shift.local).toEqual(failed(reason));
  });

  it('ends by saying there is no browser, and how to install one', () => {
    // Arrange
    const control = { status: 1, stdout: 'The control failed: no browser installed\n' };

    // Act
    const { shifts, lastLine } = stage({ control });

    // Assert
    expect(shifts.get(APP)!.production!.result).toEqual(failed('no browser installed'));
    expect(lastLine).toContain('playwright install chromium');
  });

  it('leaves every side unmeasured with the reason when git cannot list the app', () => {
    // Arrange
    broken = ['git ls-tree'];

    // Act
    const released = rerun({}).shift;
    const unknown = rerun({ tags: states({}) }).shift;
    const unpublished = stage({}, { config: { serve: { [APP]: {} } } }).shifts.get(APP)!;

    // Assert
    const reason = failed('git ls-tree failed: it broke');
    expect(sidesRead()).toEqual([]);
    expect(released.production!.result).toEqual(reason);
    expect(released.local).toBeUndefined();
    expect(unknown.production!.result).toEqual(reason);
    expect(unknown.local).toEqual(reason);
    expect(unpublished).toEqual({ local: reason, unconfirmed: [] });
  });

  it('does not close a gap of an app git cannot list', () => {
    // Arrange
    const first = rerun({ production: over });
    broken = ['git ls-tree'];

    // Act
    const second = rerun({}, first.measurement);

    // Assert
    expect(second.diff).toMatchObject({ closed: [], notConfirmed: [GAP] });
  });

  it.each([
    ['pnpm does not list the app', 'pnpm --filter-prod', 'pnpm did not list'],
    ['git cannot compare', 'git diff', 'git diff failed: it broke'],
    ['the page’s version is not readable', 'measurer --tags', 'the answer is not JSON'],
  ])(
    'reads both sides when %s: what is unreleased is not known',
    (_what, name, reason) => {
      // Arrange
      broken = [name];

      // Act
      const { shift } = rerun({});

      // Assert
      expect(shift.production!.unreleased).toEqual({
        state: 'unknown',
        reason: expect.stringContaining(reason),
      });
      expect(sidesRead()).toEqual(['production', 'local']);
    },
  );

  it('gives every command an end: a minute, and the measurer more than an app’s own limit', () => {
    // Act
    stage({ tags: states({ version: '1.0.0' }) });

    // Assert
    const ofMeasurer = [...limits].filter(([name]) => name.startsWith('measurer'));
    const others = [...limits].filter(([name]) => !name.startsWith('measurer'));
    expect(others.map(([name]) => name)).toEqual(
      expect.arrayContaining(['git fetch', 'pnpm --filter-prod', 'git ls-tree']),
    );
    expect(new Set(others.map(([, limit]) => limit))).toEqual(new Set([60_000]));
    expect(ofMeasurer.every(([, limit]) => limit! > CONDITIONS.app)).toBe(true);
  });

  it('goes on to the next app after one git does not track', () => {
    // Arrange
    const serve = { 'apps/broken': { url: URL }, [APP]: { url: URL } };

    // Act
    const { shifts } = stage({}, { config: { serve } });

    // Assert
    expect(shifts.get('apps/broken')!.production!.unreleased.state).toBe('unknown');
    expect(shifts.get(APP)!.production!.result).toEqual(good);
  });

  it('logs the seconds of each side', () => {
    // Act
    stage();

    // Assert
    expect(lines).toContainEqual(
      expect.stringMatching(/apps\/blog, production: measured, \d+ s$/),
    );
  });
});

describe('layoutShiftStage, a gap from one run to the next', () => {
  const missed = side({
    '/': { '/': 0 },
    [SLUG]: { '/blog/a': 'timed out', '/blog/b': 0 },
  });
  const waiting = [{ route: SLUG, url: '/blog/a' }];

  it('is not closed when its one address is missed and the others read good', () => {
    // Arrange
    const first = rerun({ production: over });

    // Act
    const second = rerun({ production: missed }, first.measurement);

    // Assert
    expect(first.diff.opened).toContain(GAP);
    expect(second.shift.unconfirmed).toEqual(waiting);
    expect(second.diff).toMatchObject({ closed: [], notConfirmed: [GAP] });
  });

  it('is not closed by a third run that misses it too, and is by the one that measures it', () => {
    // Arrange
    const first = rerun({ production: over });
    const second = rerun({ production: missed }, first.measurement);

    // Act
    const third = rerun({ production: missed }, second.measurement);
    const fourth = rerun({ production: good }, third.measurement);

    // Assert
    expect(third.shift.unconfirmed).toEqual(waiting);
    expect(third.diff).toMatchObject({ closed: [], notConfirmed: [GAP] });
    expect(fourth.shift.unconfirmed).toEqual([]);
    expect(fourth.diff).toMatchObject({ closed: [GAP], notConfirmed: [] });
  });

  it('is closed when its address is gone from the sitemap', () => {
    // Arrange
    const first = rerun({ production: over });
    const production = side({ '/': { '/': 0 }, [SLUG]: { '/blog/b': 0 } });

    // Act
    const second = rerun({ production }, first.measurement);

    // Assert
    expect(second.shift.unconfirmed).toEqual([]);
    expect(second.diff.closed).toEqual([GAP]);
  });

  it.each<[string, Partial<World>]>([
    ['the control fails', { control: { status: 1, stdout: '' } }],
    ['production is not measured', { production: failed('timed out') }],
  ])('is not closed when %s', (_what, world) => {
    // Arrange
    const first = rerun({ production: over });

    // Act
    const second = rerun(world, first.measurement);

    // Assert
    expect(second.shift.unconfirmed).toEqual(waiting);
    expect(second.diff).toMatchObject({ closed: [], notConfirmed: [GAP] });
  });

  it('keeps its route when only production says which one answers its address', () => {
    // Arrange: a site that answers `/` with a route of another name.
    const first = rerun({ production: side({ [SLUG]: { '/odd': 0.2 } }) });
    changeTheApp();

    // Act
    const second = rerun(
      { production: failed('timed out'), local: side({}, { '/odd': 0.2 }) },
      first.measurement,
    );

    // Assert
    expect(second.measurement.gaps.map((gap) => gap.id)).toContain(GAP);
    expect(second.diff.closed).toEqual([]);
  });

  it('is no longer measured, not closed, once its app has no serve entry', () => {
    // Arrange
    const first = rerun({ production: over });

    // Act
    const { shifts } = stage({}, { before: first.measurement, config: { serve: {} } });
    const diff = measurementDiff(first.measurement, measurementOf(shifts.get(APP)));

    // Assert
    expect(lines.join('\n')).toContain(`${APP} is no longer measured`);
    expect(diff).toMatchObject({ closed: [], notMeasured: [GAP] });
  });

  it('keeps the note of a gap being worked on, and says when it can go', () => {
    // Arrange
    const entry = { worked: { [SLUG]: 'PR #1250' } };

    // Act
    const open = stage({ production: over }, { entry }).shifts.get(APP)!;
    const said = lines.join('\n');
    stage({ production: good }, { entry });

    // Assert
    expect(open.worked).toEqual(entry.worked);
    expect(said).not.toContain('can go');
    expect(lines.join('\n')).toContain(`${SLUG} reads good now`);
  });
});
