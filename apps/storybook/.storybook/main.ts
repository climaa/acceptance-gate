import { join } from 'node:path';

import { storybookMain } from '@gate/storybook-kit/main';

import { projectName } from '../../visual-diff-ui/scripts/project-name.mjs';
import { servedConfigEnv } from '../../visual-diff-ui/scripts/served-config.mjs';

/** This file's directory, where the stand-ins below sit. */
const HERE = import.meta.dirname;

const REPO_ROOT = join(HERE, '..', '..', '..');

/** The sample fixtures a screen's screenshots come from, served at the console's
 *  own shot routes: those routes take a path, so a static directory answers them
 *  byte for byte. Only what a screen story draws — the report it opens and the
 *  one set that ships shots. */
const SCREEN_REPORTS = ['main-2026-10-13__main-2026-09-17'];
const SCREEN_SETS = ['main-2026-08-30'];

const screenShots = [
  ...SCREEN_REPORTS.map((id) => ({
    from: `../../visual-diff-ui/fixtures/reports/${id}/shots`,
    to: `/api/shots/${id}`,
  })),
  ...SCREEN_SETS.map((label) => ({
    from: `../../visual-diff-ui/fixtures/sets/${label}`,
    to: `/api/sets/${label}/shots`,
  })),
];

/**
 * What this repository's Storybook adds to the shared one (`@gate/storybook-kit`,
 * which holds the story globs, the `@/` resolver, the docs pipeline and the build).
 */
const config = storybookMain({
  configDir: HERE,
  // - the console's `lib/design-urls`: a board is served by a route with a query,
  //   which a static build cannot answer, so a screen reads the same files off
  //   `/designs` instead, or a copy off `/sample-boards` where a baseline would
  //   otherwise move with each export of its board;
  // - the manual's `lib/sources`: it reads the published `.feature` files with
  //   `readFileSync`, so a screen imports the same files as text;
  // - census's `PyramidScene`: it lays a WebGL scene over the flat pyramid where the
  //   GPU allows, and a capture must not depend on the GPU of the machine that takes
  //   it, so a screen draws the flat figure alone.
  swaps: {
    'visual-diff-ui': { 'lib/design-urls': join(HERE, 'design-urls.ts') },
    manual: { 'lib/sources': join(HERE, 'manual-sources.ts') },
    census: { 'app/_components/PyramidScene': join(HERE, 'census-pyramid.tsx') },
  },
  // A screen's shots ride static directories at the addresses the console's
  // components build (`lib/shots.ts`), so no story rewrites a URL.
  //
  // The blog's and the manual's screens ask for their own public files at the
  // addresses their apps serve them: the changelog control's animation, and the
  // manual's console captures. Only those two directories — the blog's
  // `public/images` would claim `/images` too, and none of its screens draws one.
  staticDirs: [
    ...screenShots,
    { from: './boards', to: '/sample-boards' },
    { from: '../../blog/public/lottie', to: '/lottie' },
    { from: '../../manual/public/images', to: '/images' },
  ],
  define: {
    // What the console's next.config.mjs inlines for its build, so a screen
    // story's header names the project the way the deployed console does.
    'process.env.VISUAL_DIFF_PROJECT': JSON.stringify(projectName(REPO_ROOT)),
    // And the boards the shot view's picker lists (lib/served-config.ts).
    'process.env.VISUAL_DIFF_CONFIG': JSON.stringify(servedConfigEnv(REPO_ROOT)),
  },
});

export default config;
