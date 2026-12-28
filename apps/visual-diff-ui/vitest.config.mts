import path from 'node:path';
import { configDefaults, defineConfig, mergeConfig } from 'vitest/config';

import { preset } from '../../vitest.shared.mjs';
import { projectName } from './scripts/project-name.mjs';
import { servedConfigEnv } from './scripts/served-config.mjs';

// The data contracts for the console: the committed fixture parses against the
// schemas, the data directory resolves the way sample mode depends on, and the
// shot route refuses a path outside it.
// Run: pnpm --filter @gate/visual-diff-ui test  (or `turbo run test` from the root)
//
// Two projects, `unit` and `pixel`. The `pixel` one holds the compares that
// really run the differ's pixel loop (`__tests__/*.pixel.test.ts`), and
// package.json's `test` runs it without coverage. v8 block coverage instruments
// the whole worker, so the loop pays for it even though the differ is not in
// `include`. Measured in pension-imss's console on 14 Nov 2026: such a case took
// 1.1–1.6 s alone without coverage, 9.4–15.5 s with it, and 20–28 s in a cold
// `turbo run test`, past the preset's 20 s floor whenever the test cache was
// cold. A compare of two identical sets never reaches the loop and stays in
// `unit`, so `lib/runner.ts` is still measured. `unit` writes the coverage map
// and meets the floor below; `pixel` writes none.
//
// `include` lives in `unit`, not at the root: a project that `extends: true`
// ADDS its `include` to the root's, so a root pattern would put every suite in
// `pixel` as well.
//
// package.json's `test` runs them one after the other:
// `vitest run --project unit && vitest run --project pixel --coverage.enabled=false`.
// A bare `vitest run` would run both projects under coverage — the slow run
// this split exists to avoid — so call the script, not vitest, to run the suite.
const TESTS = '__tests__/**/*.test.{ts,tsx}';
const PIXEL_TESTS = '__tests__/**/*.pixel.test.ts';

