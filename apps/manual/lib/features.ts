import { cache } from 'react';

import { parseFeatureSource, type ManualFeature } from '@gate/manual-kit';

import type { ManualPage } from '@/lib/allowlist';
import { FEATURE_SOURCES } from '@/lib/sources';

/**
 * What a page publishes, for one allowlisted feature.
 *
 * The parse is `@gate/manual-kit`'s, which takes text and reads no file; the
 * source is read in `lib/sources.ts` — see that file for why the paths there
 * are literals. Note that reading outside this workspace is invisible to turbo,
 * whose default inputs stop at the package directory: a `.feature` edit would
 * not invalidate this app's `build` or `test` hash, and the pinned-scenario
 * check would pass from cache on the pull request that broke it. `turbo.json`
 * therefore names `apps/e2e/features/acceptance/*.feature` in
 * `@gate/manual#build` and `@gate/manual#test`. That file is strict JSON and
 * cannot say why, so it is said here: the two move together.
 *
 * `cache()` because `generateMetadata` and the page it belongs to both resolve
 * the same feature, and the index resolves all three. Build-time work either
 * way, so this buys little today — but it is the documented shape for a read two
 * exports share, and it stops mattering only while the parse stays cheap.
 */
export const parseManualPage = cache((page: ManualPage): ManualFeature => {
  return parseFeatureSource(FEATURE_SOURCES[page.slug], page.featurePath);
});
