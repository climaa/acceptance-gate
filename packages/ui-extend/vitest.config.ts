import { defineConfig, mergeConfig } from 'vitest/config';

import { preset } from '../../vitest.shared.mjs';

// Component contracts for this repository's own components: every component in src/ asserts its
// own rendered output next to its source (src/atoms/Button/Button.test.tsx).
// The 70% coverage thresholds are a FLOOR on component logic, not a target;
// barrels and stories are excluded so they cannot inflate it. `coverage.include`
// is what makes that floor able to fail: v8 instruments only the modules a suite
// imports, so without it the denominator is "components that already have a
// test" and one shipped with no test at all is invisible rather than zero.
// Run: pnpm --filter @gate/ui-extend test  (or `turbo run test` from the root)
const config = defineConfig({
  test: {
    include: ['src/**/*.test.{ts,tsx}'],
    // React components need a DOM; the blog's suite is node-only.
    environment: 'jsdom',
    // No `globals` — the suite imports from 'vitest' explicitly, because
    // tsconfig's `src` include means tsc typechecks it.
    coverage: {
      // On for the plain `vitest run`, not just `--coverage`: thresholds are only
      // evaluated when coverage is enabled, so without this the floor would never
      // run in the `test` CI job and would be a comment rather than a gate.
      enabled: true,
      // Denominator read from the filesystem, not from what the suite imports.
      include: ['src/**/*.{ts,tsx}'],
      // Explicit, as in every other suite: once the preset names `json`, vitest's
      // default set (text among it) no longer applies, and `text` is what names
      // the files when the floor breaks. The preset's `json` is the coverage map
      // a run leaves in `coverage/` (vitest.shared.mjs).
      reporter: ['text', 'text-summary'],
      thresholds: { lines: 70, functions: 70, branches: 70, statements: 70 },
      exclude: [
        'src/**/*.stories.tsx', // arrive in Wave 2; they are fixtures, not logic
        'src/**/index.ts', // tier barrels and the root barrel: re-exports only
        'src/**/*.test.{ts,tsx}', // the suite itself, in both flavours `include` collects
      ],
    },
  },
});

export default mergeConfig(preset, config);
