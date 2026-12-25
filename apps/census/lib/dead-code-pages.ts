/** The dead code pages' addresses and names, `/dimension/health/dead-code` and down. */
import { kindPages } from './kind-pages.ts';

export const DEAD_PAGES = kindPages('dead-code', 'Dead code', {
  files: { title: 'Unused files', crumb: 'Files' },
  exports: { title: 'Unused exports', crumb: 'Exports' },
  types: { title: 'Unused types', crumb: 'Types' },
  'unlisted-dependencies': { title: 'Unlisted dependencies', crumb: 'Dependencies' },
  cycles: { title: 'Circular dependencies', crumb: 'Cycles' },
});

export type DeadKind = (typeof DEAD_PAGES.kinds)[number];
