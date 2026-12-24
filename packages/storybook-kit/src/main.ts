import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import type { StorybookConfig } from '@storybook/nextjs-vite';
import type { PluginOption } from 'vite';
import remarkGfm from 'remark-gfm';

import { APP_ROOTS, STORYBOOKS } from '@gate/visual-diff/policy';

// The extension is explicit because Storybook loads `main.ts`, and so this file, with
// its own loader, which warns on an extensionless relative import (storybook.js.org
// FAQ, "extensionless imports in storybook/main.ts"); tsconfig.json allows it.
import { analyticsHead } from './analytics-head.ts';
import { linkPreviewHead } from './link-preview-head.ts';

/** What one repository's Storybook adds to the shared one. */
export interface OwnStorybook {
  /** The app's `.storybook`: `import.meta.dirname` of its `main.ts`. */
  configDir: string;
  /** The app trees whose screens it draws, the policy's by default. A repository
   *  whose native app has a Storybook of its own leaves that one out. */
  appRoots?: readonly (readonly string[])[];
  /** Per app under `apps/`, the modules a story cannot load as they are, each named
   *  from the app's root without its extension, and the file that stands in for it. */
  swaps?: Readonly<Record<string, Readonly<Record<string, string>>>>;
  /** Directories served beside the design boards. */
  staticDirs?: Extract<StorybookConfig['staticDirs'], readonly unknown[]>;
  /** Addons beside docs and a11y. */
  addons?: StorybookConfig['addons'];
  refs?: StorybookConfig['refs'];
  define?: Readonly<Record<string, string>>;
  plugins?: readonly PluginOption[];
  /** The published build's origin, the policy's by default. Without one, a link to
   *  this Storybook previews as nothing rather than as another repository's. */
  published?: string | undefined;
}

/** Forward slashes whatever the platform: Vite hands ids over posix-style. */
const posix = (path: string) => path.replaceAll('\\', '/');

const isInside = (path: string, root: string) =>
  posix(path).startsWith(`${posix(root)}/`);

/** A module under `root`, named the way {@link OwnStorybook.swaps} names it. */
const moduleIn = (root: string, file: string) =>
  posix(file)
    .slice(posix(root).length + 1)
    .replace(/\.(tsx?|mjs|js)$/, '');

/**
 * Which app's root a `@/…` written in `importer` means, or `undefined` when the
 * importer belongs to no storied app.
 *
 * Getting it wrong is silent: two apps often carry a `lib/site` each, so a screen
 * sent to the wrong root still builds, and renders the other app's words.
 */
export const appRootFor = (
  importer: string,
  roots: readonly string[],
): string | undefined => roots.find((root) => isInside(importer, root));

/** Where `source`, written in a file of the app at `root`, points inside that app:
 *  through its `@/` alias or by a relative path. */
function targetIn(root: string, source: string, importer: string): string | undefined {
  if (source.startsWith('@/')) return join(root, source.slice(2));
  if (!source.startsWith('.')) return undefined;

  const target = resolve(dirname(importer), source);

  return isInside(target, root) ? target : undefined;
}

/**
 * `@/lib/site` resolved against the app that wrote it. Vite's `resolve.alias` sees
 * the specifier alone, never who wrote it, and `@` is one key one target owns —
 * hence a plugin, at `pre`, ahead of Vite's own alias pass.
 *
 * A swapped module is answered here too, however the app imports it.
 */
const appAlias = (
  roots: readonly string[],
  swapsOf: (root: string) => Readonly<Record<string, string>>,
): PluginOption => ({
  name: 'storybook-kit:app-alias',
  enforce: 'pre',
  resolveId(source, importer) {
    if (importer === undefined) return null;

    const root = appRootFor(importer, roots);

    // Left to Vite, which fails naming the file that wrote it: better than a guess.
    if (root === undefined) return null;

    const target = targetIn(root, source, importer);
    if (target === undefined) return null;

    const swap = swapsOf(root)[moduleIn(root, target)];
    if (swap !== undefined) return swap;

    // Handed back to Vite: picking `.tsx`, `.ts` or a directory index is its job.
    return source.startsWith('@/')
      ? this.resolve(target, importer, { skipSelf: true })
      : null;
  },
});

/** `options` is not part of StorybookConfig's declared type; see where it is set. */
type WithMdxOptions = StorybookConfig & {
  options: { mdxPluginOptions: { mdxCompileOptions: { remarkPlugins: unknown[] } } };
};

