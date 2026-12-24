import { defineConfig, mergeConfig } from 'vitest/config';

import { preset } from '../../vitest.shared.mjs';

// The shared checks of @gate/storybook-kit, run over this app, and its stand-ins'
// own cases. Stories render in real Chromium under the differ, never here.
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
      // are the app's own code, the config and its stand-ins; what it shares with every
      // repository's Storybook is measured in packages/storybook-kit.
      include: ['.storybook/**/*.{ts,tsx}'],
      // Explicit: `text` names the files when the floor breaks. The preset adds
      // `json`, the coverage map a run leaves in `coverage/` (vitest.shared.mjs).
      reporter: ['text', 'text-summary'],
      // A FLOOR, two points under the 100 measured. Raise it when the real number
      // moves up; never lower it to make a red run green.
      thresholds: { statements: 98, branches: 98, functions: 98, lines: 98 },
    },
  },
});

export default mergeConfig(preset, config);
