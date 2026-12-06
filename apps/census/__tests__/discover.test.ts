import { describe, expect, it } from 'vitest';

import {
  acceptanceOf,
  categoryOf,
  discover,
  discoverySchema,
  expandWorkspaces,
  frameworkOf,
  githubRepo,
  languageOf,
  monorepoOf,
  nodeOf,
  packageManagerOf,
  playwrightTestDir,
  pnpmWorkspacePackages,
  repoOf,
  resolveAlias,
  routerOf,
  scaffoldingOf,
  storybookOf,
  testsAt,
  testsOf,
  workspacesOf,
  type Discovery,
  type DiscoveryInput,
} from '@/lib/discover.ts';

/**
 * Discovery: what census reads about a repository it does not own, from its
 * files alone. Every tree here is a synthetic `git ls-files` list with the text
 * of the few files the rules read; a value given as an object is written as JSON.
 */
type Tree = Record<string, string | object>;

function tree(files: Tree): DiscoveryInput {
  return {
    files: Object.keys(files),
    read: (file) => {
      const value = files[file];
      if (value === undefined) return null;
      return typeof value === 'string' ? value : JSON.stringify(value);
    },
  };
}

const COMMIT = 'a'.repeat(40);
const CALLER: { repo: string | null; commit: string } = {
  repo: 'someone/thing',
  commit: COMMIT,
};

/** The whole discovery of a tree, asserted in scope. */
function discovered(files: Tree, caller = CALLER): Discovery {
  const found = discover(tree(files), caller);
  if ('outOfScope' in found) throw new Error(`out of scope: ${found.outOfScope}`);
  return found;
}

const fields = (d: { missing: { field: string }[] }) => d.missing.map((m) => m.field);
const ws = (p: string) => ({
  name: p,
  path: p,
  category: 'apps' as const,
  framework: 'none' as const,
  router: 'none' as const,
});

