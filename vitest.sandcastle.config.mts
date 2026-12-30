import { defineConfig, mergeConfig } from 'vitest/config';

import { preset } from './vitest.shared.mjs';

// Hermetic suite for the repo's own infrastructure: the orchestrator's
// contracts (prompt rules, merge-flow, model-override grammar) and the
// scripts under `scripts/`. Run: pnpm test:sandcastle
//
// `scripts/__tests__` joined the include with the visual-diff wrapper's
// tests: repo plumbing with no workspace of its own, the same kind of thing
// as the orchestrator's, and it needs a suite that CI runs.
const config = defineConfig({
  test: {
    include: [
      '.sandcastle/__tests__/**/*.test.ts',
      'scripts/__tests__/**/*.test.ts',
      '.claude/skills/pixel-perfect-session/scripts/__tests__/**/*.test.ts',
    ],
    environment: 'node',
    globals: true,
    // The gate may run this suite from a git hook, whose `GIT_DIR` would send every
    // fixture's git to the repository being pushed.
    setupFiles: ['./scripts/__tests__/setup-git-env.ts'],
    coverage: {
      // On for the plain run: thresholds are only evaluated when coverage is
      // enabled, so otherwise the floor would be a comment, not a gate.
      enabled: true,
      provider: 'v8',
      // Globbed from disk, so a module with no test counts as zero instead of
      // vanishing from the denominator.
      include: [
        // The repo's scripts: the gate, the complexity gate, the Pencil export.
        'scripts/**/*.mjs',
        // The Sandcastle orchestrator: planner, merge flow, sandbox hooks.
        '.sandcastle/**/*.mts',
        // The pixel-perfect-session skill's script: tile rows against shot rows.
        '.claude/skills/pixel-perfect-session/scripts/**/*.mjs',
      ],
      // Tests are not the code under measurement. `scripts/pen/*.js` stay out by
      // extension: they are snippets pasted into Pencil's `execute`, not Node modules.
      exclude: [
        'scripts/__tests__/**',
        '.sandcastle/__tests__/**',
        '.claude/skills/pixel-perfect-session/scripts/__tests__/**',
      ],
      // Explicit stdout reporters; the preset adds `json`, the coverage map a
      // run leaves in `coverage/` (vitest.shared.mjs).
      reporter: ['text', 'text-summary'],
      // FLOORS, measured rather than aspired to: what the suite covers today less
      // about two points, rounded down. Raise one when its real number moves up;
      // never lower one to make a red run green.
      //
      // One per directory, because they sit up to 8 points apart and a shared floor
      // would let either slide. No global numbers: Vitest counts glob-matched
      // files into the global thresholds too, so they would blur them together again.
      thresholds: {
        // scripts/ measured 92.43 / 88.83 / 93.27 / 93.28.
        'scripts/**/*.mjs': { statements: 90, branches: 86, functions: 91, lines: 91 },
        // .sandcastle/ measured 97.79 / 94.66 / 97.19 / 98.28.
        '.sandcastle/**/*.mts': {
          statements: 95,
          branches: 92,
          functions: 95,
          lines: 96,
        },
        // The pixel-perfect-session script measured 90.00 / 93.18 / 96.29 / 90.84.
        '.claude/skills/pixel-perfect-session/scripts/**/*.mjs': {
          statements: 88,
          branches: 91,
          functions: 94,
          lines: 88,
        },
      },
    },
  },
});

export default mergeConfig(preset, config);
