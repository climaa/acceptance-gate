import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { routeVisits, unvisitableRoutes } from '@/lib/collect/route-visits.ts';
import { DEFAULT_CONFIG } from '@/lib/config.ts';
import type { FeatureMap } from '@/lib/features.ts';
import { gapPrompt } from '@/lib/gap-prompt.ts';
import { deriveGaps } from '@/lib/gaps.ts';
import type { Measurement, RouteVisits } from '@/lib/measurement.ts';
import { validateMeasurement } from '@/lib/validate.ts';
import { routeVisitsStage } from '@/scripts/route-visits-stage.mjs';
import { sample } from './sample';

const MAP = {
  apps: { blog: 'apps/blog', census: 'apps/census' },
  features: { home: 'blog', post: 'blog', links: 'blog', gaps: 'census' },
  localFeatures: [],
} satisfies FeatureMap;
const ROUTES = {
  'apps/blog': ['/', '/about', '/blog/[slug]'],
  'apps/census': ['/', '/[workspace]'],
  'apps/storybook': [],
};
const BLOG = 'http://localhost:3100';
const CENSUS = 'http://localhost:3400';

describe('routeVisits', () => {
  it('names each app’s routes some scenario opens and those none does', () => {
    // Act
    const read = routeVisits(
      [
        { feature: 'home', visits: [`${BLOG}/?va-disable=1`] },
        { feature: 'post', visits: [`${BLOG}/`, `${BLOG}/blog/a-post#comments`] },
        { feature: 'gaps', visits: [`${CENSUS}/`] },
      ],
      ROUTES,
      MAP,
    );

    // Assert
    expect(read).toEqual({
      'apps/blog': {
        state: 'measured',
        visited: ['/', '/blog/[slug]'],
        unvisited: ['/about'],
      },
      'apps/census': { state: 'measured', visited: ['/'], unvisited: ['/[workspace]'] },
    });
  });

  it('credits an app with a visit from a scenario of another', () => {
    // Act
    const read = routeVisits(
      [
        { feature: 'gaps', visits: [`${CENSUS}/`] },
        { feature: 'links', visits: [`${BLOG}/`, `${CENSUS}/blog`] },
      ],
      ROUTES,
      MAP,
    );

    // Assert
    expect(read['apps/census']).toMatchObject({ visited: ['/', '/[workspace]'] });
  });

  it('goes by the app most scenarios begin on an origin for, and by none on a draw', () => {
    // Arrange
    const begins = (feature: string) => ({ feature, visits: [`${BLOG}/`] });

    // Act
    const most = routeVisits(
      [begins('gaps'), begins('home'), begins('post')],
      ROUTES,
      MAP,
    );
    const draw = routeVisits([begins('gaps'), begins('home')], ROUTES, MAP);

    // Assert
    expect([most, draw].map((read) => read['apps/blog'])).toMatchObject([
      { visited: ['/'] },
      { state: 'unmeasured' },
    ]);
  });

  it('leaves out an address of no route, of no app, and of a feature the map lacks', () => {
    // Act
    const read = routeVisits(
      [
        { feature: 'home', visits: [`${BLOG}/gone/for/good`, 'https://github.com/'] },
        { feature: 'unknown', visits: [`${CENSUS}/`] },
        { feature: 'post', visits: [] },
      ],
      ROUTES,
      MAP,
    );

    // Assert
    expect(read).toMatchObject({
      'apps/blog': { visited: [] },
      'apps/census': { state: 'unmeasured' },
    });
  });

  it('reads a page served without its first parameter as that page', () => {
    // Arrange
    const routes = {
      'apps/blog': ['/[locale]', '/[locale]/work/[slug]', '/[locale]/cv'],
    };
    const visits = [`${BLOG}/`, `${BLOG}/work/one`];

    // Act
    const read = routeVisits([{ feature: 'home', visits }], routes, MAP);

    // Assert
    expect(read['apps/blog']).toEqual({
      state: 'measured',
      visited: ['/[locale]', '/[locale]/work/[slug]'],
      unvisited: ['/[locale]/cv'],
    });
  });

  it('reads no page in an address that fits none, with no parameter to fill in', () => {
    // Arrange
    const routes = { 'apps/blog': ['/about', '/[...rest]'] };

    // Act
    const read = routeVisits([{ feature: 'home', visits: [`${BLOG}/`] }], routes, MAP);

    // Assert
    expect(read['apps/blog']).toMatchObject({ visited: [] });
  });

  it('says nothing of the routes of an app whose scenarios were not recorded', () => {
    // Act
    const read = routeVisits([{ feature: 'home', visits: [`${BLOG}/`] }], ROUTES, MAP);

    // Assert
    expect(read['apps/census']).toEqual({
      state: 'unmeasured',
      reason: 'The suite recorded no scenario of this app',
    });
  });
});