describe('discover, over whole trees', () => {
  it('(a) reads npm, CRA, jest and .nvmrc off a single package', () => {
    // Arrange
    const files = {
      'package.json': {
        name: 'shop',
        dependencies: { react: '^18', 'react-scripts': '5.0.1' },
        devDependencies: { jest: '^29' },
        scripts: { test: 'react-scripts test' },
      },
      'package-lock.json': '{}',
      '.nvmrc': 'v18.17.0\n',
      'jest.config.js': 'module.exports = {};',
      'src/App.jsx': '',
      'src/App.test.jsx': '',
    };

    // Act
    const found = discovered(files);

    // Assert
    expect(found).toMatchObject({
      language: 'js',
      node: { version: 'v18.17.0', from: '.nvmrc' },
      packageManager: { name: 'npm', from: 'lockfile' },
      monorepo: { tool: 'none', workspaces: 'none' },
      workspaces: [
        { name: 'shop', path: '.', category: 'apps', framework: 'cra', router: 'none' },
      ],
      tests: [
        { workspace: '.', runner: 'jest', config: 'jest.config.js', coverage: false },
      ],
      storybook: null,
      acceptance: { kind: 'none', specs: 0, paths: [] },
      scaffolding: [],
    });
    expect(fields(found)).toEqual(['storybook', 'acceptance']);
  });

  it('(b) reads yarn workspaces, a Vite app and vitest without coverage', () => {
    // Arrange
    const files = {
      'package.json': { name: 'mono', private: true, workspaces: ['apps/*', 'libs/*'] },
      'yarn.lock': '',
      'apps/web/package.json': {
        name: 'web',
        devDependencies: { vite: '^5', vitest: '^1' },
      },
      'apps/web/vitest.config.ts': 'export default { test: { environment: "jsdom" } };',
      'apps/web/src/main.tsx': '',
      'libs/util/package.json': { name: '@mono/util' },
      'libs/util/index.ts': '',
    };

    // Act
    const found = discovered(files);

    // Assert
    expect(found).toMatchObject({
      language: 'ts',
      packageManager: { name: 'yarn', from: 'lockfile' },
      monorepo: { tool: 'none', workspaces: 'package.json' },
      workspaces: [
        { name: 'web', path: 'apps/web', category: 'apps', framework: 'vite' },
        { name: '@mono/util', path: 'libs/util', category: 'scripts', framework: 'none' },
      ],
      tests: [
        {
          workspace: 'apps/web',
          runner: 'vitest',
          config: 'apps/web/vitest.config.ts',
          coverage: false,
        },
        { workspace: 'libs/util', runner: 'none', config: null, coverage: false },
      ],
    });
  });

  it('(c) reads pnpm, turbo, a Next app router, Storybook and Playwright over two workspaces', () => {
    // Arrange
    const files = {
      'package.json': {
        name: 'site',
        packageManager: 'pnpm@9.1.0',
        engines: { node: '>=20' },
      },
      'pnpm-workspace.yaml': 'packages:\n  - "apps/*"\n',
      'pnpm-lock.yaml': '',
      'turbo.json': '{}',
      'apps/web/package.json': {
        name: 'web',
        dependencies: { next: '15.0.0' },
        devDependencies: { '@playwright/test': '^1.48', vitest: '^2' },
        scripts: { test: 'vitest run --coverage' },
      },
      'apps/web/app/page.tsx': '',
      'apps/web/playwright.config.ts': "export default { testDir: './e2e' };",
      'apps/web/e2e/home.spec.ts': '',
      'apps/web/e2e/nav.spec.ts': '',
      'apps/docs/package.json': {
        name: 'docs',
        devDependencies: { storybook: '^8.4.0', '@storybook/react-vite': '^8.4.0' },
      },
      'apps/docs/.storybook/main.ts': '',
    };

    // Act
    const found = discovered(files);

    // Assert
    expect(found).toMatchObject({
      node: { version: '>=20', from: 'engines' },
      packageManager: { name: 'pnpm', from: 'packageManager' },
      monorepo: { tool: 'turbo', workspaces: 'pnpm-workspace.yaml' },
      workspaces: [
        { name: 'docs', path: 'apps/docs', framework: 'none', router: 'none' },
        { name: 'web', path: 'apps/web', framework: 'next', router: 'app' },
      ],
      tests: [
        { workspace: 'apps/docs', runner: 'none' },
        { workspace: 'apps/web', runner: 'vitest', config: null, coverage: true },
      ],
      storybook: { workspace: 'apps/docs', version: '^8.4.0' },
      acceptance: { kind: 'playwright', specs: 2, paths: ['apps/web/e2e'] },
    });
  });

  it('(d) settles no package manager when two lockfiles disagree, and says so', () => {
    // Arrange
    const files = {
      'package.json': { name: 'twice' },
      'package-lock.json': '{}',
      'yarn.lock': '',
      'index.js': '',
    };

    // Act
    const found = discovered(files);

    // Assert
    expect(found.packageManager).toBeNull();
    expect(found.missing).toContainEqual({
      field: 'packageManager',
      why: 'No packageManager field and 2 lockfiles: package-lock.json, yarn.lock',
    });
  });

  it('(e) resolves a shadcn components.json through the @/* path', () => {
    // Arrange
    const files = {
      'package.json': { name: 'ui-app', dependencies: { vite: '^5' } },
      'components.json': {
        aliases: { components: '@/components', ui: '@/components/ui' },
      },
      'tsconfig.json':
        '{\n  // the common case\n  "compilerOptions": { "paths": { "@/*": ["./src/*"] }, },\n}',
      'src/components/ui/button.tsx': '',
    };

    // Act
    const found = discovered(files);

    // Assert
    expect(found.scaffolding).toEqual([
      { generator: 'shadcn', from: 'components.json', path: 'src/components/ui' },
    ]);
  });

  it('(f) puts a repository with no JavaScript or TypeScript out of scope', () => {
    // Arrange
    const files = { 'package.json': { name: 'odd' }, 'main.py': '', 'README.md': '' };

    // Act
    const found = discover(tree(files), CALLER);

    // Assert
    expect(found).toEqual({
      outOfScope:
        'No tracked JavaScript or TypeScript file: only those repositories are measured',
    });
  });

  it('(g) reads this repository as pnpm, turbo, census on vitest with coverage, and gherkin', () => {
    // Arrange: the shape `git ls-files` gives here, cut down to what the rules read.
    const files = {
      'package.json': {
        name: 'acceptance-gate',
        packageManager: 'pnpm@11.20.0+sha512.9a6f',
        engines: { node: '>=22.22.2' },
        devDependencies: { turbo: '^2', vitest: '^5' },
      },
      '.nvmrc': '22.23.4\n',
      'pnpm-lock.yaml': '',
      'pnpm-workspace.yaml':
        'packages:\n  - "apps/*"\n  - "packages/*"\n# a comment\nengineStrict: true\n',
      'turbo.json': '{}',
      'apps/census/package.json': {
        name: '@gate/census',
        dependencies: { next: '^16', zod: '^4' },
        devDependencies: { vitest: '^5', '@vitest/coverage-v8': '^5' },
        scripts: { test: 'vitest run' },
      },
      'apps/census/app/page.tsx': '',
      'apps/census/lib/discover.ts': '',
      'apps/census/fixtures/sample/package.json': { name: 'not-a-workspace' },
      'apps/census/vitest.config.mts':
        '// a comment\nconst config = defineConfig({ test: { coverage: { enabled: true } } });',
      'apps/e2e/package.json': {
        name: '@gate/e2e',
        devDependencies: { '@playwright/test': '^1', 'playwright-bdd': '^8' },
      },
      'apps/e2e/playwright.config.ts': 'export default {};',
      'apps/e2e/features/census.feature': '',
      'apps/e2e/features/local/visual-diff-flow.feature': '',
      'apps/storybook/package.json': {
        name: '@gate/storybook',
        devDependencies: { storybook: '^10.6.8' },
      },
      'apps/storybook/.storybook/main.ts': '',
      'packages/ui/package.json': { name: '@gate/ui' },
      'packages/ui/src/Button.tsx': '',
      'scripts/gate/run.mjs': '',
    };

    // Act
    const found = discovered(files, { repo: 'climaa/acceptance-gate', commit: COMMIT });

    // Assert
    expect(discoverySchema.parse(found)).toMatchObject({
      language: 'ts',
      node: { version: '22.23.4', from: '.nvmrc' },
      packageManager: { name: 'pnpm', from: 'packageManager' },
      monorepo: { tool: 'turbo', workspaces: 'pnpm-workspace.yaml' },
      storybook: { workspace: 'apps/storybook', version: '^10.6.8' },
      acceptance: { kind: 'gherkin', specs: 2, paths: ['apps/e2e/features'] },
    });
    expect(
      found.workspaces.map((w) => [w.name, w.category, w.framework, w.router]),
    ).toEqual([
      ['@gate/census', 'apps', 'next', 'app'],
      ['@gate/e2e', 'apps', 'none', 'none'],
      ['@gate/storybook', 'apps', 'none', 'none'],
      ['@gate/ui', 'packages', 'none', 'none'],
    ]);
    expect(found.tests[0]).toEqual({
      workspace: 'apps/census',
      runner: 'vitest',
      config: 'apps/census/vitest.config.mts',
      coverage: true,
    });
  });

  it('writes what the schema accepts, and names a non-GitHub origin as missing', () => {
    // Arrange
    const files = { 'package.json': { name: 'one' }, 'index.ts': '' };

    // Act
    const found = discovered(files, { repo: null, commit: COMMIT });

    // Assert
    expect(discoverySchema.safeParse(found).success).toBe(true);
    expect(found.repo).toBeNull();
    expect(fields(found)).toEqual([
      'repo',
      'node',
      'packageManager',
      'tests',
      'storybook',
      'acceptance',
    ]);
  });

  it('is refused by the schema with a commit that is not 40 hex', () => {
    // Arrange
    const found = discovered({ 'package.json': { name: 'one' }, 'index.ts': '' });

    // Act
    const parsed = discoverySchema.safeParse({ ...found, commit: 'HEAD' });

    // Assert
    expect(parsed.success).toBe(false);
  });
});

