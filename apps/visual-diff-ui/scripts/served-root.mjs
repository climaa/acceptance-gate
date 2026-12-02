// The served repository's root, for what next.config.mjs reads at build time.
//
// The build-time half of `lib/served-repo.ts`: the header's project name and the
// corpus stamp are inlined at build, so they must come from the same repository
// the server reads at request time. With `VISUAL_DIFF_SERVED_ROOT` unset this is
// the console's own checkout, exactly the root the build read before. Set, it must
// hold the workspace marker `lib/served-repo.ts` checks for. A build pointed at a
// directory that is no checkout fails here, by name, rather than inlining another
// repository's name into this one's header.
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const WORKSPACE_MARKER = 'pnpm-workspace.yaml';

/** The root to build for: the named one, or `ownRoot` when none is named. */
export function servedRoot(env, ownRoot) {
  const named = env.VISUAL_DIFF_SERVED_ROOT;
  if (!named) return ownRoot;

  const root = resolve(named);
  if (!existsSync(join(root, WORKSPACE_MARKER))) {
    throw new Error(
      `VISUAL_DIFF_SERVED_ROOT=${named} is not a checkout: no ${WORKSPACE_MARKER} there`,
    );
  }

  return root;
}
