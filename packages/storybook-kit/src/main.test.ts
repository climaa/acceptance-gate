import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
// Imported explicitly rather than relying on `globals: true` — tsconfig includes
// this file, so tsc typechecks it.
import { APP_ROOTS } from '@gate/visual-diff/policy';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { appRootFor, storybookMain } from './main';

/**
 * What `viteFinal` hands Vite: the `@/…` resolver each screen story's imports go
 * through, and the build warnings it silences. Both run only inside a Storybook
 * build, so a broken one surfaced as a wrong screen or a lost warning; here they
 * are called the way Vite and rolldown call them, with no build behind them.
 */

// Paths nothing reads: the config only joins and compares them.
const REPO_ROOT = path.resolve('/repo');
const STORYBOOK = path.join(REPO_ROOT, 'apps', 'storybook', '.storybook');
const own = { name: 'own-plugin' };
const config = storybookMain({
  configDir: STORYBOOK,
  appRoots: [
    ['apps', 'web', 'app'],
    ['apps', 'manual', 'app'],
  ],
  swaps: { manual: { 'lib/sources': '/stand-in/sources.ts' } },
  define: { 'process.env.OWN': '"own"' },
  plugins: [own],
});
const app = (name: string, ...rest: string[]) =>
  path.join(REPO_ROOT, 'apps', name, ...rest);

interface Warning {
  code?: string;
  id?: string;
  message: string;
}

type Warn = (warning: Warning, ...rest: unknown[]) => void;
type Onwarn = (warning: Warning, warn: Warn) => void;

interface FinalConfig {
  define: Record<string, string>;
  plugins: unknown[];
  build: {
    chunkSizeWarningLimit: number;
    outDir?: string;
    rolldownOptions: { onwarn: Onwarn; treeshake?: boolean };
  };
}

interface AliasPlugin {
  name: string;
  enforce: string;
  resolveId: (
    this: { resolve: ReturnType<typeof vi.fn> },
    source: string,
    importer: string | undefined,
  ) => unknown;
}

/** `viteFinal` over the Vite config Storybook would hand it. */
async function final(viteConfig: Record<string, unknown> = {}): Promise<FinalConfig> {
  const viteFinal = config.viteFinal as unknown as (
    viteConfig: Record<string, unknown>,
    options: Record<string, unknown>,
  ) => Promise<FinalConfig>;

  return viteFinal(viteConfig, {});
}

async function aliasPlugin(): Promise<AliasPlugin> {
  const { plugins } = await final();

  return plugins.at(-1) as AliasPlugin;
}

/** The resolver, called as Vite calls it: `this` carries the plugin context. */
async function resolveFrom(source: string, importer: string | undefined) {
  const plugin = await aliasPlugin();
  const context = { resolve: vi.fn().mockResolvedValue({ id: 'resolved' }) };

  return { result: plugin.resolveId.call(context, source, importer), context };
}

describe('viteFinal', () => {
  it('keeps what Storybook configured and adds the alias plugin last, at pre', async () => {
    // Arrange
    const builtin = { name: 'storybook-own' };
    const viteConfig = {
      define: { 'process.env.KEPT': '"yes"' },
      plugins: [builtin],
      build: { outDir: 'storybook-static', rolldownOptions: { treeshake: true } },
    };

    // Act
    const result = await final(viteConfig);

    // Assert
    expect(result.define['process.env.KEPT']).toBe('"yes"');
    expect(result.plugins.slice(0, 2)).toEqual([builtin, own]);
    expect(result.define['process.env.OWN']).toBe('"own"');
    expect(result.plugins.at(-1)).toMatchObject({
      name: 'storybook-kit:app-alias',
      enforce: 'pre',
    });
    expect(result.build).toMatchObject({
      outDir: 'storybook-static',
      chunkSizeWarningLimit: 1600,
      rolldownOptions: { treeshake: true },
    });
  });

  it('builds from a config with no plugins, define or build at all', async () => {
    // Arrange
    const viteConfig = {};

    // Act
    const result = await final(viteConfig);

    // Assert
    expect(result.plugins).toHaveLength(2);
    expect(typeof result.build.rolldownOptions.onwarn).toBe('function');
  });
});