describe('languageOf', () => {
  it('says ts when any TypeScript is tracked beside JavaScript', () => {
    // Arrange
    const input = tree({ 'package.json': {}, 'a.js': '', 'b.cts': '' });

    // Act
    const language = languageOf(input);

    // Assert
    expect(language).toEqual({ value: 'ts', missing: [] });
  });

  it('says js when only JavaScript is tracked', () => {
    // Arrange
    const input = tree({ 'package.json': {}, 'a.mjs': '' });

    // Act
    const language = languageOf(input);

    // Assert
    expect(language).toEqual({ value: 'js', missing: [] });
  });

  it('puts TypeScript with no root package.json out of scope', () => {
    // Arrange
    const input = tree({ 'src/a.ts': '' });

    // Act
    const language = languageOf(input);

    // Assert
    expect(language).toEqual({
      outOfScope:
        'No root package.json: only JavaScript and TypeScript repositories are measured',
    });
  });
});

describe('githubRepo and repoOf', () => {
  it.each([
    ['https://github.com/owner/name.git', 'owner/name'],
    ['https://github.com/owner/name', 'owner/name'],
    ['git@github.com:owner/my.repo.git', 'owner/my.repo'],
    ['ssh://git@github.com/owner/name.git', 'owner/name'],
    ['https://gitlab.com/owner/name.git', null],
    [null, null],
  ])('reads %s as %s', (url, expected) => {
    // Arrange, Act
    const repo = githubRepo(url);

    // Assert
    expect(repo).toBe(expected);
  });

  it('names a missing repo', () => {
    // Arrange, Act
    const repo = repoOf(null);

    // Assert
    expect(repo).toEqual({
      value: null,
      missing: [{ field: 'repo', why: 'The origin remote is not a GitHub repository' }],
    });
  });
});

