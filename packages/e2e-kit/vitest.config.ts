import { defineConfig, mergeConfig } from 'vitest/config';

import { preset } from '../../vitest.shared.mjs';

const config = defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    coverage: {
      // On for the plain `vitest run`, not just `--coverage`: thresholds are only
      // evaluated when coverage is enabled, so otherwise the floor never runs.
      enabled: true,
      provider: 'v8',
      // Read from the filesystem, not from what the suite imports, so a module
      // with no test counts as zero instead of vanishing from the denominator.
      include: ['src/**/*.{ts,mjs}'],
      // These run under Playwright, in a browser: the acceptance suites that
      // import them are what exercises them.
      exclude: [
        'src/**/*.test.ts',
        'src/**/*.d.mts',
        'src/steps/**',
        'src/chrome.ts',
        'src/fixtures.ts',
      ],
      // `text` goes to stdout; the preset adds `json`, the coverage map a run
      // leaves in `coverage/` (vitest.shared.mjs).
      reporter: ['text', 'text-summary'],
      thresholds: { statements: 98, branches: 94, functions: 98, lines: 98 },
    },
  },
});

export default mergeConfig(preset, config);