// `.mts`, not `.ts` — see apps/blog/vitest.config.mts for why the extension
// and `import.meta.dirname` are one change rather than two.
const config = defineConfig({
  // tsconfig says `jsx: preserve` because Next owns the JSX transform; oxc
  // reads that as "classic" and every rendered element then throws
  // `React is not defined`. Name the runtime Next actually uses.
  //
  // `oxc` rather than `esbuild` — see apps/blog/vitest.config.mts for the
  // mechanism. Short version: Vite 8 converts an `esbuild` block to oxc only
  // when nothing else has set `oxc`, and Vitest always sets one, so `esbuild`
  // here would be silently ignored rather than merely deprecated.
  oxc: { jsx: { runtime: 'automatic' } },
  resolve: {
    // Mirrors tsconfig's "@/*": ["./*"] — app/** routes import lib/** via this
    // alias, and vitest doesn't read tsconfig paths on its own.
    alias: {
      '@': path.resolve(import.meta.dirname),
      // Every stub here stands in for a compiled Next build that does not exist
      // under vitest. See each file for which exports it provides and why the
      // rest are deliberately absent.
      'next/cache': path.resolve(import.meta.dirname, '__tests__/stubs/next-cache.ts'),
      'next/server': path.resolve(import.meta.dirname, '__tests__/stubs/next-server.ts'),
      'next/navigation': path.resolve(
        import.meta.dirname,
        '__tests__/stubs/next-navigation.ts',
      ),
      'next/headers': path.resolve(
        import.meta.dirname,
        '__tests__/stubs/next-headers.ts',
      ),
    },
  },
  test: {
    // What next.config.mjs inlines for the build: see scripts/project-name.mjs.
    env: {
      VISUAL_DIFF_PROJECT: projectName(path.resolve(import.meta.dirname, '..', '..')),
      // The boards, as scripts/served-config.mjs checks and inlines them.
      VISUAL_DIFF_CONFIG: servedConfigEnv(path.resolve(import.meta.dirname, '..', '..')),
    },
    // `.tsx` as well as `.ts` in `unit`: the console's components render in
    // jsdom, which the one suite that needs it declares for itself with a
    // `@vitest-environment` docblock — every other suite here is real
    // filesystem work and stays in node. Why two projects: the header above.
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: [TESTS],
          exclude: [...configDefaults.exclude, PIXEL_TESTS],
        },
      },
      { extends: true, test: { name: 'pixel', include: [PIXEL_TESTS] } },
    ],
    environment: 'node',
    // No `globals` — the suite imports from 'vitest' explicitly, because
    // tsconfig's `**/*.ts` include means tsc typechecks it.
    // A FLOOR, measured rather than aspired to. The four numbers below are what
    // this suite actually covers today, less about two points of slack — they
    // exist to stop coverage falling out of the app unnoticed, not to describe
    // a target. Raise them when the real number moves up; never lower them to
    // make a red run green.
    coverage: {
      // On for the plain `vitest run`, not just `--coverage`: thresholds are
      // only evaluated when coverage is enabled, so without this the floor
      // would never run in CI's `test` job and would be a comment rather than a
      // gate. The same reason packages/ui states for its own.
      enabled: true,
      // Read from the filesystem, not from what the suite imports. v8
      // instruments only the modules a test pulls in, so without this the
      // denominator is "files that already have a test" and a module shipped
      // with none is invisible rather than zero — which is how
      // app/api/stories/route.ts sat untested without moving any number.
      include: [
        'app/**/*.{ts,tsx}',
        'components/**/*.tsx',
        'hooks/**/*.ts',
        'lib/**/*.{ts,tsx}',
        // Named on its own because it is the one module that answers a request
        // without living under `app/` — the proxy runs before the router does.
        'proxy.ts',
        // The two realm entry points, named for the same reason: Next loads
        // them, nothing imports them, and the reporter they wire is the one
        // path an untested branch would silently disable.
        'instrumentation.ts',
        'instrumentation-client.ts',
        'scripts/capture-set.mjs',
        // Next loads it from next.config.mjs at build; the stamp it writes is the
        // only provenance a deployed corpus has.
        'scripts/baselines-stamp.mjs',
        // Both run before Next does — `pnpm dev` resolves the data directory
        // with the first, and this config and next.config.mjs derive the
        // project name with the second — so nothing in `app/` imports them.
        'scripts/local-data-dir.mjs',
        'scripts/project-name.mjs',
        // next.config.mjs reads it at build: the served repository's root.
        'scripts/served-root.mjs',
        // next.config.mjs reads it at build too: the served repository's boards.
        'scripts/served-config.mjs',
        // next.config.mjs reads it at build, and lib/differ.ts and capture-set.mjs
        // at run time: where the served repository's differ is.
        'scripts/served-differ.mjs',
      ],
      // `scripts/capture-set.mjs` is named, and it is the one entry here that had
      // to be earned. It ran `check` at module scope against real deps — a
      // Storybook build, a browser, the pinned image — so no suite could import
      // it, its coverage would have been a fixed 0, and the omission was recorded
      // in that file's header instead of as a number nobody could move. The run
      // is behind a `main()` guard now and the module imports inert, so the file
      // is measured like any other. `local-data-dir.mjs` and `project-name.mjs`
      // are measured too, and `lib/**` reaches `.tsx` so `lib/og.tsx` counts:
      // owner ruling QA-03 (pyramid track A, 26 Nov 2026). Screen stories,
      // their samples and frames stay out: Storybook renders them and the
      // visual differ judges them, so no unit test is meant to reach one.
      exclude: ['**/*.test.{ts,tsx}', 'app/_screens/**'],
      // Explicit: `text` is what names the files when the floor breaks, and the
      // default reporter set would add html/clover artifacts nothing here reads.
      // The preset adds `json`, the coverage map a run leaves in `coverage/`
      // (vitest.shared.mjs).
      reporter: ['text', 'text-summary'],
      // Re-set when QA-03 (pyramid track A, owner ruling 26 Nov 2026) widened
      // `include` to `lib/og.tsx`, `scripts/local-data-dir.mjs` and
      // `scripts/project-name.mjs`. That is a bigger denominator by ruling, not
      // a floor lowered to make a red run green. Raised since, once
      // capture-set.mjs's `main()` was run in process against a fake differ
      // (`__tests__/capture-set-main.test.ts`): it was the one half of a file
      // no suite reached, and kept the aggregate from climbing. Measured
      // 97.06 / 91.76 / 96.79 / 98.06 (statements / branches / functions /
      // lines), each floor that less about two points, rounded down. If a
      // future change breaks one of these by a fraction, read the per-file
      // table before touching the number.
      thresholds: { statements: 95, branches: 89, functions: 94, lines: 96 },
    },
  },
});

export default mergeConfig(preset, config);