describe('nodeOf', () => {
  it('takes .nvmrc over .node-version and engines', () => {
    // Arrange
    const input = tree({
      'package.json': { engines: { node: '>=20' } },
      '.nvmrc': '22\n',
      '.node-version': '20.1.0',
    });

    // Act
    const node = nodeOf(input);

    // Assert
    expect(node.value).toEqual({ version: '22', from: '.nvmrc' });
  });

  it('takes .node-version over engines', () => {
    // Arrange
    const input = tree({
      'package.json': { engines: { node: '>=20' } },
      '.node-version': '20.1.0\n',
    });

    // Act
    const node = nodeOf(input);

    // Assert
    expect(node.value).toEqual({ version: '20.1.0', from: '.node-version' });
  });

  it('is missing when nothing names it, an empty .nvmrc included', () => {
    // Arrange
    const input = tree({ 'package.json': { engines: {} }, '.nvmrc': '\n' });

    // Act
    const node = nodeOf(input);

    // Assert
    expect(node).toEqual({
      value: null,
      missing: [{ field: 'node', why: 'No .nvmrc, .node-version or engines.node' }],
    });
  });
});

describe('packageManagerOf', () => {
  it('takes the packageManager field over a lockfile', () => {
    // Arrange
    const input = tree({
      'package.json': { packageManager: 'yarn@4.1.0' },
      'package-lock.json': '',
    });

    // Act
    const manager = packageManagerOf(input);

    // Assert
    expect(manager.value).toEqual({ name: 'yarn', from: 'packageManager' });
  });

  it('falls back to the lockfile when the field names an unknown manager', () => {
    // Arrange
    const input = tree({
      'package.json': { packageManager: 'deno@2' },
      'pnpm-lock.yaml': '',
    });

    // Act
    const manager = packageManagerOf(input);

    // Assert
    expect(manager.value).toEqual({ name: 'pnpm', from: 'lockfile' });
  });

  it('reads both bun lockfiles as one manager', () => {
    // Arrange
    const input = tree({ 'package.json': {}, 'bun.lock': '', 'bun.lockb': '' });

    // Act
    const manager = packageManagerOf(input);

    // Assert
    expect(manager.value).toEqual({ name: 'bun', from: 'lockfile' });
  });

  it('ignores a lockfile below the root', () => {
    // Arrange
    const input = tree({ 'package.json': {}, 'apps/web/yarn.lock': '' });

    // Act
    const manager = packageManagerOf(input);

    // Assert
    expect(manager).toEqual({
      value: null,
      missing: [
        { field: 'packageManager', why: 'No packageManager field and no lockfile' },
      ],
    });
  });
});

