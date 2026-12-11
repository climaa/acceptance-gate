// The visual-diff worlds' data directories, built before their servers boot.
//
//   node scripts/seed-visual-diff.mjs <target-dir>              the seeded world
//   node scripts/seed-visual-diff.mjs <target-dir> --mutating   the world jobs wreck
//   node scripts/seed-visual-diff.mjs <target-dir> --empty      the sample world
//
// Seeding is the webServer's job, never a test's: a scenario that seeds is a
// scenario every other scenario has to run after. Each `webServer` entry in
// playwright.config.ts runs this before `next start`, so a re-run starts from
// the same tree the last one did — which is what lets the mutating world be
// wrecked and the read-only one be shared.
//
// The committed sample fixture (apps/visual-diff-ui/fixtures/) pins
// authenticity: it is a real regression, it fabricates nothing, and it
// legitimately shows `a11y: 0`. The seeded worlds need states that report
// cannot produce — a dirty set, a worktree hold, four outcome words, a removed
// variant, an accessibility failure — so this applies a FABRICATED overlay
// (seed/visual-diff/) on top of a COPY of the fixture. The fixture itself is
// never touched.
//
// Everything this writes is read back before the script exits: the shapes come
// from apps/visual-diff-ui (lib/summary.ts's schemas, lib/jobs.ts's history and
// worktree registry) and a seed the app cannot read has to fail here rather
// than three scenarios into a browser run. `__tests__/seed.test.ts` in that
// workspace closes the loop against the real zod schemas.
//
// What the seed decides lives in `lib/seed-visual-diff-core.mjs`, where this
// workspace's unit tests can reach it; this file is the process around it.
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { SeedError, parseArgs, seedWorld } from './lib/seed-visual-diff-core.mjs';

const workspace = resolve(dirname(fileURLToPath(import.meta.url)), '..');

try {
  const args = parseArgs(process.argv.slice(2));
  console.log(
    seedWorld({
      ...args,
      fixtures: resolve(workspace, '..', 'visual-diff-ui', 'fixtures'),
      overlayDir: join(workspace, 'seed', 'visual-diff'),
    }),
  );
} catch (error) {
  // A broken promise is reported as one line and exit 1; anything else is a bug
  // in the seed and keeps its stack.
  if (!(error instanceof SeedError)) throw error;
  console.error(`✗ seed-visual-diff: ${error.message}`);
  process.exit(1);
}
