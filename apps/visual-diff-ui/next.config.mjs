import * as path from 'node:path';
import { baselinesStamp } from './scripts/baselines-stamp.mjs';
import { projectName } from './scripts/project-name.mjs';
import { readServedConfig, servedConfigEnv } from './scripts/served-config.mjs';
import { commonRoot, differAliases } from './scripts/served-differ.mjs';
import { servedRoot } from './scripts/served-root.mjs';

// The served repository's root (lib/served-repo.ts): this checkout unless
// VISUAL_DIFF_SERVED_ROOT names another. Every build-time read below takes it.
const root = servedRoot(process.env, path.resolve(import.meta.dirname, '..', '..'));

const named = Boolean(process.env.VISUAL_DIFF_SERVED_ROOT);

/**
 * A served repository's build (D8): its differ's `policy` in place of the console's
 * own, in both bundles, so every key, tier and locale the console reads is that
 * repository's (D9, FR-V3). Turbopack refuses a file outside its `root`, so the
 * root becomes the directory holding both checkouts. One build per `distDir` means
 * one served repository per process. Unnamed, none of it: the console builds as it
 * always has.
 */
function servedBuild() {
  if (!named) return {};
  const projectRoot = commonRoot(path.resolve(import.meta.dirname, '..', '..'), root);

  return {
    outputFileTracingRoot: projectRoot,
    turbopack: {
      root: projectRoot,
      resolveAlias: differAliases(root, readServedConfig(root), import.meta.dirname),
    },
  };
}

/** The origins a served console is opened from besides its own host — the LAN
 *  address the morning script prints — comma-separated, as census reads them.
 *  Without them `next dev` refuses the page's dev resources and it never hydrates. */
