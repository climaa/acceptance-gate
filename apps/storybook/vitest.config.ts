import { defineConfig, mergeConfig } from 'vitest/config';

import { preset } from '../../vitest.shared.mjs';

// Scaffold contracts for the Storybook app: the story globs, the shared React and
// Next ranges, and the build artifact's path. Node-only — stories render in real
// Chromium under the differ, never here.
// Run: pnpm --filter @gate/storybook test  (or `turbo run test` from the root)
const config = defineConfig({
  test: {
    include: ['__tests__/**/*.test.ts'],
    environment: 'node',
    // No `globals` — the suite imports from 'vitest' explicitly, because
    // tsconfig's `__tests__` include means tsc typechecks it.
    coverage: {
      // On for the plain `vitest run`: thresholds are only evaluated when
      // coverage is enabled, so otherwise the floor would never gate anything.
      enabled: true,
      provider: 'v8',
      // Read from disk, not from what the suite imports, so a module with no
      // test counts as zero instead of vanishing from the denominator. These
      // are the app's own code: the Storybook config, preview and helpers, and
      // the docs pages' own components and data under src/docs.
      include: ['.storybook/**/*.{ts,tsx}', 'src/docs/**/*.{ts,tsx}'],
      // Explicit: `text` names the files when the floor breaks. The preset adds
      // `json`, the coverage map a run leaves in `coverage/` (vitest.shared.mjs).
      reporter: ['text', 'text-summary'],
      // A FLOOR, about two points under the 99.55 / 95.49 / 100 / 100 measured once
      // the branches main.ts, locale.ts, link-preview-head.ts and tokens.ts can
      // reach were tested; the five left are `?? ''` and `=== undefined` guards
      // the type checker asks for and no input reaches. Raise it when the real
      // number moves up; never lower it to make a red run green.
      thresholds: { statements: 97, branches: 93, functions: 98, lines: 98 },
    },
  },
});

export default mergeConfig(preset, config);