/** The `main.ts` every repository of the family shares, with `own` laid in. */
export function storybookMain(own: OwnStorybook): StorybookConfig {
  const { configDir, appRoots = APP_ROOTS, swaps = {} } = own;
  const published = 'published' in own ? own.published : STORYBOOKS[0]?.published;
  const repo = join(configDir, '..', '..', '..');
  /** Each storied app's root. Every one maps `@/*` to itself in its tsconfig. */
  const storied = appRoots.map((root) => ({
    name: root.at(-2) ?? '',
    dir: join(repo, ...root.slice(0, -1)),
  }));
  const roots = storied.map(({ dir }) => dir);
  const swapsOf = (root: string) =>
    swaps[storied.find(({ dir }) => dir === root)?.name ?? ''] ?? {};

  /** The preview tags, read off the page the root redirect lands on. */
  const previewTags = () =>
    published === undefined
      ? ''
      : linkPreviewHead(
          readFileSync(join(configDir, '..', 'src', 'docs', 'Welcome.mdx'), 'utf8'),
          published,
        );

  const config: WithMdxOptions = {
    // Resolved against the app's `.storybook`, not the workspace root: three levels
    // up is the repo. The design system's stories, each app's screens, then the
    // app's own docs pages.
    //
    // A story glob goes only where `tierOf` (@gate/visual-diff/policy) can place
    // what it finds, and the reason is not taste. A story outside those roots does
    // not merely go uncaptured — it takes the whole gate down. The differ places a
    // baseline by `importPath`: `tierOf` reads the tier out of
    // `packages/{ui,ui-extend}/src/<tier>/`, calls a story under an `APP_ROOTS` directory a
    // `screens` story, and returns `null` for anything else; `variantsOf`
    // (storybook-index.mjs) throws `IndexError` rather than file a shot under a
    // layer it is not in, and `commands.mjs` maps that to `EXIT.broken`. So the
    // screens globs name each `APP_ROOTS` directory one by one, and no wider: a
    // glob over `apps/` would report every committed variant as unverified the
    // day an unlisted app grew a story.
    //
    // The `.mdx` glob is safe where a `.stories.tsx` one is not: docs entries are
    // indexed as `type: 'docs'` and `planCaptures` drops them before any tier is
    // asked for. checks/corpus.ts is the tripwire, and it fails in `test`
    // rather than leaving this to a bare exit 2 in the differ.
    stories: [
      '../../../packages/ui/src/**/*.stories.tsx',
      '../../../packages/ui-extend/src/**/*.stories.tsx',
      ...appRoots.map((root) => `../../../${root.join('/')}/**/*.stories.tsx`),
      '../src/**/*.mdx',
    ],
    framework: '@storybook/nextjs-vite',
    // The design boards the docs embed. A plain <img src="/designs/..."> in
    // an MDX doc, not a JS import: an ES import of a .png inside an MDX-compiled
    // module doesn't get Vite's asset-URL rewrite applied here — it resolves to
    // the raw module namespace object instead of a string, `?url` included.
    // staticDirs sidesteps that pipeline entirely.
    staticDirs: [
      { from: '../../../designs/exports', to: '/designs' },
      ...(own.staticDirs ?? []),
    ],
    // addon-docs: autodocs (`tags: ['autodocs']` in preview.tsx) plus the hand-written
    // docs pages under src/docs, whose subdirectories mirror the sidebar folders their
    // <Meta title> puts them in. addon-a11y: axe in the panel, an authoring-time check
    // — the headless per-variant pass is `@gate/visual-diff`'s own, separate from this
    // addon and never blocking on its own.
    addons: ['@storybook/addon-docs', '@storybook/addon-a11y', ...(own.addons ?? [])],
    ...(own.refs && { refs: own.refs }),
    // The build runs on every PR and, inside the differ's job, inside the pinned
    // Playwright container. A per-build call to an external endpoint is a network
    // dependency the gate gains nothing from.
    core: { disableTelemetry: true },
    // The page-view beacon, and the only thing this build ever loads from off-site
    // — which is why it sits next to the telemetry switch above rather than
    // anywhere else. It emits nothing at all unless `VERCEL_ENV` says production,
    // so the promise that line makes still holds locally, in CI and inside the
    // differ's container. Manager, never preview: analytics-head.ts argues that,
    // and the docs page (Docs/DevOps/Web Analytics) carries the rest.
    //
    // `head` is typed `string | undefined`: Storybook passes the head accumulated
    // so far, but the preset signature permits its absence. A bare template
    // literal type-checks against that and then writes the seven characters
    // "undefined" into the manager's <head>, where they render as page text.
    //
    // The link-preview tags ride the same head, on every build rather than only
    // production: they load nothing, and a preview build that shares them names
    // the published address, which is where the link should fold back to.
    // link-preview-head.ts says where the words come from.
    managerHead: (head) => `${head ?? ''}${previewTags()}${analyticsHead(process.env)}`,
    // GFM (tables, strikethrough, task lists) is not CommonMark — without this,
    // a pipe table in a docs page silently renders as one run-on paragraph of
    // literal pipe characters instead of a <table>, same failure mode the blog's
    // MDX pipeline had (apps/blog/lib/mdx.tsx) before it got the same plugin.
    // addon-docs's mdx-plugin reads this off `presets.apply('options', {})` —
    // Storybook resolves that hook from a field literally named `options` on
    // this config object, the same way `docs`/`core`/etc. resolve. Not part of
    // StorybookConfig's declared type (it predates the current typed surface),
    // hence the trailing cast rather than a typed field.
    options: {
      mdxPluginOptions: { mdxCompileOptions: { remarkPlugins: [remarkGfm] } },
    },
    // The design system's client components carry `'use client'` for the Next.js/webpack
    // RSC pipeline the consuming apps need (apps/blog, apps/visual-diff-ui), and
    // so do the `next/dist` client modules `@storybook/nextjs-vite` pulls in.
    // This plain bundle has no RSC concept, drops the directive, and renders them
    // as client components either way — the drop is correct, not a bug. The
    // bundler still emits two warnings per module (the directive itself, and a
    // sourcemap warning from trying to locate it), so both are silenced by module
    // id rather than by message text, which would also catch an unrelated future
    // warning that happens to mention the same words. Scoped to the two sources
    // and not to a filename deliberately: the predicate this replaced named
    // ThemeToggle.tsx outright, and went silently stale the day a second client
    // atom landed.
    //
    // `rolldownOptions`, not `rollupOptions`: Vite 8 bundles with Rolldown, and
    // when both are set the deprecated `rollupOptions` alias loses — a hook put
    // there is never called. Vite 8.3.1 is where that started to show.
    //
    // A screen renders the console's client components, and those call Next's
    // `useRouter()`. Next 16.4 reads `parentRenderTree` off the LayoutRouterContext
    // the framework mounts, which `@storybook/nextjs-vite` 10.5–10.6 does not provide, so
    // `patches/@storybook__nextjs-vite@10.6.2.patch` adds it. The patch is keyed to
    // that exact version, so a bump leaves it unused, which pnpm refuses: the bump
    // has to carry it forward or, once a release mounts the field itself, drop it.
    viteFinal: async (viteConfig) => {
      const previousOnwarn = viteConfig.build?.rolldownOptions?.onwarn;

      return {
        ...viteConfig,
        define: { ...viteConfig.define, ...own.define },
        plugins: [
          ...(viteConfig.plugins ?? []),
          ...(own.plugins ?? []),
          appAlias(roots, swapsOf),
        ],
        build: {
          ...viteConfig.build,
          // Vite's 500 kB default is a budget for pages a visitor waits on. This
          // is an internal static tool, and its biggest chunks are lazy or
          // inherent: elk (mermaid's layout engine, loaded only by docs pages that
          // draw a diagram), Storybook's own preview runtime, axe. The limit sits
          // just above them, so the warning still fires when something new and
          // large lands.
          chunkSizeWarningLimit: 1600,
          rolldownOptions: {
            ...viteConfig.build?.rolldownOptions,
            onwarn(warning, warn) {
              const id = warning.id ?? '';
              const fromClientDirective =
                (/\/packages\/ui(-extend)?\/src\//.test(id) ||
                  appRootFor(id, roots) !== undefined ||
                  id.includes('/node_modules/next/dist/')) &&
                (warning.code === 'MODULE_LEVEL_DIRECTIVE' ||
                  warning.code === 'SOURCEMAP_ERROR');

              if (fromClientDirective) return;

              (previousOnwarn ?? warn)(warning, warn);
            },
          },
        },
      };
    },
  };

  return config;
}