describe('unvisitableRoutes', () => {
  it('names the pages that only miss or only redirect, and no other', () => {
    // Arrange
    const sources: Record<string, string> = {
      '[locale]/page.tsx': 'export default function Home() { return <main />; }',
      '[locale]/[...missing]/page.tsx':
        'export default function Missing(): never { notFound(); }',
      'docs/[...path]/page.tsx': 'export default function Docs() { return <main />; }',
      'page.tsx': 'export default function Root() { redirect(homePath(DEFAULT)); }',
      'old/page.tsx':
        'export default async function Old({ params }) { const { id } = await params; permanentRedirect(`/new/${id}`); }',
      'cases/page.tsx':
        'export default async function Cases() { if (!user) redirect("/access"); return <main />; }',
      'page-layout.tsx': 'export default function Not() { redirect("/x"); }',
    };

    // Act
    const routes = unvisitableRoutes(Object.keys(sources), (file) => sources[file]!);

    // Assert
    expect([...routes].sort()).toEqual(['/', '/[locale]/[...missing]', '/old']);
  });
});

/** The sample with the blog's visits recorded, and the acceptance gaps they open. */
function withRoutes(
  routes: RouteVisits,
  { scenarios = 2, noScenario = {} }: { scenarios?: number; noScenario?: object } = {},
): { measurement: Measurement; map: FeatureMap } {
  const { measurement, map: own } = structuredClone(sample());
  const map: FeatureMap = { ...own, noScenario: { 'apps/blog': { ...noScenario } } };
  const blog = measurement.workspaces.find((ws) => ws.path === 'apps/blog')!;
  Object.assign(blog.dimensions.acceptance, { scenarios, routes });
  const mine = ({ workspace, dimension }: Measurement['gaps'][number]) =>
    workspace === blog.name && dimension === 'acceptance';
  const gaps = [
    ...measurement.gaps.filter((gap) => !mine(gap)),
    ...deriveGaps(measurement.workspaces, {}, map).filter(mine),
  ];
  return { measurement: { ...measurement, gaps }, map };
}
const kindsOf = ({ measurement }: { measurement: Measurement }) =>
  measurement.gaps
    .filter((g) => g.workspace === '@gate/blog' && g.dimension === 'acceptance')
    .map(({ kind, subject }) => `${kind} ${subject}`);

const READ: RouteVisits = {
  state: 'measured',
  visited: ['/'],
  unvisited: ['/about', '/tags'],
};

describe('the route-unvisited gap', () => {
  it('is one per route no scenario opens', () => {
    // Act
    const { measurement } = withRoutes(READ);

    // Assert
    expect(measurement.gaps.find(({ subject }) => subject === '/about')).toEqual({
      id: 'route-unvisited:apps/blog:/about',
      dimension: 'acceptance',
      workspace: '@gate/blog',
      kind: 'route-unvisited',
      subject: '/about',
      title: '@gate/blog: no scenario visits /about',
    });
    expect(kindsOf({ measurement })).toEqual([
      'route-unvisited /about',
      'route-unvisited /tags',
    ]);
  });

  it('is not filed for a route the config says why', () => {
    // Act
    const read = withRoutes(READ, { noScenario: { '/tags': 'Only a redirect' } });

    // Assert
    expect(kindsOf(read)).toEqual(['route-unvisited /about']);
    expect(validateMeasurement(read.measurement, read.map)).toEqual([]);
  });

  it('gives way to the gap of an app no scenario visits', () => {
    // Act
    const kinds = kindsOf(withRoutes(READ, { scenarios: 0 }));

    // Assert
    expect(kinds).toEqual(['app-unvisited apps/blog']);
  });

  it('is not filed when the suite did not pass', () => {
    // Act
    const read = withRoutes({ state: 'unmeasured', reason: 'e2e did not pass' });

    // Assert
    expect(kindsOf(read)).toEqual([]);
    expect(validateMeasurement(read.measurement, read.map)).toEqual([]);
  });

  it('is held by the validator to the routes recorded', () => {
    // Arrange
    const { measurement, map } = withRoutes(READ);
    const w = measurement.workspaces.findIndex(({ path }) => path === 'apps/blog');
    const g = measurement.gaps.findIndex(({ subject }) => subject === '/about');
    const wrong = structuredClone(measurement);
    wrong.gaps[g]!.subject = '/';

    // Act
    const problems = validateMeasurement(wrong, map);

    // Assert
    expect(problems).toEqual([
      `workspaces.${w}.dimensions.acceptance.routes: /about is opened by no scenario and has no route-unvisited gap`,
      `gaps.${g}: / is not a route no scenario opens in @gate/blog`,
    ]);
  });

  it('copies a command that asks for the scenario, its steps and the count in one PR', () => {
    // Act
    const prompt = gapPrompt(
      { kind: 'route-unvisited', subject: '/about', title: 'x' },
      'apps/blog',
    );

    // Assert
    expect(prompt).toContain(
      '/sc:implement add the acceptance scenario apps/blog lacks: none opens /about.',
    );
    expect(prompt).toContain(
      'write it with its steps and the raised scenario count in the same PR',
    );
  });
});