describe('pnpmWorkspacePackages', () => {
  it('reads a block list of quoted and plain globs, stopping at the next key', () => {
    // Arrange
    const text = [
      '# a comment',
      'packages:',
      "  - 'apps/*'",
      '',
      '  # between',
      '  - packages/** # trailing',
      '  - "!**/test/**"',
      'catalog:',
      '  - not/this',
    ].join('\n');

    // Act
    const globs = pnpmWorkspacePackages(text);

    // Assert
    expect(globs).toEqual(['apps/*', 'packages/**', '!**/test/**']);
  });

  it.each([
    ['no packages key', 'onlyBuiltDependencies:\n  - esbuild\n'],
    ['an empty list', 'packages:\nengineStrict: true\n'],
    ['no file', null],
  ])('is null for %s', (_what, text) => {
    // Arrange, Act
    const globs = pnpmWorkspacePackages(text);

    // Assert
    expect(globs).toBeNull();
  });
});

describe('expandWorkspaces', () => {
  const files = [
    'package.json',
    'apps/web/package.json',
    'apps/web/fixtures/x/package.json',
    'packages/a/package.json',
    'packages/nested/b/package.json',
    'packages/test/c/package.json',
    'packages/a/node_modules/dep/package.json',
    'tools/README.md',
  ];

  it('matches one segment for *, any depth for **, and drops a ! negation', () => {
    // Arrange
    const globs = ['./apps/*/', 'packages/**', '!packages/test/**'];

    // Act
    const dirs = expandWorkspaces(globs, files);

    // Assert
    expect(dirs).toEqual(['apps/web', 'packages/a', 'packages/nested/b']);
  });
});

describe('monorepoOf', () => {
  it.each([
    [{ 'turbo.json': '{}' }, 'turbo'],
    [{ 'nx.json': '{}' }, 'nx'],
    [{}, 'none'],
  ])('names the tool from %j', (extra, tool) => {
    // Arrange
    const input = tree({ 'package.json': {}, ...extra });

    // Act
    const monorepo = monorepoOf(input);

    // Assert
    expect(monorepo.value.tool).toBe(tool);
  });

  it('reads package.json workspaces given as { packages }', () => {
    // Arrange
    const input = tree({
      'package.json': { workspaces: { packages: ['pkgs/*'] } },
      'pkgs/one/package.json': { name: 'one' },
    });

    // Act
    const found = {
      monorepo: monorepoOf(input).value,
      workspaces: workspacesOf(input).value,
    };

    // Assert
    expect(found.monorepo.workspaces).toBe('package.json');
    expect(found.workspaces.map((w) => w.path)).toEqual(['pkgs/one']);
  });

  it('takes pnpm-workspace.yaml over package.json workspaces', () => {
    // Arrange
    const input = tree({
      'package.json': { workspaces: ['other/*'] },
      'pnpm-workspace.yaml': 'packages:\n  - libs/*\n',
      'libs/one/package.json': {},
      'other/two/package.json': {},
    });

    // Act
    const workspaces = workspacesOf(input).value;

    // Assert
    expect(workspaces.map((w) => [w.name, w.path])).toEqual([['libs/one', 'libs/one']]);
  });

  it('falls back to the root when the globs name no tracked package', () => {
    // Arrange
    const input = tree({ 'package.json': { name: 'root', workspaces: ['apps/*'] } });

    // Act
    const workspaces = workspacesOf(input).value;

    // Assert
    expect(workspaces.map((w) => w.path)).toEqual(['.']);
  });
});