describe('the `@/` resolver', () => {
  it.each([
    ['a bare package', 'react', app('web', 'app', 'page.tsx')],
    ['a relative path', './site', app('web', 'app', 'page.tsx')],
    ['a relative path out of the app', '../../../x', app('web', 'app', 'page.tsx')],
    ['an entry with no importer', '@/lib/site', undefined],
    ['an importer in no app', '@/lib/site', path.join(REPO_ROOT, 'packages', 'x.tsx')],
    // The prefix trap: `apps/web-archive` must not be read as `apps/web`.
    ['an app whose name starts with a storied one’s', '@/x', app('web-archive', 'x.tsx')],
  ])('leaves %s to Vite', async (_, source, importer) => {
    // Arrange & Act
    const { result, context } = await resolveFrom(source, importer);

    // Assert
    expect(result).toBeNull();
    expect(context.resolve).not.toHaveBeenCalled();
  });

  it.each([
    ['through the alias', '@/lib/sources', app('manual', 'app', 'page.tsx')],
    ['by a relative path', './sources', app('manual', 'lib', 'tour.ts')],
    ['with its extension', '../lib/sources.ts', app('manual', 'app', 'page.tsx')],
  ])('swaps a module imported %s', async (_, source, importer) => {
    // Arrange & Act
    const { result, context } = await resolveFrom(source, importer);

    // Assert
    expect(result).toBe('/stand-in/sources.ts');
    expect(context.resolve).not.toHaveBeenCalled();
  });

  it.each([
    ['the importer’s own app', '@/lib/site', 'manual', 'lib/site'],
    ['an app that swaps nothing', '@/lib/sources', 'web', 'lib/sources'],
  ])('hands `@/` back to Vite against %s', async (_, source, name, target) => {
    // Arrange
    const importer = app(name, 'app', 'page.tsx');

    // Act
    const { result, context } = await resolveFrom(source, importer);

    // Assert
    await expect(result).resolves.toEqual({ id: 'resolved' });
    expect(context.resolve).toHaveBeenCalledWith(app(name, target), importer, {
      skipSelf: true,
    });
  });
});

describe('appRootFor', () => {
  it('finds the app of an importer written with Windows separators', () => {
    // Arrange
    const importer = app('manual', 'app', 'page.tsx').replaceAll('/', '\\');

    // Act
    const root = appRootFor(importer, [app('web'), app('manual')]);

    // Assert
    expect(root).toBe(app('manual'));
  });
});

describe('what a repository adds', () => {
  it('draws the screens of the apps it names, between the design system and the docs', () => {
    // Arrange & Act & Assert
    expect(config.stories).toEqual([
      '../../../packages/ui/src/**/*.stories.tsx',
      '../../../packages/ui-extend/src/**/*.stories.tsx',
      '../../../apps/web/app/**/*.stories.tsx',
      '../../../apps/manual/app/**/*.stories.tsx',
      '../src/**/*.mdx',
    ]);
  });

  it('comes after the shared addons and directories, and brings its refs', () => {
    // Arrange
    const refs = { native: { title: 'Native', url: 'http://localhost:6007' } };
    const images = { from: '../../web/public/images', to: '/images' };

    // Act
    const result = storybookMain({
      configDir: STORYBOOK,
      addons: ['@storybook/addon-vitest'],
      staticDirs: [images],
      refs,
    });

    // Assert
    expect(result.addons).toEqual([
      '@storybook/addon-docs',
      '@storybook/addon-a11y',
      '@storybook/addon-vitest',
    ]);
    expect(result.staticDirs).toEqual([
      { from: '../../../designs/exports', to: '/designs' },
      images,
    ]);
    expect(result.refs).toBe(refs);
  });

  it('is nothing by default', () => {
    // Arrange & Act
    const result = storybookMain({ configDir: STORYBOOK });

    // Assert
    expect(result).not.toHaveProperty('refs');
    expect(result.stories).toHaveLength(3 + APP_ROOTS.length);
  });
});

