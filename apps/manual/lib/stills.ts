import type { StillsManifest } from '@gate/manual-kit';

import manifest from '../content/stills/visual-diff.json';

/**
 * The console tour's stills, as `pnpm manual:stills` committed them: where each
 * tour step's WebP files sit under `public/`, the viewport they were taken at
 * and the box each callout was measured round. Read at build time, so a still
 * retaken is on the page in the same commit.
 *
 * `__tests__/sync.test.ts` holds it to the product and to the files on disk.
 */
export const STILLS: StillsManifest = manifest as StillsManifest;