describe('frameworkOf', () => {
  it.each([
    [{ next: '15', express: '4' }, 'next'],
    [{ expo: '58', 'expo-router': '58', vite: '7' }, 'expo'],
    [{ '@remix-run/react': '2', vite: '5' }, 'remix'],
    [{ 'react-scripts': '5' }, 'cra'],
    [{ vite: '5' }, 'vite'],
    [{ express: '4' }, 'express'],
    [{ react: '18' }, 'none'],
  ])('reads %j as %s', (deps, framework) => {
    // Arrange, Act
    const found = frameworkOf(deps);

    // Assert
    expect(found).toBe(framework);
  });
});

describe('routerOf', () => {
  it.each([
    [['web/app/page.tsx'], 'app'],
    [['web/src/app/page.tsx'], 'app'],
    [['web/pages/index.tsx'], 'pages'],
    [['web/src/pages/index.tsx'], 'pages'],
    [['web/pages/index.tsx', 'web/app/page.tsx'], 'app'],
    [['web/lib/app.ts'], 'none'],
  ])('reads %j as %s', (files, router) => {
    // Arrange
    const input = tree(Object.fromEntries(files.map((f) => [f, ''])));

    // Act
    const found = routerOf(input, 'web');

    // Assert
    expect(found).toBe(router);
  });

  it('gives a Next workspace its router and any other none', () => {
    // Arrange
    const input = tree({
      'package.json': { workspaces: ['*'] },
      'site/package.json': { dependencies: { next: '15' } },
      'site/pages/index.tsx': '',
      'api/package.json': { dependencies: { express: '4' } },
      'api/app/server.ts': '',
    });

    // Act
    const workspaces = workspacesOf(input).value;

    // Assert
    expect(workspaces.map((w) => [w.path, w.router])).toEqual([
      ['api', 'none'],
      ['site', 'pages'],
    ]);
  });
});

describe('categoryOf', () => {
  it.each([
    ['apps/web', 'none', 'apps'],
    ['services/api', 'express', 'apps'],
    ['packages/ui', 'none', 'packages'],
    ['tools/lint', 'none', 'scripts'],
    ['.', 'none', 'scripts'],
  ] as const)('puts %s (%s) in %s', (dir, framework, category) => {
    // Arrange, Act
    const found = categoryOf(dir, framework);

    // Assert
    expect(found).toBe(category);
  });
});