describe('the manager head', () => {
  let configDir = '';

  beforeEach(() => {
    const appDir = mkdtempSync(path.join(tmpdir(), 'storybook-'));
    configDir = path.join(appDir, '.storybook');
    mkdirSync(path.join(appDir, 'src', 'docs'), { recursive: true });
    writeFileSync(
      path.join(appDir, 'src', 'docs', 'Welcome.mdx'),
      '<Meta title="Docs/Welcome" />\n\n# Welcome\n\nA lead.\n',
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(path.dirname(configDir), { recursive: true, force: true });
  });

  const headOf = (published: string | undefined) => {
    const { managerHead } = storybookMain({ configDir, published });

    return (managerHead as unknown as (head: string | undefined) => string)('<i/>');
  };

  it.each(['production', 'preview'])(
    'names the published address on a %s build',
    (env) => {
      // Arrange
      vi.stubEnv('VERCEL_ENV', env);

      // Act
      const head = headOf('https://storybook.example.dev');

      // Assert
      expect(head).toMatch(/^<i\/>/);
      expect(head).toContain('content="https://storybook.example.dev/"');
    },
  );

  it('previews as nothing when the build is published nowhere', () => {
    // Arrange
    vi.stubEnv('VERCEL_ENV', 'preview');

    // Act
    const head = headOf(undefined);

    // Assert
    expect(head).toBe('<i/>');
  });
});

describe('the build’s onwarn', () => {
  /** onwarn as built over a config that had none, and the warn it falls back to. */
  async function onwarnOver(previous?: Onwarn) {
    const viteConfig = previous
      ? { build: { rolldownOptions: { onwarn: previous } } }
      : {};
    const { build } = await final(viteConfig);

    return build.rolldownOptions.onwarn;
  }

  it.each([
    ['the design system', path.join(REPO_ROOT, 'packages', 'ui', 'src', 'x.tsx')],
    ['its own half', path.join(REPO_ROOT, 'packages', 'ui-extend', 'src', 'x.tsx')],
    ['a storied app', app('web', 'app', 'page.tsx')],
    ['Next itself', path.join(REPO_ROOT, 'node_modules', 'next', 'dist', 'x.js')],
  ])('silences a client directive in %s', async (_, id) => {
    // Arrange
    const onwarn = await onwarnOver();
    const warn = vi.fn();

    // Act
    onwarn({ code: 'MODULE_LEVEL_DIRECTIVE', id, message: '"use client"' }, warn);

    // Assert
    expect(warn).not.toHaveBeenCalled();
  });

  it('silences a sourcemap error from the same sources', async () => {
    // Arrange
    const onwarn = await onwarnOver();
    const warn = vi.fn();
    const id = path.join(REPO_ROOT, 'packages', 'ui', 'src', 'x.tsx');

    // Act
    onwarn({ code: 'SOURCEMAP_ERROR', id, message: 'no map' }, warn);

    // Assert
    expect(warn).not.toHaveBeenCalled();
  });

  it.each([
    [
      'a directive from anywhere else',
      { code: 'MODULE_LEVEL_DIRECTIVE', id: '/node_modules/other/x.js' },
    ],
    [
      'any other warning from a silenced source',
      {
        code: 'CIRCULAR_DEPENDENCY',
        id: path.join(REPO_ROOT, 'packages', 'ui', 'src', 'x.tsx'),
      },
    ],
    ['a warning with no module', { code: 'MODULE_LEVEL_DIRECTIVE' }],
  ])('passes on %s', async (_, fields) => {
    // Arrange
    const onwarn = await onwarnOver();
    const warn = vi.fn();
    const warning = { ...fields, message: 'kept' };

    // Act
    onwarn(warning, warn);

    // Assert: rolldown's own `warn`, handed itself as the second argument.
    expect(warn).toHaveBeenCalledWith(warning, warn);
  });

  it('passes a kept warning to the onwarn Storybook had configured, not to warn', async () => {
    // Arrange
    const previous = vi.fn();
    const onwarn = await onwarnOver(previous);
    const warn = vi.fn();
    const warning = { code: 'EVAL', id: '/x.js', message: 'eval' };

    // Act
    onwarn(warning, warn);

    // Assert
    expect(previous).toHaveBeenCalledWith(warning, warn);
    expect(warn).not.toHaveBeenCalled();
  });
});
