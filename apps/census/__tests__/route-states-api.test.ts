import { execFileSync } from 'node:child_process';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { POST } from '@/app/api/route-states/route.ts';
import { BLOG_FILES, CONSOLE_FILES, MANUAL_FILES } from './route-files.ts';

/**
 * The local console's refresh: a throwaway "origin" (bare) and a clone of it,
 * built in a temp dir, so `git fetch origin main` never leaves the machine. The
 * measurement is a copy of the sample, read through CENSUS_DATA_DIR as a
 * child's console reads its child's.
 */
const SAMPLE = path.resolve(import.meta.dirname, '..', 'fixtures', 'sample');
const GIT_ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: 'census',
  GIT_AUTHOR_EMAIL: 'census@example.invalid',
  GIT_COMMITTER_NAME: 'census',
  GIT_COMMITTER_EMAIL: 'census@example.invalid',
};

let root: string;
let origin: string;
let clone: string;
let author: string;
let data: string;
const measured: Record<string, Buffer> = {};

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, {
    cwd,
    env: GIT_ENV,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }).trim();

function write(repo: string, app: string, files: readonly string[]) {
  for (const file of files) {
    const target = path.join(repo, app, 'app', file);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, 'export default function X() { return null; }\n');
  }
}

function pushed(files: Record<string, readonly string[]>, message: string): string {
  for (const [app, list] of Object.entries(files)) write(author, app, list);
  git(author, 'add', '-A');
  git(author, 'commit', '-q', '-m', message);
  git(author, 'push', '-q', 'origin', 'HEAD:main');
  return git(author, 'rev-parse', 'HEAD');
}

beforeAll(() => {
  root = mkdtempSync(path.join(tmpdir(), 'census-route-states-'));
  origin = path.join(root, 'origin.git');
  author = path.join(root, 'author');
  clone = path.join(root, 'clone');
  data = path.join(root, 'data');
  git(root, 'init', '-q', '--bare', '-b', 'main', origin);
  git(root, 'clone', '-q', origin, author);
  git(author, 'checkout', '-q', '-b', 'main');
  pushed(
    {
      'apps/blog': BLOG_FILES,
      'apps/visual-diff-ui': CONSOLE_FILES,
      'apps/manual': MANUAL_FILES,
    },
    'the sample apps',
  );
  git(root, 'clone', '-q', origin, clone);
  cpSync(SAMPLE, data, { recursive: true });
  for (const name of ['measurement.json', 'history.json']) {
    measured[name] = readFileSync(path.join(data, name));
  }
  process.env.CENSUS_DATA_DIR = data;
});

afterEach(() => {
  delete process.env.CENSUS_REFRESH_REPO;
  for (const [name, bytes] of Object.entries(measured)) {
    expect(readFileSync(path.join(data, name)).equals(bytes)).toBe(true);
  }
});

afterAll(() => {
  delete process.env.CENSUS_DATA_DIR;
  rmSync(root, { recursive: true, force: true });
});

const request = () =>
  new Request('http://localhost/api/route-states', { method: 'POST' });

describe('POST /api/route-states', () => {
  it('is not there without CENSUS_REFRESH_REPO', async () => {
    const response = await POST(request());

    expect(response.status).toBe(404);
  });

  it("reads a loading.tsx pushed to origin/main, with that commit, without touching the clone's tree", async () => {
    const commit = pushed({ 'apps/blog': ['(site)/about/loading.tsx'] }, 'about loads');
    process.env.CENSUS_REFRESH_REPO = clone;

    const response = await POST(request());

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.commit).toBe(commit);
    expect(Number.isNaN(Date.parse(body.readAt))).toBe(false);
    expect(body.states.heading).toBe('12 routes without loading');
    expect(body.states.pies[0]).toMatchObject({ name: 'loading', own: 4, none: 12 });
    const blog = body.states.withoutLoading.find(
      (row: { app: string }) => row.app === 'blog',
    );
    expect(blog.routes).not.toContain('/about');
    expect(git(clone, 'status', '--porcelain')).toBe('');
    expect(git(clone, 'ls-files', 'apps/blog/app/(site)/about')).not.toContain('loading');
  });

  it("keeps the answer to one workspace's routes when its page asks", async () => {
    // Arrange
    process.env.CENSUS_REFRESH_REPO = clone;
    const blog = new Request(
      `http://localhost/api/route-states?workspace=${encodeURIComponent('@gate/blog')}`,
      { method: 'POST' },
    );

    // Act
    const body = await (await POST(blog)).json();

    // Assert
    expect(body.states.caption).toMatch(
      /^Next\.js route files across 7 routes in blog\./,
    );
    expect(body.states.withoutLoading.map((row: { app: string }) => row.app)).toEqual([
      'blog',
    ]);
  });

  it('answers with one sentence when the origin cannot be read', async () => {
    const lost = path.join(root, 'lost');
    git(root, 'clone', '-q', origin, lost);
    git(lost, 'remote', 'set-url', 'origin', path.join(root, 'nowhere.git'));
    process.env.CENSUS_REFRESH_REPO = lost;

    const response = await POST(request());

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(Object.keys(body)).toEqual(['error']);
    expect(body.error).toMatch(/^[A-Z].*\.$/);
  });

  it('answers with one sentence when nothing is measured', async () => {
    const empty = mkdtempSync(path.join(root, 'empty-'));
    process.env.CENSUS_DATA_DIR = empty;
    process.env.CENSUS_REFRESH_REPO = clone;

    const response = await POST(request());

    process.env.CENSUS_DATA_DIR = data;
    expect(await response.json()).toEqual({
      error: expect.stringMatching(/^Nothing .*\.$/),
    });
  });
});