describe('testsAt and testsOf', () => {
  it('reads a jest key in package.json as the config, with coverage on', () => {
    // Arrange
    const input = tree({
      'lib/package.json': {
        devDependencies: { jest: '29' },
        jest: { collectCoverage: true },
      },
    });

    // Act
    const tests = testsAt(input, 'lib');

    // Assert
    expect(tests).toEqual({
      workspace: 'lib',
      runner: 'jest',
      config: 'lib/package.json',
      coverage: true,
    });
  });

  it('reads a vitest coverage block and ignores one only commented', () => {
    // Arrange
    const input = tree({
      'a/package.json': { devDependencies: { vitest: '2' } },
      'a/vitest.config.mts': 'export default { test: { coverage: { enabled: true } } };',
      'b/package.json': { devDependencies: { vitest: '2' } },
      'b/vitest.config.ts': '// coverage: { enabled: true }\nexport default {};',
    });

    // Act
    const tests = [testsAt(input, 'a'), testsAt(input, 'b')];

    // Assert
    expect(tests.map((t) => [t.config, t.coverage])).toEqual([
      ['a/vitest.config.mts', true],
      ['b/vitest.config.ts', false],
    ]);
  });

  it('reads mocha with its .mocharc, and a config nested deeper as none', () => {
    // Arrange
    const input = tree({
      'svc/package.json': { devDependencies: { mocha: '10' } },
      'svc/.mocharc.yml': 'spec: test/**/*.js',
      'svc/test/vitest.config.ts': '',
    });

    // Act
    const tests = testsAt(input, 'svc');

    // Assert
    expect(tests).toEqual({
      workspace: 'svc',
      runner: 'mocha',
      config: 'svc/.mocharc.yml',
      coverage: false,
    });
  });

  it('names a workspace with no runner as missing', () => {
    // Arrange
    const input = tree({ 'tool/package.json': { dependencies: { chalk: '5' } } });

    // Act
    const tests = testsOf(input, [ws('tool')]);

    // Assert
    expect(tests).toEqual({
      value: [{ workspace: 'tool', runner: 'none', config: null, coverage: false }],
      missing: [
        { field: 'tests', why: 'tool has no vitest, jest or mocha in its dependencies' },
      ],
    });
  });
});

describe('storybookOf', () => {
  it('needs the dependency and a tracked .storybook/ in the same workspace', () => {
    // Arrange
    const input = tree({
      'a/package.json': { devDependencies: { storybook: '^8' } },
      'b/package.json': { devDependencies: { '@storybook/react': '^7.6.0' } },
      'b/.storybook/main.js': '',
      'c/.storybook/main.js': '',
    });

    // Act
    const storybook = storybookOf(input, [ws('a'), ws('b'), ws('c')]);

    // Assert
    expect(storybook).toEqual({
      value: { workspace: 'b', version: '^7.6.0' },
      missing: [],
    });
  });

  it('is missing when no workspace has both', () => {
    // Arrange
    const input = tree({ 'a/package.json': { devDependencies: { storybook: '^8' } } });

    // Act
    const storybook = storybookOf(input, [ws('a')]);

    // Assert
    expect(storybook).toEqual({
      value: null,
      missing: [
        {
          field: 'storybook',
          why: 'No workspace has a storybook dependency beside a tracked .storybook/',
        },
      ],
    });
  });
});

