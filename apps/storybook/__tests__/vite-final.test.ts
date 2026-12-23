import * as path from 'node:path';
// Imported explicitly rather than relying on `globals: true` — tsconfig includes
// this file, so tsc typechecks it.
import { describe, expect, it, vi } from 'vitest';
import config from '../.storybook/main';

/**
 * What `viteFinal` hands Vite: the `@/…` resolver each screen story's imports go
 * through, and the build warnings it silences. Both run only inside a Storybook
 * build, so a broken one surfaced as a wrong screen or a lost warning; here they
 * are called the way Vite and rolldown call them, with no build behind them.
 */

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..', '..');
const STORYBOOK = path.join(REPO_ROOT, 'apps', 'storybook', '.storybook');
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
    const own = { name: 'storybook-own' };
    const viteConfig = {
      define: { 'process.env.KEPT': '"yes"' },
      plugins: [own],
      build: { outDir: 'storybook-static', rolldownOptions: { treeshake: true } },
    };

    // Act
    const result = await final(viteConfig);

    // Assert
    expect(result.define['process.env.KEPT']).toBe('"yes"');
    expect(result.plugins[0]).toBe(own);
    expect(result.plugins.at(-1)).toMatchObject({
      name: 'gate-app-alias',
      enforce: 'pre',
    });
    expect(result.build).toMatchObject({
      outDir: 'storybook-static',
      chunkSizeWarningLimit: 1600,
      rolldownOptions: { treeshake: true },
    });
  });

  it('inlines the project name and served config the console reads', async () => {
    // Arrange
    const viteConfig = {};

    // Act
    const { define } = await final(viteConfig);

    // Assert
    expect(JSON.parse(define['process.env.VISUAL_DIFF_PROJECT'] ?? 'null')).toEqual(
      expect.any(String),
    );
    expect(define).toHaveProperty('process.env.VISUAL_DIFF_CONFIG');
  });

  it('builds from a config with no plugins, define or build at all', async () => {
    // Arrange
    const viteConfig = {};

    // Act
    const result = await final(viteConfig);

    // Assert
    expect(result.plugins).toHaveLength(1);
    expect(typeof result.build.rolldownOptions.onwarn).toBe('function');
  });
});

describe('the `@/` resolver', () => {
  it.each([
    ['a bare package', 'react', app('blog', 'app', 'page.tsx')],
    ['a relative path', './site', app('blog', 'app', 'page.tsx')],
    ['an entry with no importer', '@/lib/site', undefined],
    [
      'an importer in no storied app',
      '@/lib/site',
      path.join(REPO_ROOT, 'packages', 'ui', 'x.tsx'),
    ],
  ])('leaves %s to Vite', async (_, source, importer) => {
    // Arrange
    const call = resolveFrom(source, importer);

    // Act
    const { result, context } = await call;

    // Assert
    expect(result).toBeNull();
    expect(context.resolve).not.toHaveBeenCalled();
  });

  it.each([
    ['visual-diff-ui', '@/lib/design-urls', 'design-urls.ts'],
    ['manual', '@/lib/sources', 'manual-sources.ts'],
    ['census', '@/app/_components/PyramidScene', 'census-pyramid.tsx'],
  ])('swaps %s’s %s for the file beside the config', async (name, source, file) => {
    // Arrange
    const importer = app(name, 'app', '_screens', 'Home.stories.tsx');

    // Act
    const { result, context } = await resolveFrom(source, importer);

    // Assert
    expect(result).toBe(path.join(STORYBOOK, file));
    expect(context.resolve).not.toHaveBeenCalled();
  });

  it('hands any other `@/` back to Vite against the importer’s own app', async () => {
    // Arrange
    const importer = app('manual', 'app', 'page.tsx');

    // Act
    const { result, context } = await resolveFrom('@/lib/site', importer);

    // Assert
    await expect(result).resolves.toEqual({ id: 'resolved' });
    expect(context.resolve).toHaveBeenCalledWith(app('manual', 'lib/site'), importer, {
      skipSelf: true,
    });
  });

  it('does not swap one app’s module for another app’s importer', async () => {
    // Arrange: the console's design-urls, written from the blog.
    const importer = app('blog', 'app', 'page.tsx');

    // Act
    const { context } = await resolveFrom('@/lib/design-urls', importer);

    // Assert
    expect(context.resolve).toHaveBeenCalledWith(
      app('blog', 'lib/design-urls'),
      importer,
      { skipSelf: true },
    );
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
    ['a storied app', app('census', 'app', 'page.tsx')],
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