describe('routeVisitsStage', () => {
  let root: string;
  let folder: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'route-visits-stage-'));
    folder = join(root, 'e2e/results/route-visits');
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const config = {
    ...DEFAULT_CONFIG,
    ...MAP,
    visits: { task: 'e2e', results: 'e2e/results' },
  };
  const write = (name: string, visits: string[]) => {
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, name), JSON.stringify({ feature: 'home', visits }));
  };
  const put = (file: string, text = '') => {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), text);
  };
  /** The stage over a suite that `suite` stands in for. */
  function stage(suite: () => { status: number; stderr?: string }, over = {}) {
    // Only the suite is stood in for: the gate's variables are read by a real process.
    const run = vi.fn((command: string, args: string[], options: object) =>
      command === 'pnpm' ? suite() : spawnSync(command, args, options),
    );
    const log = vi.fn();
    const read = routeVisitsStage({
      root,
      config: { ...config, ...over },
      routes: ROUTES,
      log,
      run: run as never,
    });
    return { read, run, log };
  }

  it('runs the suite with servers of its own and reads what its scenarios left', () => {
    // Act
    const { read, run } = stage(() => {
      write('a.json', [`${BLOG}/`]);
      return { status: 0 };
    });

    // Assert
    expect(run).toHaveBeenCalledWith(
      'pnpm',
      ['exec', 'turbo', 'run', 'e2e', '--output-logs=errors-only'],
      expect.objectContaining({ cwd: root, env: expect.objectContaining({ CI: '1' }) }),
    );
    expect(read['apps/blog']).toMatchObject({ visited: ['/'] });
  });

  it('runs the suite with the variables of the repository’s gate, under the shell’s own', () => {
    // Arrange
    vi.stubEnv('STATED_TWICE', 'by the shell');
    put(
      'scripts/gate/project.mjs',
      "export const CHECK_ENV = { STORE: 'browser', STATED_TWICE: 'by the gate' };",
    );

    // Act
    const { run } = stage(() => ({ status: 0 }));
    vi.unstubAllEnvs();

    // Assert
    expect(run).toHaveBeenLastCalledWith(
      'pnpm',
      expect.anything(),
      expect.objectContaining({
        env: expect.objectContaining({ STORE: 'browser', STATED_TWICE: 'by the shell' }),
      }),
    );
  });

  it.each([
    ['throws', "throw new Error('broken');"],
    [
      'prints something else',
      "process.stdout.write('hello'); export const CHECK_ENV = {};",
    ],
  ])('runs no suite when the gate’s file %s', (_, source) => {
    // Arrange
    put('scripts/gate/project.mjs', source);

    // Act
    const { read, run } = stage(() => ({ status: 0 }));

    // Assert
    expect(read['apps/blog']).toEqual({
      state: 'unmeasured',
      reason: 'scripts/gate/project.mjs could not be read',
    });
    expect(run).not.toHaveBeenCalledWith('pnpm', expect.anything(), expect.anything());
  });

  it('removes the pages an earlier build’s server kept before the suite starts, and no build', () => {
    // Arrange
    const kept = ['.next', '.next-e2e'].map(
      (build) => `apps/blog/${build}/server/route-cache/APP_PAGE/old.html`,
    );
    const built = 'apps/blog/.next/server/app/index.html';
    [...kept, built].forEach((file) => put(file));
    const there = () => [...kept, built].map((file) => existsSync(join(root, file)));
    let atStart: boolean[] = [];

    // Act
    stage(() => {
      atStart = there();
      return { status: 0 };
    });

    // Assert
    expect(atStart).toEqual([false, false, true]);
  });

  it('is unmeasured when the suite fails, whatever its scenarios left', () => {
    // Act
    const { read, log } = stage(() => {
      write('a.json', [`${BLOG}/`]);
      return { status: 1, stderr: 'one scenario failed' };
    });

    // Assert
    const unmeasured = { state: 'unmeasured', reason: 'e2e did not pass' };
    expect(read).toEqual({ 'apps/blog': unmeasured, 'apps/census': unmeasured });
    expect(log).toHaveBeenCalledWith(expect.stringContaining('one scenario failed'));
  });

  it('never reads what an earlier run left', () => {
    // Arrange
    write('old.json', [`${BLOG}/about`]);

    // Act
    const { read } = stage(() => ({ status: 0 }));

    // Assert
    expect(read['apps/blog']).toEqual({
      state: 'unmeasured',
      reason: 'e2e recorded no visit',
    });
  });

  it('runs nothing for a config that names no suite', () => {
    // Act
    const { read, run } = stage(() => ({ status: 0 }), { visits: undefined });

    // Assert
    expect(read).toEqual({});
    expect(run).not.toHaveBeenCalled();
  });
});