describe('acceptanceOf', () => {
  it('counts gherkin features first, under their shallowest directories', () => {
    // Arrange
    const input = tree({
      'package.json': { devDependencies: { '@playwright/test': '1' } },
      'e2e/features/a.feature': '',
      'e2e/features/deep/b.feature': '',
      'docs/c.feature': '',
      'tests/x.spec.ts': '',
    });

    // Act
    const acceptance = acceptanceOf(input, []);

    // Assert
    expect(acceptance.value).toEqual({
      kind: 'gherkin',
      specs: 3,
      paths: ['docs', 'e2e/features'],
    });
  });

  it('counts Playwright specs under the default tests directory only', () => {
    // Arrange
    const input = tree({
      'package.json': { devDependencies: { '@playwright/test': '1' } },
      'playwright.config.ts': 'export default {};',
      'tests/home.spec.ts': '',
      'tests/flows/cart.test.ts': '',
      'tests/helpers.ts': '',
      'src/unit.test.ts': '',
    });

    // Act
    const acceptance = acceptanceOf(input, []);

    // Assert
    expect(acceptance.value).toEqual({ kind: 'playwright', specs: 2, paths: ['tests'] });
  });

  it('needs the @playwright/test dependency to read Playwright specs', () => {
    // Arrange
    const input = tree({
      'package.json': {},
      'playwright.config.ts': '',
      'tests/home.spec.ts': '',
    });

    // Act
    const acceptance = acceptanceOf(input, []);

    // Assert
    expect(acceptance.value.kind).toBe('none');
  });

  it('counts Cypress e2e specs in a workspace that depends on cypress', () => {
    // Arrange
    const input = tree({
      'package.json': {},
      'web/package.json': { devDependencies: { cypress: '13' } },
      'web/cypress/e2e/login.cy.ts': '',
      'web/cypress/e2e/cart.cy.ts': '',
      'web/cypress/support/e2e.ts': '',
    });

    // Act
    const acceptance = acceptanceOf(input, [ws('web')]);

    // Assert
    expect(acceptance.value).toEqual({
      kind: 'cypress',
      specs: 2,
      paths: ['web/cypress/e2e'],
    });
  });

  it('is missing when there is none', () => {
    // Arrange
    const input = tree({ 'package.json': { devDependencies: { cypress: '13' } } });

    // Act
    const acceptance = acceptanceOf(input, []);

    // Assert
    expect(acceptance.missing).toEqual([
      {
        field: 'acceptance',
        why: 'No .feature file, Playwright spec under its testDir or Cypress e2e spec',
      },
    ]);
  });

  it.each([
    ['web/playwright.config.ts', "testDir: './e2e',", 'web/e2e'],
    ['playwright.config.mjs', '// testDir: "no"\n', 'tests'],
    ['playwright.config.ts', 'testDir: `specs`', 'specs'],
  ])('reads %s with %j as testDir %s', (config, text, dir) => {
    // Arrange, Act
    const found = playwrightTestDir(config, text);

    // Assert
    expect(found).toBe(dir);
  });
});

describe('scaffoldingOf and resolveAlias', () => {
  it('reads a workspace components.json against its own tsconfig and baseUrl', () => {
    // Arrange
    const input = tree({
      'package.json': {},
      'apps/web/components.json': { aliases: { ui: '~/ui' } },
      'apps/web/tsconfig.json': {
        compilerOptions: { baseUrl: 'src', paths: { '~/*': ['./*'] } },
      },
    });

    // Act
    const scaffolding = scaffoldingOf(input, [ws('apps/web')]);

    // Assert
    expect(scaffolding).toEqual({
      value: [
        {
          generator: 'shadcn',
          from: 'apps/web/components.json',
          path: 'apps/web/src/ui',
        },
      ],
      missing: [],
    });
  });

  it('names a components.json with no aliases.ui as missing', () => {
    // Arrange
    const input = tree({
      'components.json': { aliases: { components: '@/components' } },
    });

    // Act
    const scaffolding = scaffoldingOf(input, []);

    // Assert
    expect(scaffolding).toEqual({
      value: [],
      missing: [{ field: 'scaffolding', why: 'components.json has no aliases.ui' }],
    });
  });

  it('names an alias no path resolves as missing', () => {
    // Arrange
    const input = tree({
      'components.json': { aliases: { ui: '@/components/ui' } },
      'tsconfig.json': { compilerOptions: { paths: { '#/*': ['./lib/*'] } } },
    });

    // Act
    const scaffolding = scaffoldingOf(input, []);

    // Assert
    expect(scaffolding.missing).toEqual([
      {
        field: 'scaffolding',
        why: 'components.json names @/components/ui, which no compilerOptions.paths in tsconfig.json resolves',
      },
    ]);
  });

  it('resolves an exact path with no star', () => {
    // Arrange
    const tsconfig = { compilerOptions: { paths: { '@ui': ['./src/ui'] } } };

    // Act
    const resolved = resolveAlias('@ui', tsconfig, '.');

    // Assert
    expect(resolved).toBe('src/ui');
  });
});