const devOrigins = (process.env.VISUAL_DIFF_DEV_ORIGINS ?? '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

/** @type {import('next').NextConfig} */
const nextConfig = {
  // One build directory per served repository, so seven consoles started from one
  // worktree never share a build (FR-V1).
  ...(process.env.VISUAL_DIFF_DIST_DIR
    ? { distDir: process.env.VISUAL_DIFF_DIST_DIR }
    : {}),
  ...(devOrigins.length > 0 ? { allowedDevOrigins: devOrigins } : {}),
  ...servedBuild(),
  // Every read here is a filesystem read of a directory chosen at request time,
  // so the flag is what keeps that honest: data resolved outside a `use cache`
  // scope becomes a dynamic hole instead of being baked into the prerender, and
  // a route that starts reading cookies or headers fails the build.
  cacheComponents: true,
  // Deliberately NOT `typedRoutes`, which apps/blog enables and gets for free.
  // It works through the design system's `as` indirection for a literal href —
  // `href="/nope"` is caught — but not for a computed one. `Link` forwards
  // `ComponentPropsWithoutRef<E>`, and that collapses next/link's own route type
  // parameter to `unknown`, so the checked type becomes `RouteImpl<unknown>`:
  // satisfiable by a string literal, and by no template literal at all. Every
  // link into a report is `` `/report/${id}` ``, so the flag rejects three
  // correct hrefs, and `router.replace` builds its URL from `pathname` + query
  // in three more places. Six `as Route` casts, half of them on code that is
  // right — the tool would be asserting less here than it costs to silence.
  // Deliberately NOT `partialPrefetching`, which apps/blog enables. That flag
  // pays off on an index that links to many distinct destinations; this app has
  // two routes, and everything worth prefetching on the console is already the
  // shared shell. Revisit when the report route gains links of its own.

  // The design system ships as uncompiled TypeScript (source-direct).
  transpilePackages: ['@gate/logger', '@gate/next-kit', '@gate/ui', '@gate/ui-extend'],
  // Defined so it can be ELIMINATED. Next inlines a `NEXT_PUBLIC_*` read only
  // when the variable exists; an absent one is left as a live `process.env`
  // lookup, so `instrumentation-client.ts`'s DSN guard stays a runtime branch
  // and the `@sentry/browser` chunk behind its dynamic import is loaded on
  // every page — 438 KB, measured, to decide not to report. Normalising unset
  // to `''` makes the guard `if ('')`, which the bundler drops along with the
  // import, the chunk, and the instrumentation entry itself.
  //
  // The corpus stamp rides the same mechanism for the opposite reason: it MUST
  // be inlined, because the deployed function has the corpus (traced below) but
  // no git to ask which commit accepted it. Read here, at build, from the
  // checkout the build runs in — scripts/baselines-stamp.mjs says why a shallow
  // clone answers `''` rather than its boundary commit.
  env: {
    NEXT_PUBLIC_BUGSINK_DSN: process.env.NEXT_PUBLIC_BUGSINK_DSN ?? '',
    // The commit the root layout states (`app-commit`), fixed when the build runs: a
    // page rendered again later would otherwise read it off the server's environment,
    // and name whatever that holds. Unset is `''`, which prints no tag.
    VERCEL_GIT_COMMIT_SHA: process.env.VERCEL_GIT_COMMIT_SHA ?? '',
    // The repository's name, for the header and the tab: see
    // scripts/project-name.mjs for why it is inlined rather than imported.
    VISUAL_DIFF_PROJECT: projectName(root),
    VISUAL_DIFF_BASELINES_ACCEPTED: baselinesStamp(root),
    // The served repository's boards, labels and tier → board map, checked here so
    // an invalid visual-diff.config.json fails the build by name: see
    // scripts/served-config.mjs and lib/served-config.ts.
    VISUAL_DIFF_CONFIG: servedConfigEnv(root),
  },
  // The differ runs, it does not get bundled. Two reasons, both fatal to a
  // built server that tries: `commands.mjs` derives its repo root from
  // `new URL('../../..', import.meta.url)`, which the bundler reads as an asset
  // import and cannot resolve, and `capture.mjs` reaches for `playwright`, a
  // dependency of that package rather than of this app. Required at runtime,
  // both are just what they are on disk. Verified against a production build:
  // `POST /api/jobs` compare writes its report and exits 1. A served repository's
  // differ is no package of this app's at all: its `policy` is aliased into the
  // bundles above, and the rest is loaded off its path at request time
  // (lib/differ.ts).
  serverExternalPackages: ['@gate/visual-diff'],
  // Every route below reads `fixtures/` with `readFile` at request time, off a
  // path no bundler follows statically — the same trap apps/blog documents for
  // its OG display face. Without naming the files, the deployed function ships
  // without them and 500s on the first request instead of falling back to
  // sample mode. `/api/env` is absent on purpose: it reads no data directory.
  outputFileTracingIncludes: {
    // The tile maps too: the comparison and the shot view read them on the
    // server to open a variant on the board that draws it (lib/board-homes.ts),
    // and the bracketed keys below were measured to match nothing.
    //
    // And the committed corpus, so a deployment draws the canonical card and the
    // set viewer can open it — read off its real path, which is why the workspace
    // marker comes too: `servedRepo()` finds the corpus by walking up to it. Only
    // under this key, the one measured to ship files to every route.
    '/': [
      './fixtures/**',
      '../../designs/exports/*.tiles.json',
      '../../pnpm-workspace.yaml',
      '../../packages/visual-diff/__baselines__/**',
    ],
    '/report/[id]': ['./fixtures/**'],
    '/report/[id]/compare/[key]': ['./fixtures/**'],
    '/report/[id]/@modal/(.)compare/[key]': ['./fixtures/**'],
    // The card reads the shots like the page does, and the display face off a
    // path no bundler can follow statically — see lib/og.tsx.
    '/report/[id]/compare/[key]/opengraph-image': [
      './fixtures/**',
      '../../packages/ui-extend/src/fonts/og/Fraunces9pt-SemiBold.ttf',
    ],
    // The site card reads only the display face, off its real path — lib/og.tsx.
    '/og/site.png': ['../../packages/ui-extend/src/fonts/og/Fraunces9pt-SemiBold.ttf'],
    '/api/sets': ['./fixtures/**'],
    '/api/reports': ['./fixtures/**'],
    '/api/reports/[id]': ['./fixtures/**'],
    '/api/label': ['./fixtures/**'],
    '/api/shots/[report]/[file]': ['./fixtures/**'],
    '/set/[label]': ['./fixtures/**'],
    '/api/sets/[label]/shots/[file]': ['./fixtures/**'],
    // No brackets in the key, on purpose: these keys are globs, and a bracketed
    // one was measured to match no route at all. The boards are read off their
    // real path by the route — see app/api/designs/route.ts.
    '/api/designs': ['../../designs/exports/*.png', '../../designs/exports/*.json'],
  },
};

export default nextConfig;
